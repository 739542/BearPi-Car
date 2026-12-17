"""Preview or execute calibrated wheel commands on BearPi-Car v12."""

import argparse
from http.client import HTTPResponse, IncompleteRead, RemoteDisconnected
import json
import math
from pathlib import Path
import socket
import sys
import time
from urllib.parse import urlsplit


CAR_CONTROL = "http://192.168.4.1/control"
REFRESH_SECONDS = 0.1
BETWEEN_ACTIONS_SECONDS = 0.15
PROGRESS_SECONDS = 0.25  # Keep the 700 ms motor watchdog alive, independent of PWM timing.


def positive_number(value):
    number = float(value)
    if not math.isfinite(number) or number <= 0:
        raise argparse.ArgumentTypeError("must be a positive finite number")
    return number


def load_route(path):
    route = json.loads(path.read_text(encoding="utf-8"))
    turn = float(route["turn_deg"])
    distance = float(route["distance_cm"])
    if not -180 <= turn <= 180 or not math.isfinite(distance) or distance < 0:
        raise ValueError("Invalid turn or distance in route JSON")
    return turn, distance


def route_actions(turn_deg, distance_cm, level, backward=False):
    actions = []
    if turn_deg > 0:
        actions.append(("turn left", -level, level, turn_deg))
    elif turn_deg < 0:
        actions.append(("turn right", level, -level, -turn_deg))
    if distance_cm > 0:
        sign = -1 if backward else 1
        actions.append(("backward" if backward else "forward", sign*level, sign*level, distance_cm))
    return actions


def turn_seconds(degrees, rate, samples):
    """Invert measured 100/200/300/500 ms turns. Extend the last slope beyond the samples."""
    if not samples:
        return degrees / rate
    low, start = 0., 0.
    for high, end in zip(samples, (.1, .2, .3, .5)):
        if degrees <= high or end == .5:
            return start + (degrees - low) * (end - start) / (high - low)
        low, start = high, end
    raise ValueError("Incomplete turn calibration")


def timed_actions(turn_deg, distance_cm, level, forward_rate, turn_rate, backward=False, curves=None):
    samples = (curves or {}).get("left" if turn_deg > 0 else "right")
    return [(name, left, right, amount / forward_rate if left == right
             else turn_seconds(amount, turn_rate, samples))
            for name, left, right, amount in route_actions(turn_deg, distance_cm, level, backward)]


class ControlRejected(OSError):
    def __init__(self, status, code):
        self.status, self.code = status, code
        super().__init__(f"HTTP {status} ({code})")


def car_poster():
    url = urlsplit(CAR_CONTROL)
    address = (url.hostname, url.port or 80)

    def post(body):
        # The board reads headers and body with a short socket timeout. Avoid
        # a second application write for the few bytes of control data.
        data = body.encode("ascii")
        headers = (f"POST {url.path} HTTP/1.1\r\nHost: {url.netloc}\r\n"
                   "X-Car-Control: 1\r\nContent-Type: text/plain\r\n"
                   f"Content-Length: {len(data)}\r\nConnection: close\r\n\r\n")
        with socket.create_connection(address, timeout=.35) as sock:
            sock.sendall(headers.encode("ascii") + data)
            with HTTPResponse(sock, method="POST") as response:
                response.begin()
                raw = response.read()
                if response.status != 200:
                    try:
                        error = json.loads(raw)
                    except ValueError:
                        error = {}
                    code = error.get("code") if isinstance(error, dict) else None
                    raise ControlRejected(response.status, code if isinstance(code, str) else "unknown")
                return json.loads(raw)

    return post


def _transient(exc):
    return isinstance(getattr(exc, "reason", exc),
                      (TimeoutError, ConnectionError, IncompleteRead, RemoteDisconnected))


def stop_with_retry(post):
    """Retry only the idempotent stop. Never replay a drive or arm command."""
    for attempt in range(1, 4):
        try:
            post("stop")
        except (OSError, IncompleteRead) as exc:
            print(f"[control] stop attempt {attempt} failed: {exc}", flush=True)
            if not _transient(exc) or attempt == 3:
                raise OSError(f"停车未收到确认（已尝试 {attempt} 次），请检查小车是否停稳。") from exc
        else:
            print(f"Car accepted stop (attempt {attempt})", flush=True)
            return


def _execute_timed(actions, post, session, cancelled, pause):
    """One sequence per segment. Resolve missing replies before any same-sequence retry."""
    segments = [(name, left, right, max(1, round(seconds * 1000)))
                for name, left, right, seconds in actions if seconds > 0]
    if len(segments) != len(actions) or any(ms > 30000 for _, _, _, ms in segments):
        raise ValueError("车端单段动作时长应大于 0 且不超过 30 秒。")
    for seq, (name, left, right, ms) in enumerate(segments, 1):
        if seq > 1:
            pause(BETWEEN_ACTIONS_SECONDS)
        if cancelled():
            return
        print(f"[timed-v1] seq={seq} {name} wheels=({left},{right}) {ms}ms", flush=True)
        start_command = f"timed {session} {seq} {left} {right} {ms}"
        query = f"progress {session} {seq}"
        command = start_command
        accepted = retried = False
        started = time.monotonic()
        deadline = started + ms / 1000 + 1.5
        failures = 0
        while not cancelled():
            sent = time.monotonic()
            if sent >= deadline:
                raise OSError(f"第 {seq} 段未确认完成，已中止路线。")
            try:
                receipt = post(command)
            except ControlRejected as exc:
                op = command.split()[0]
                print(f"[timed-v1] seq={seq} op={op} accepted={accepted} {exc}", flush=True)
                # timed-v1 accepts only the owner's next sequence. If the
                # initial send was lost and no matching receipt exists, one
                # identical send cannot start a second copy. Never re-arm.
                if (exc.status == 409 and exc.code == "busy" and not accepted
                        and command == query and not retried and time.monotonic() - started < .55):
                    retried = True
                    print(f"[timed-v1] seq={seq} retrying same session and sequence once", flush=True)
                    command = start_command
                    continue
                if (retried and command == start_command and exc.status == 409
                        and exc.code == "busy"):
                    # The original may have arrived late. Query, never resend again.
                    command = query
                    continue
                detail = {"busy": "控制会话或动作序号不匹配", "stop_pending": "收到停车请求",
                          "segment_interrupted": "车端动作已中断", "rejected": "控制会话已失效"}
                stage = "查询进度" if command == query else "启动动作"
                raise OSError(f"第 {seq} 段（{name}）{stage}失败，"
                              f"{detail.get(exc.code, '车端拒绝请求')}。{exc}") from exc
            except (OSError, IncompleteRead) as exc:
                failures += 1
                if not _transient(exc) or failures >= 3:
                    raise OSError(f"第 {seq} 段（{name}）车端状态无法确认，已中止路线。{exc}") from exc
                print(f"[timed-v1] seq={seq} op={command.split()[0]} lost reply: {exc}; checking progress", flush=True)
                pause(.02)
            else:
                failures = 0
                if not isinstance(receipt, dict) or receipt.get("seq") != seq or (
                        receipt.get("state") not in ("running", "done")):
                    raise OSError(f"第 {seq} 段车端回执不匹配，已中止路线。")
                if receipt["state"] == "done":
                    print(f"[timed-v1] seq={seq} stopped", flush=True)
                    break
                accepted = True
                # Check shortly after the expected finish, but never spin if start was delayed.
                now = time.monotonic()
                due = started + ms / 1000 + .025
                poll = min(sent + PROGRESS_SECONDS, due if due > sent else sent + .07)
                pause(max(0., poll - now))
            command = query


def execute(actions, post, cancel=None):
    def cancelled():
        return cancel is not None and cancel.is_set()

    pause = time.sleep if cancel is None else cancel.wait
    session = None
    sequence = 0
    failure = None
    phase = "启动控制会话"
    trace = []

    def send_wheels(leg, left, right):
        started = time.perf_counter()
        accepted = False
        try:
            post(f"drive {session} {sequence} {left} {right}")
            accepted = True
        finally:
            trace.append((leg, sequence, left, right, started, time.perf_counter() - started, accepted))

    try:
        if not actions or cancelled():
            return
        armed = post("arm")
        session = str(armed["session"])
        if not session.isascii() or not session.isdecimal() or not 1 <= len(session) <= 9:
            raise ValueError("Invalid session returned by the car")
        if armed.get("timed") == 1:
            phase = "车端定时动作"
            _execute_timed(actions, post, session, cancelled, pause)
            return
        print("[control] legacy drive (USB or firmware without timed-v1)", flush=True)
        for index, (name, left, right, seconds) in enumerate(actions):
            if cancelled():
                break
            if index:
                sequence += 1
                phase = f"第 {index} 段结束时归零"
                send_wheels(index, 0, 0)
                pause(BETWEEN_ACTIONS_SECONDS)
                if cancelled():
                    break
            print(f"Executing {name}: {seconds:.3f}s", flush=True)
            phase = f"第 {index+1} 段轮控（{name}）"
            pivot = left * right < 0
            clock = time.perf_counter if pivot else time.monotonic
            end = clock() + seconds
            while not cancelled() and clock() < end:
                sent = clock()
                sequence += 1
                send_wheels(index + 1, left, right)
                # A blocking refresh at 100 ms can delay zeroing a 109 ms
                # turn. Hold the last frame through the final two periods,
                # still well inside the board's 600 ms session lifetime.
                if pivot and end - sent <= 2 * REFRESH_SECONDS:
                    pause(max(0, end - clock()))
                    break
                pause(max(0, min(sent + REFRESH_SECONDS, end) - clock()))
    except Exception as exc:
        failure = exc
        suffix = f" seq={sequence}" if sequence else ""
        print(f"[control] {phase}{suffix}: {exc}", flush=True)
        if _transient(exc):
            failure = OSError(f"{phase}通信中断，未重发动作。")
            raise failure from exc
        raise
    finally:
        stop_at = time.perf_counter()
        try:
            if session is not None or cancelled():
                try:
                    stop_with_retry(post)
                except Exception as stop_error:
                    if failure is not None:
                        raise OSError(f"{failure} {stop_error}") from failure
                    raise
        finally:
            # Report PC request timing after stop, never block a pivot on log I/O.
            if trace:
                first = trace[0][4]
                for leg, seq, left, right, at, latency, ack in trace:
                    print(f"[wheel] +{(at-first)*1000:.1f}ms leg={leg} seq={seq} wheels=({left},{right}) "
                          f"rtt={latency*1000:.1f}ms ack={ack}")
                print(f"[wheel] stop requested +{(stop_at-first)*1000:.1f}ms", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--plan", type=Path, help="Route JSON from plan_car_route.py")
    mode.add_argument("--calibrate", choices=("forward", "left", "right"), help="Run one timed calibration move")
    parser.add_argument("--seconds", type=positive_number, help="Pulse length for --calibrate")
    parser.add_argument("--wheel-level", type=int, default=15, choices=range(1, 31), metavar="1..30")
    parser.add_argument("--forward-cm-per-sec", type=positive_number)
    parser.add_argument("--turn-deg-per-sec", type=positive_number)
    parser.add_argument("--execute", action="store_true", help="Send the previewed commands to the car")
    args = parser.parse_args()

    level = args.wheel_level
    if args.calibrate:
        if args.seconds is None:
            parser.error("--calibrate requires --seconds")
        wheels = {"forward": (level, level), "left": (-level, level), "right": (level, -level)}
        actions = [(args.calibrate, *wheels[args.calibrate], args.seconds)]
    else:
        try:
            turn, distance = load_route(args.plan)
        except (OSError, KeyError, TypeError, ValueError) as exc:
            parser.error(str(exc))
        if (turn and args.turn_deg_per_sec is None) or (distance and args.forward_cm_per_sec is None):
            parser.error("Provide the measured speed for each action in the plan")
        actions = timed_actions(turn, distance, level, args.forward_cm_per_sec, args.turn_deg_per_sec)

    if any(not math.isfinite(action[3]) for action in actions):
        parser.error("The measured rates imply an invalid motion duration")

    for name, left, right, seconds in actions:
        print(f"{name}: left={left:+d}, right={right:+d}, duration={seconds:.3f}s")
    if not args.execute:
        print("Preview only. Add --execute to send the commands to the car.")
        return

    try:
        execute(actions, car_poster())
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError, KeyError, ValueError) as exc:
        parser.exit(1, f"Control failed: {exc}\n")


if __name__ == "__main__":
    main()
