# 第二块 BearPi 的离线语音命令上报

烧录目标为手持端 BearPi-HM Nano（Hi3861）。SEN0539（DF2301Q）离线识别口令，手持板约每 100 ms 通过 I²C 读取命令 ID。本项目的手持板通过小车热点直控四个方向，车板需要支持 `timed-v1`。停车 ID 24 会中止本地动作并上报车板。目标 A、B 和返航经车板转交电脑。导航台的语音开关仅控制电脑是否取任务，关闭后手持板的基本驾驶仍然有效。

短按手持板的 **F1** 可以通过 I²C 唤醒模块。等 ASR 灯亮起或唤醒提示播完，就能直接说“前进”之类的口令。长按 F1 只发送一次唤醒。

## 接线

断电后将语音模块拨到 **I²C**，按引脚丝印接到第二块板。使用 3.3 V I²C 信号，供电方式和电流余量见[语音遥控交接](../docs/voice-handoff.md)。

| SEN0539 | 第二块 BearPi |
| --- | --- |
| D/T（SDA） | IO00 |
| C/R（SCL） | IO01 |
| GND | GND |
| VCC | V3.3，先核对供电余量 |

## 配置手持板和电脑

从样例创建或更新 `voice_remote/wifi_local.h`。若文件已存在，保留已配置的口令并核对下表中的字段。Git 忽略此文件。旧配置中已有 `CAR_AP_PASSWORD` 时，可以把 `VOICE_WIFI_PASSWORD` 定义为 `CAR_AP_PASSWORD`。

```bash
cp -n voice_remote/wifi_local.example.h voice_remote/wifi_local.h
```

| 配置项 | 填写值 |
| --- | --- |
| `VOICE_WIFI_SSID`、`VOICE_WIFI_PASSWORD` | `BearPi-Car` 和小车当前热点口令 |
| `VOICE_BACKEND_IP` | `192.168.4.1` |
| `VOICE_BACKEND_PORT` | `80` |
| `VOICE_LEFT_ID`、`VOICE_RIGHT_ID`、`VOICE_BLUE_CUP_ID` | 对应自学习口令的实测 ID（本机左 5、右 6，保留 7/8/9 给导航，避开 22/23/24），非零值须不同；`0` 表示暂未启用 |
| `VOICE_FORWARD_ALL` | `1`（默认）上报除 0 和本地动作外的 ID，导航需要保持开启 |
| `VOICE_LOCAL_CONTROL` | `1`（默认）手持端直接执行基础动作；`0` 全部交给电脑 |
| `VOICE_FORWARD_MS`、`VOICE_TURN_MS` | 本地前进/后退与原地转的时长，本机和样例为 500 / 150 ms，未定义时为 500 / 300 ms |
| `VOICE_LOCAL_LEVEL` | 本地动作轮速，默认 20（车端映射为 30% 占空比） |
| `VOICE_VOLUME`、`VOICE_WAKE_SECONDS` | 模块音量 1–7（默认 7）与唤醒时长（默认 15 秒） |
| `VOICE_REPLY_AUDIO` | `1`（默认）每识别到一条口令播放模块应答音；`0` 关闭 |
| `VOICE_BOOT_PROMPT` | `1`（默认）上电播一次唤醒提示音，用作扬声器自检 |
| `VOICE_TOKEN` | 可选共享口令；车端在 `wifi_local.h` 配同名值后生效 |

电脑和手持板都访问小车的固定 IP。电脑在热点上分配到的地址可以变化。

## HTTP 接口和上报规则

手持板向 `http://192.168.4.1/voice/command` 发送以下请求。车端 v13 返回 `200` 和队列状态；旧固件返回 `204` 也能识别。

```http
POST /voice/command HTTP/1.1
Content-Type: application/json

{"command_id":24,"event_id":17}
```

- 固定 ID 为前进 `22`、后退 `23`、停车 `24`。本地控制的四个方向只发往 `/control`，不进入语音邮箱。
- 第一次成功的 I²C 读数用作基线。同一个 ID 连续读到时只上报一次；成功读到 `0` 或其他 ID 后，可识别下一次相同口令。I²C 读取失败保留上一个成功 ID。
- 停车优先：清空队列里等待上报的移动和导航口令。车端收到 `24` 后停车并释放轮控会话，电脑取到 `24` 后取消当前路线并发出 `stop`。
- 事件号 `event_id` 每个事件递增，车端用它丢弃重试造成的重复；`GET /voice/status` 可查 `queue`、`polling`、`owner`。
- 离线读到的事件、掉线时排队的事件、等待超过约 500 ms 的事件都会丢弃。HTTP 请求只尝试一次，失败日志带命令 ID 和失败阶段或 HTTP 状态码。

导航台开启语音后每约 150 ms（运动中约 350 ms）请求 `GET /tasks/next`，请求头为 `X-Car-Control: 1`。有任务时返回 `200` 和 JSON，空时返回 `204`。车端邮箱最多排 4 条、每条约 2 秒有效；待取停车优先，期间新移动指令会收到 `409`（`code` 为 `stop_pending`）。这条链路使用单个轮询进程。

## 声音反馈

模块识别成功后不会自己说话，必须由固件写播放寄存器。当前固件：

- 启动时写 `0x04=0` 取消静音、`0x05` 设音量、`0x06` 设唤醒时长，然后播一次唤醒提示音作为自检；串口打印 `[VOICE] volume=… wake=…` 和 `[VOICE] boot prompt`。
- 每识别到一条口令（0 和 1 除外），写 `0x03=该 ID`，播放模块内置的对应应答音；`VOICE_REPLY_AUDIO=0` 可关闭。
- 若上电仍没有提示音，先检查 SPK2 扬声器接线和 `VOICE_VOLUME`，再看串口读回的音量；模块只认本地音频，不能播放任意文本。

## 手持板直接控制

| 口令 | ID | 左、右轮档位 | 车端计时 |
| --- | --- | --- | --- |
| 前进 | 22 | 20、20 | 500 ms |
| 后退 | 23 | -20、-20 | 500 ms |
| 左转 | 5 | -20、20 | 150 ms |
| 右转 | 6 | 20、-20 | 150 ms |

手持板向 `/control` 发送 `arm`，确认会话支持 `timed-v1` 后只发一次 `timed <会话> 1 <左轮> <右轮> <毫秒>`。车板从电机启动后计时，到点停车。手持板发送 `progress <会话> 1` 保持连接并查询完成状态，收到 `done` 后用 `stop` 释放会话。车板保留 700 ms 失联停车保护。

- 运动请求丢失回执时只查进度，不重复下发移动。动作期间的新方向、500 ms 内同一方向的回声和断线时的待执行动作会被丢弃。
- `arm HTTP=409` 表示未获得控制权，可能有导航任务或待处理的停车口令。手持板不会抢占当前任务。要中断请说“停车”或用导航台的停车按钮。
- 目标 A、B 和返回起点分别上报 7、8、9。电脑连上热点后在导航台开启语音，等旧口令清理完再说话。
- 手持板直控会改变小车实际位置，电脑没有收到这些移动。再开始导航前，请把车摆回拍摄起点和朝向并重置定位。

## 训练左右转并启用

本机已学习左转 5、右转 6。只更新 BearPi 固件无需重学。使用其他模块时，请先核对学习 ID，再修改本地配置。

1. 训练时断开电机电池，保持语音板和模块供电。以 **115200、8N1** 查看手持板串口。现有固件会打印所有变化的 `[VOICE] ID=数字`，未启用的学习词也能观察。
2. 短按 F1 唤醒模块，说“学习命令词”，按提示重复“左转”，通常需要三遍；下一条学习“右转”，同样按提示重复，最后说“退出学习”。如果已有“去蓝杯”等学习词，先登记需要保留的词；厂家说明新一轮学习前需清除旧学习词，因此需要把要保留的词一起重新学习，并重新核对全部 ID。详见[厂家学习与删除说明](https://wiki.dfrobot.com.cn/SKU_SEN0539_Gravity_Voice_Recognition_I2C_UART)。
3. 重新唤醒，分别说“左转”“右转”，记录实际 `[VOICE] ID=...`。两个 ID 应在 **5–21** 内且互不相同，也不能与“去蓝杯”冲突。学习顺序不作为最终 ID 的依据。
4. 把实测值填入 `voice_remote/wifi_local.h` 的 `VOICE_LEFT_ID`、`VOICE_RIGHT_ID`，按下文重新编译并烧录**手持板**。未启用的词保持 `0`。小车已运行 `timed-v1` 时无需重烧小车。

离线回归测试不连接小车：`python -m unittest discover -s verification -p "voice*.py" -v`。

## 在 Ubuntu 中编译

使用编译车端 v12 时用的完整 BearPi-HM Nano SDK。下面假设已进入 `BearPi-Car` 仓库根目录。把 `sdk` 改成 Ubuntu 中实际含有 `build.py` 的 SDK 根目录。命令使用 SDK 默认的 `lite_component("app")`，在子 shell 内临时选择语音示例，退出时恢复原有的 `sample/BUILD.gn`。

```bash
(
  set -e
  sdk="$HOME/project/bearpi-hm_nano"
  sample="$sdk/applications/BearPi/BearPi-HM_Nano/sample"
  artifact=Hi3861_wifiiot_app_allinone.bin
  export PATH="$HOME/gcc_riscv32/bin:$HOME/gn:$HOME/ninja:$PATH"

  test -f "$sdk/build.py"
  test -f "$sample/BUILD.gn"
  test -f voice_remote/wifi_local.h
  mkdir -p "$sample/my_tasks/voice_remote"
  cp voice_remote/*.c voice_remote/*.h voice_remote/BUILD.gn "$sample/my_tasks/voice_remote/"
  backup=$(mktemp "$sample/BUILD.gn.voice.XXXXXX")
  cp -p "$sample/BUILD.gn" "$backup"
  trap 'mv -f -- "$backup" "$sample/BUILD.gn"' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  cat > "$sample/BUILD.gn" <<'GN'
import("//build/lite/config/component/lite_component.gni")

lite_component("app") {
  features = [ "my_tasks/voice_remote:voice_id_reader" ]
}
GN

  cd "$sdk"
  python3 build.py BearPi-HM_Nano
  test -s "out/BearPi-HM_Nano/$artifact"
  mkdir -p out/voice_remote/voice-events
  cp "out/BearPi-HM_Nano/$artifact" "out/voice_remote/voice-events/$artifact"
  printf '\nVoice firmware: %s/out/voice_remote/voice-events/%s\n' "$sdk" "$artifact"
)
```

编译成功后，从 SDK 的 `out/voice_remote/voice-events/` 取固件烧录。同一个 SDK 的 `sample/BUILD.gn` 是共享的，请等当前构建结束再启动其他任务。

## 烧录和联调

1. 这次只烧手持板。小车已运行 `timed-v1`。两块板的烧录文件同名，务必选择 `voice_remote/out/handset-timed-v1/Hi3861_wifiiot_app_allinone.bin`。
2. 断开小车电机电池，关闭占用手持板串口的工具。HiBurn 选手持板 COM 口，勾选 Auto burn，点 Connect 后短按手持板 RESET。等待写入成功并断开 HiBurn。
3. 用 115200、8N1 打开手持板串口并复位，确认出现 `[LOCAL] handset timed-v1 left=5 right=6 level=20 straight=500ms turn=150ms` 和 `[REMOTE] Connected to BearPi-Car; DHCP ready`。
4. 保持车板供电，按 F1 后逐条测试。直控日志应显示 `[LOCAL] ID=5 timed-v1 wheels=(-20,20) 150ms` 和 `timed done`。确认方向时架空履带再接电机电池。实际角度会随电量和地面变化。
5. 完成直控测试后先恢复拍摄起点和朝向，重置定位。打开导航台的语音控制，确认语音已开启后测试 7、8、9。手持板日志应显示 `[REMOTE] ID=7 reported HTTP=200`。这仅表示车端收到了事件，路线执行结果请看导航台。

手持端扫描后使用匹配热点的 BSSID 连接。扫描日志仍显示频率，但连接配置的 `freq` 保持 `0`，使用普通异步连接，并沿用连接状态等待与 DHCP 超时机制。启动连接时应看到 `[REMOTE] Joining BearPi-Car (standard connect)`。

此版 SDK 将非零 `freq` 转为阻塞式快速连接；现场曾出现 `CONNECTED` 后约 5 秒返回 `code=-9`，随后应用主动断开并反复重连。`-9` 在此 SDK 中表示未知错误，不能直接判断为密码错误。普通连接用于绕开这条异常路径，烧录后以出现 `Connected to BearPi-Car; DHCP ready` 及后续 HTTP 成功作为实机验证依据。

`not found` 表示此次扫描未找到配置的热点。出现 `found` 后仍超时，可查看信号强度和 `disconnect reason`。原因码为 0 表示这轮没有收到非零原因码。
