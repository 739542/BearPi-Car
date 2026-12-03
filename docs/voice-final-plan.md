# 语音控制最终修改方案（car-stage1-v13）

> 实施状态（2026-12-03）：M0 基线、M1 映射层、M2 手持端本地执行、M3 车端 v13 邮箱均已落地；M4 的多目标、回起点、急速、调速已接入网关，dashboard 语音面板与实车验收待做。
> 实现细节与本地执行的实际取舍见 §3.3 与 §4。

> 前置阅读：[代码通读与语音扩展方案](code-review-voice-extension.md)（逐文件解读、16 项缺口）。
> 本文取代前文 §6 的"选项罗列"，给出唯一执行方案：架构决策、协议定义、逐文件改动、里程碑与验收。

---

## 0. 对 GPT 判断的独立核对

### 0.1 七项功能描述

| GPT 的说法 | 核对 | 需要修正/补充的地方 |
| --- | --- | --- |
| 短按 F1 通过 I²C 唤醒；长按只发送一次 | ⚠️ 方向对，机制描述不准 | 代码没有长短按区分：按下沿触发一次、必须松开才能再触发（`main.c:102-115`），唤醒后 1 s 内不读 I²C（`:111`）。"长按也只发一次"是副作用，不是专门逻辑 |
| SEN0539 本地识别，BearPi 约 100 ms 读一次 | ✅ | 补：只在 ID **变化**时上报；白名单只有 6 个 ID（`command.c:37-39`）；读到 0 才算一次事件结束 |
| 语音前进：ID 22，电脑短时前进约 0.5 s | ✅ | 补：`--wheel-level` 默认 20 → 车端映射为 **30% 占空比**（`motor_test.c:85-103`）；无网关时车只存邮箱不动；手机占用时 arm 失败、网关进 `error` |
| 语音后退：ID 23 同理 | ✅ | 同上 |
| 语音停车：车端立即停，电脑取消动作/路线 | ✅ | 补：车端毫秒级停（`g_request='s'`，电机任务 10 ms 轮询）；电脑最多晚 100 ms 知道；**停车后导航位姿不重置**（`voice_gateway.py:174-178`），是安全缺口 |
| 去蓝杯：训练口令 + 预生成路线 | ✅ | 补三个前置：ID 必须与 22/23/24 不同；路线文件必须与场景同一份（`same_route`）；实跑必须标定 `--forward-cm-per-sec`/`--turn-deg-per-sec`，否则 409（`voice_gateway.py:122-123`） |
| 手持板串口打印 ID/Wi-Fi/上报；导航台显示最近指令与状态 | ✅ | 补：导航台显示依赖网关在跑（`dashboard.js:712-722`）；USB 模式下这些日志同样存在 |

### 0.2 四条"需要分清"

| GPT 的说法 | 核对 |
| --- | --- |
| 左右转未完整接通 | ✅ 正确。但要补一句：**左右转只需改网关**，因为两个 ID 已在手持端白名单里（`command.c:39`）；其它新增词才需要改手持端 |
| 调速、急速、表演未接入 | ✅ 正确，但**不只是"加口令映射"**：①新 ID 不在白名单，必须重烧手持端；②急速只有 `arm-fast`（arm 时刻决定），要"停车→重新 arm-fast"；③表演的帧数据在 `web/app.js` 的 `choices` 里，网关拿不到，需要先导出成 JSON |
| 小摆件主要靠网页选择 | ✅ 正确。网关内部已支持多目标（`target_plans`），缺的只是语音入口 |
| 识别效果需联调 | ✅ 正确。交接文档也要求记录每词成功次数、误触发、停车时延 |

### 0.3 GPT 漏掉的 10 个决定性问题

| # | 问题 | 证据 |
| --- | --- | --- |
| 1 | **"要不要电脑"与无线/USB 无关**：两种方式都需要电脑执行（除 24 外）；USB 语音模式下控车默认仍走 Wi-Fi 192.168.4.1，除非再加 `--car-serial-port` 插第二根 USB 到车板 | `voice_gateway.py:565-570`、`:517-529`；`run_car_route.py:49-58` |
| 2 | 同词连说必须等 ID 回到 0，否则第二次不触发 | `command.c:35-37` |
| 3 | HTTP 180 ms、只发一次、失败不重试 | `voice_http.c:10-11,103-121` |
| 4 | 车端邮箱单槽 + 1 s TTL，连续口令互相覆盖 | `wireless.c:18-21,122` |
| 5 | 执行中收到新移动口令一律 409 丢弃 | `voice_gateway.py:126-129` |
| 6 | 语音绕过 `owner`，手机驾驶时说"前进"会变成 error 而不是"被拒绝" | `wireless.c:62`；`voice_gateway.py:146-164` |
| 7 | 停车不重置导航位姿（同 0.1 第 5 行） | `voice_gateway.py:174-178` |
| 8 | `/voice/command` 无鉴权，热点内任意设备可注入（含停车） | `wireless.c:152-197` |
| 9 | 模块 0x03–0x06（播报/静音/音量/唤醒时长）完全未用 | `main.c:56-70` 只写 0x03=1 |
| 10 | 端到端时延 0.2–0.6 s（两跳 + 两个 100 ms 轮询） | `main.c:89`；`voice_gateway.py:399` |

### 0.4 关于"最先验收四项"

**同意** F1 唤醒、前进、后退、停车作为第一组，这四条覆盖"识别→上报→执行→停止"整条链。但要补三个反向用例，否则验收不算完成：

1. 手机按住油门时说"前进" → 应被拒绝且车轮不动（现状：网关报 error，不误动，可接受）。
2. 前进途中拔掉手持板电源 → 车必须在 700 ms 内停（看门狗）。
3. 连续说两次"前进" → 第二次要么被去重、要么在 ID 回 0 后重触发，不能出现"一次口令两次动作"。

---

## 1. 最终架构决策

### 决策一：基础动作下放手持端，扩展意图留在网关

```
ID 22/23/24/左/右 ──▶ 手持端本地闭环 ──▶ POST /control (arm→10Hz drive→stop) ──▶ 车
        │
        └── 仍上报 ID（遥测 + 停车联动）

其它 ID（导航/宏/模式/表演）──▶ 车端邮箱 ──▶ 网关 ──▶ 路线/宏/模式
```

理由：

- 语音的基本动作必须在**没有电脑**时可用——这是当前最大缺陷（`docs/design.md` 阶段 5 的目标是"用中文执行前进、后退、转弯、停车"，不包含"必须开电脑"）。
- 导航、宏、表演依赖 3D 场景、标定和帧数据，天然属于电脑，不该塞进 MCU。
- 车端继续只做"执行器 + 邮箱 + 仲裁"，保持 v12"上电停车、无自动运动"的安全原则——手持端仍是每 100 ms 显式发 `drive`，车端看门狗照常生效。

### 决策二：一个开关回退

手持端加编译开关 `VOICE_LOCAL_CONTROL`（默认 1）。开启时手持端自己执行 22/23/左右转，并把它们从上报队列里排除，避免和网关重复执行；`24` 仍上报。设为 0 即回到现状——全部 ID 交给网关执行。两套演示方式共存，出问题能立刻回退。

### 决策三：协议 v13 向后兼容

字段只增不减；老手持端发的 `{"command_id":N}` 仍然可用；老网关收到新响应也只读状态码（`voice_http.c:91-98` 只看首行），所以 204→200 不破坏兼容。

### 决策四：谁负责什么

| 层 | 负责 | 明确不负责 |
| --- | --- | --- |
| SEN0539 | 识别、唤醒、应答音 | 任何决策 |
| 手持 BearPi | I²C 采集、去重、基础五动作直控、全 ID 上报、提示音 | 导航、宏、场景 |
| 车端 v13 | 电机、会话、4 槽邮箱、仲裁、状态查询 | 语音语义 |
| 电脑网关 | 意图映射、导航、宏、模式、3D/重建 | 基础动作（默认） |

### 决策五：新增的四个不变量

1. 停车（24）**永远**同时走本地和上报两条路，任何一方收到都立即停。
2. 导航类口令在 `--live` 下默认要二次确认（可关）。
3. 任何执行中收到 24，清空队列、取消宏、位姿置 `unknown`。
4. 语音不能替代物理急停。

---

## 2. 协议 v13

### 2.1 端点

| 方法/路径 | 请求 | 响应 | 说明 |
| --- | --- | --- | --- |
| `POST /voice/command` | `{"command_id":22,"event_id":17}` | `200 {"queued":1,"polling":1}` | 字段顺序固定；`event_id` 可省略 |
| `GET /tasks/next` | 头 `X-Car-Control: 1` | `200 {"command_id":22,"event_id":17,"age_ms":40}` / `204` | 取走最老一条 |
| `GET /voice/status` | — | `{"version":"v13","queue":1,"last_id":22,"polling":1,"owner":0}` | 新增，供网关/手持端/调试用 |
| `POST /control` | 现有文本协议 | 现有 JSON + `"code"` 字段 | `code ∈ busy/seq/expired/range` |

### 2.2 车端行为规则

1. **4 槽环形队列**，满时丢最老；24 到达时清空队列并立即停车、释放 owner。
2. **事件去重**：`event_id` 与 `lastEvent` 相同则不重复入队，返回 `200 {"queued":0,"duplicate":1}`。
3. **停优先**：队列里有 24 时，新的移动指令返回 `409 {"error":"...","code":"stop_pending"}`；`arm` 同样拒绝。
4. **polling 标志**：`/tasks/next` 每次被调用（含返回 204）都刷新 `lastPollAt`；`polling = now-lastPollAt < 2 s`。手持端可据此判断"电脑在不在"。
5. **鉴权**：若 `wifi_local.h` 定义了 `VOICE_TOKEN`，校验 `X-Voice-Token`；未定义则维持现状。
6. **409 带 code**：`{"error":"Release controls and retry","code":"busy"}`，手机网页仍显示原 `error` 文案，不受影响。

### 2.3 手持端本地动作表

| ID | 动作 | 轮值 | 时长 |
| --- | --- | --- | --- |
| 22 | 前进 | +20/+20 | 500 ms（可配） |
| 23 | 后退 | −20/−20 | 500 ms |
| 24 | 停车 | — | 立即 |
| `VOICE_LEFT_ID` | 原地左转 | −18/+18 | 300 ms（可配） |
| `VOICE_RIGHT_ID` | 原地右转 | +18/−18 | 300 ms |

全部闭环：`arm` 拿 session → 100 ms 发一次 `drive` → 到点 `stop`；`24` 置取消标志，10–50 ms 内打断。

---

## 3. 逐文件改动清单

| 文件 | 改动 | 预估 |
| --- | --- | --- |
| `voice_remote/command.c` | 白名单改"除 0 全放行"；本地队列 2 槽 | +30 行 |
| `voice_remote/voice_http.c` | 抽出通用 `VoiceHttpPost(path, body, reply, cap)`，读响应体 | +40 行 |
| `voice_remote/voice_control.c/.h` | **新增**：本地执行器（arm/drive/stop、取消标志、409 处理） | 180 行 |
| `voice_remote/main.c` | 接入本地执行任务；启动时写音量/唤醒时长；事件号 | +40 行 |
| `voice_remote/config.h` | 放开 ID 限制；新增 `VOICE_LOCAL_CONTROL`、`VOICE_TURN_MS`、`VOICE_TOKEN` | +15 行 |
| `firmware/wireless.c` | 4 槽邮箱、事件号、`/voice/status`、409 code、polling、token | +90 行 |
| `tools/voice_gateway.py` | `VoiceMap`、新动作（turn/goto/home/macro/fast/level）、stop 位姿、fast 拦截 | +220 行 |
| `tools/scene_navigation.py` | `plan_home()`；stop 后位姿未知 | +30 行 |
| `dashboard/index.html` `.js` | 语音面板（最近 ID、注入、映射状态） | +120 行 |
| `tools/voice_map.json` | 新增映射表 + 两份 preset | 新文件 |
| `verification/voice_map_test.py` | 新增单测 | 80 行 |
| `docs/` | 交接文档补 v13 协议与验收 | +60 行 |

### 3.1 `command.c`：白名单 → 全转发

```c
#ifndef VOICE_FORWARD_ALL
#define VOICE_FORWARD_ALL 1
#endif

static bool Accepted(unsigned int id)
{
#if VOICE_FORWARD_ALL
    return id != 0;          /* 0 表示无结果；其余交给后端判定 */
#else
    return id == FORWARD_ID || id == BACKWARD_ID || id == STOP_ID ||
           id == VOICE_LEFT_ID || id == VOICE_RIGHT_ID || id == VOICE_BLUE_CUP_ID;
#endif
}
```

`VoiceCommandObserve` 里的条件改为 `if (changed && Accepted(id))`。收益：**新增口令不再需要重烧手持端**；未映射 ID 在网关打日志，直接用于"训练模式"登记。

### 3.2 `voice_http.c`：通用 POST

```c
int VoiceHttpPost(const char *path, const char *body,
                  char *reply, size_t cap, const char **error);
```

内部复用现有 `WaitSocket/OpenConnection`，只把请求行和 body 参数化；`ReceiveStatus` 扩展为"读完首行后继续读到 `cap-1` 字节"，供本地执行器解析 `{"session":"N"}`。`VoicePostCommand` 变成薄包装，保持 180 ms 总期限。

### 3.3 新增 `voice_control.c`：本地执行器（关键在"不能阻塞 I²C 任务"）

```c
/* 必须在独立任务里跑：如果在 VoiceTask 里 sleep 500 ms，
 * 这期间的“停车”口令读不到，动作无法打断。 */
static volatile bool cancelLocal;
static osThreadId_t localTask;

void VoiceLocalDispatch(unsigned int id);   /* VoiceTask 调用，立即返回 */
void VoiceLocalCancel(void);                /* 收到 24 时调用 */
```

执行流程：

```c
static void RunPulse(int l, int r, unsigned ms)
{
    char session[10];
    if (!Arm(session)) { Prompt(PROMPT_BUSY); return; }   /* 409：手机在驾驶 */
    cancelLocal = false;
    unsigned seq = 0;
    uint32_t end = osKernelGetTickCount() + VoiceTicks(ms);
    while (!cancelLocal && osKernelGetTickCount() < end) {
        Drive(session, ++seq, l, r);
        osDelay(VoiceTicks(100));
    }
    Stop();
}
```

要点：

- `Arm` 解析 `{"session":"N"}`；失败打印 `[LOCAL] busy`，**绝不硬闯**。
- `24` 同时：`cancelLocal = true` + 直接 POST `stop` + 入上报队列（让网关取消路线）。
- 本地动作 500 ms、转弯 300 ms，均小于车端 700 ms 看门狗，刷新周期 100 ms 留足余量。
- 本地执行的基础动作不再上报，避免和网关重复执行；`24` 仍上报，同时用于取消本地脉冲和电脑路线。

### 3.4 `main.c`：启动配置与接线

```c
/* 启动时一次性设置，失败只警告 */
WriteReg(DF2301Q_REG_SET_VOLUME, 6);       /* 0x05，1-7 */
WriteReg(DF2301Q_REG_WAKE_TIME, 30);       /* 0x06，秒 */
```

`VoiceTask` 里读到 ID 后：`VoiceLocalDispatch(id)`（内部决定本地还是入队），不再直接 `VoiceCommandObserve`。

### 3.5 `wireless.c`：邮箱与仲裁

```c
#define VOICE_MAILBOX 4
static struct { unsigned id, event, at; } vq[VOICE_MAILBOX];
static unsigned vqHead, vqCount, lastEvent, lastPollAt;

static void voice_push(unsigned id, unsigned event) {
    if (event && event == lastEvent) { duplicate = 1; return; }
    if (event) lastEvent = event;
    if (vqCount == VOICE_MAILBOX) { vqHead = (vqHead + 1) % VOICE_MAILBOX; vqCount--; }
    vq[(vqHead + vqCount) % VOICE_MAILBOX] = (typeof(vq[0])){id, event, osKernelGetTickCount()};
    vqCount++;
}
```

- `accept_voice_task`：解析两字段（固定顺序：`command_id`、可选 `event_id`）；24 清队列 + `owner=0` + `CarWifiStop()`。
- `take_voice_task`：刷新 `lastPollAt`；返回最老一条并从队列移除。
- 新增 `GET /voice/status`。
- `control()` 的 409 增加 `"code"`；`arm` 仍拒绝 `pendingVoiceId==24`（改为拒绝队列中存在 24）。

### 3.6 `voice_gateway.py`：意图层

```python
class VoiceMap:
    def __init__(self, path=None):
        data = json.loads(path.read_text("utf-8")) if path else {"commands": {}}
        self.version = data.get("version", 1)
        self.defaults = {"level": 20, "ms": 500, **data.get("defaults", {})}
        self.commands = {str(k): v for k, v in data["commands"].items()}

    def resolve(self, command_id):
        return self.commands.get(str(command_id))
```

动作类型与落点：

| `do` | 行为 | 落点 |
| --- | --- | --- |
| `forward` / `backward` | 定时脉冲 | 本地执行（网关只记录）；`local:false` 时走 `execute` |
| `turn` | 原地转，角度 ÷ `--turn-deg-per-sec` | 未标定 → 409 提示 |
| `goto` | 现有导航（可多目标） | `SceneNavigation` |
| `home` | 回起点（新增） | `plan_home()` |
| `macro` | 多步拼成一条动作序列，单次 arm | `execute` |
| `fast` | 下一次 arm 用 `arm-fast` | 包装 `post` |
| `level` | 调整后续手动动作轮速（±5，夹 5–30） | `self.level` |
| `stop` | 停车 | 现有 |

`fast` 的拦截方式（不改 `run_car_route.execute` 签名）：

```python
def post_with_mode(body):
    return self.post("arm-fast" if self.fast and body == "arm" else body)
```

stop 位姿修正：

```python
if self.navigation:
    if stop_only or cancel.is_set() or error is not None or segment is None:
        self.navigation.edit_pose("unknown")
    elif self.state in ("completed", "previewed"):
        self.navigation.finish(target_id, segment)
```

### 3.7 `scene_navigation.py`：回起点

```python
def plan_home(self):
    if self.source == "unknown" or self.pose is None:
        return None
    # 用当前位姿的 geometry 与场景起点的 geometry 求转向角/距离
    turn, distance = self._delta_to(self.scene_start_geometry)
    return {"turn_deg": turn, "distance_cm": distance, ...}
```

若起点位姿从未记录（`source=="start"`），直接返回"已在起点"。

### 3.8 Dashboard 语音面板

- `#voice-panel`：最近 10 条 `{ID, 名称, 时间, 结果, 耗时}`、队列深度、`polling` 状态。
- "注入 ID" 按钮：POST `/voice/command`，不接硬件也能测动作链。
- 映射状态：显示 `voice_map.json` 版本与未映射 ID。
- `GET /voice/status`、`POST /voice/test`、`PUT /voice/map` 三个网关端点。

---

## 4. 配置与部署

### `voice_map.json`（完整示例）

```json
{
  "version": 1,
  "defaults": { "level": 20, "ms": 500 },
  "commands": {
    "22": { "do": "forward",  "local": true },
    "23": { "do": "backward", "local": true },
    "24": { "do": "stop" },
    "5":  { "do": "turn", "deg": 30,  "local": true },
    "6":  { "do": "turn", "deg": -30, "local": true },
    "7":  { "do": "goto", "target": "blue_cup" },
    "8":  { "do": "goto", "target": "figurine" },
    "9":  { "do": "home" },
    "10": { "do": "macro", "steps": [
              { "do": "turn", "deg": 90 },
              { "do": "forward", "ms": 400 },
              { "do": "stop" } ] },
    "11": { "do": "fast" },
    "12": { "do": "level", "delta": 5 }
  }
}
```

- 只需要一份 `tools/voice_map.json`；`VOICE_LOCAL_CONTROL` 开关决定基础动作由谁执行，映射表本身不用改。
- 表必须带 `version`；网关不认识就拒绝启动，避免固件/配置错配。

### `voice_remote/wifi_local.h`

```c
#define VOICE_WIFI_SSID "BearPi-Car"
#define VOICE_WIFI_PASSWORD "实际口令"
#define VOICE_BACKEND_IP "192.168.4.1"
#define VOICE_BACKEND_PORT 80
#define VOICE_LEFT_ID 5
#define VOICE_RIGHT_ID 6
#define VOICE_TURN_MS 300
#define VOICE_LOCAL_CONTROL 1
```

### 本机待补

1. 复制两份 `wifi_local.h` 并填口令（当前只有 `.example.h`）。
2. `python -m pip install -r requirements.txt`（本机缺 pyserial，`--serial-port` 起不来）。
3. `python tools/embed_web.py` 生成 `web_assets.h` 后再编译。

---

## 5. 实施顺序

| 里程碑 | 内容 | 验收 | 工时 |
| --- | --- | --- | --- |
| **M0 基线** | 填配置、装依赖、烧 v12、跑通四项 | 见 §6 的 A1–A4 | 0.5 天 |
| **M1 映射层** | `voice_map.json` + `VoiceMap` + 左右转 + 未知 ID 日志 | 说"左转"原地转；改 JSON 不动固件即可改动作 | 1 天 |
| **M2 本地控制** | `VOICE_LOCAL_CONTROL`、`voice_control.c`、全 ID 转发 | 拔掉电脑，五动作可用；手机驾驶时被拒 | 2.5 天 |
| **M3 车端 v13** | 4 槽邮箱、事件号、`/voice/status`、409 code、token | 连发两条都执行；重试不重复；冲突有原因 | 2 天 |
| **M4 扩展交互** | 多目标、回起点、确认、宏、急速、语音面板 | 说"去摆件""回起点"可执行；面板能注入/绑定 | 3 天 |

顺序理由：M0 先拿到可复现基线；M1 只改软件、风险最低且解锁左右转；M2 是体验质变；M3 的固件改动需要 M2 的协议字段先定；M4 依赖前三者。

---

## 6. 验收矩阵

### 6.1 第一组（M0，必须全过）

| 编号 | 操作 | 预期 |
| --- | --- | --- |
| A1 | 短按 F1，说"前进" | 手持 `[VOICE] ID=22`、`[REMOTE] ID=22 reported HTTP=204`（v12）/`HTTP=200`（v13）；网关 `[car poll] ID=22: accepted (202)`；车 `[CAR] DRIVE STATE 4 error=0`，0.5 s 后 `[CAR] STOP` |
| A2 | 说"后退" | `[VOICE] ID=23`；车 `[CAR] DRIVE STATE 3 error=0`；0.5 s 后停 |
| A3 | 前进途中说"停车" | `[VOICE] ID=24`；车立即 `[CAR] STOP`；网关 `motion state: stopped` |
| A4 | 连说两次"前进" | 两次之间串口出现 `ID=0` 才允许第二次动作；不得出现一次口令两次动作 |

### 6.2 第二组（M2/M3）

| 编号 | 操作 | 预期 |
| --- | --- | --- |
| B1 | 手机按住油门时说"前进" | 车不动；手持打印 `[LOCAL] busy`；网关记录被拒原因 |
| B2 | 前进途中拔手持板电源 | 车 ≤700 ms 停（看门狗） |
| B3 | 断 Wi-Fi 后说口令 | 手持不入队、不误发；恢复后重新可用 |
| B4 | 同一 `event_id` 重发两次 | 只执行一次，第二次返回 `duplicate` |
| B5 | 连发"前进"+"左转"（网关模式） | 两条都执行，不互相覆盖 |
| B6 | 导航途中说"停车" | 立即停，且 `/status.navigation.source == "unknown"` |

### 6.3 第三组（M4）

| 编号 | 操作 | 预期 |
| --- | --- | --- |
| C1 | 说"去摆件" | 规划并执行到摆件停车点（需右转标定） |
| C2 | 说"回起点" | 从当前停车位姿返回起点 |
| C3 | 实车"去蓝杯" | 默认要求"确认"后再动；未确认 5 s 自动取消 |
| C4 | 说"急速" | 下一次动作用 `arm-fast`，车端 100% 上限 |
| C5 | 说"慢一点/快一点" | 后续手动动作轮速 ±5，状态页可见 |

### 6.4 指标记录

每词 10 次：成功次数、误触发次数、停车时延（P50/P95）、端到端时延（注入 ID → `state=running`）。写入 `docs/voice-handoff.md` 的验收表。

---

## 7. 风险、回滚与不做的事

| 风险 | 处置 |
| --- | --- |
| 本地执行与网关重复动作 | 手持端把本地执行的口令从上报队列排除，只上报 24 与扩展口令；`local` 标记保留给将来需要遥测的场景 |
| 手持端阻塞导致停车读不到 | 本地执行放独立任务 + `cancelLocal` 标志，绝不在 I²C 任务里 sleep |
| 固件/网关版本错配 | `voice_map.json` 带 `version`；`/voice/status` 带 `version`；不匹配拒绝启动 |
| 协议改动破坏老固件 | 字段只增不减；204→200 不影响老手持端（只看状态码） |
| 识别率不达标 | 音量 6、唤醒时长 30 s；验收按实测记录，不承诺指标 |
| 误触发 | 全 ID 转发后网关有日志；可在网关加 ID 黑名单，无需重烧 |

回滚：把 `VOICE_LOCAL_CONTROL` 设为 0 重烧手持端即回到"全部交给电脑"；映射表不用换。车端可单独回滚 v12（邮箱/仲裁改动向后兼容）。

**明确不做**（本轮）：ESP32 换方案、UART 模式、任意文本 TTS、避障/里程计、单板车载。理由：前两项要重写识别层，后三项需要新硬件或新传感器，收益/风险不匹配。

---

## 8. 一句话总结

先把"识别 → 上报 → 执行 → 停车"这条链在四种口令上验穿（M0），再用映射表解锁左右转（M1），然后把基础动作搬进手持端去掉电脑（M2），最后补车端可靠性和多目标语音（M3/M4）。全程保留 `VOICE_LOCAL_CONTROL=0` 的回退路径，不碰 v12 的停车与看门狗逻辑。
