# BearPi-Car 代码通读与语音控制扩展方案

> 基线：GitHub `739542/BearPi-Car` 最新提交 `29f8a26`（2026-11-23，Merge PR #1 "Add voice command gateway and 3D scene navigation dashboard"）。本地克隆已核对该 SHA 与远端一致。
> 本文档为新增分析文件，未改动任何源码；可自行删除或提交。
> **最终执行方案见 [voice-final-plan.md](voice-final-plan.md)**——它取代本文 §6 的选项罗列，给出架构决策、协议 v13、逐文件改动与验收矩阵。
> 2026-12-03：§5 缺口表中的 1–7、9–11、16 已实现（映射表、左右转、本地执行、4 槽邮箱、事件号、停车位姿、控制权提示），8/12/13/14/15 部分或待做。

---

## 0. 结论速览

1. **系统是四层结构**：SEN0539 离线识别模块 → 手持 BearPi（`voice_remote/`）→ 小车 BearPi v12 固件（`firmware/`，只做一个"邮箱"）→ 电脑网关（`tools/voice_gateway.py`，真正的意图执行者）。语音链路目前只完成"把命令 ID 搬运到电脑"这一段。
2. **语音只落地了 3 类动作**：前进 22、后退 23、停车 24。左右转在手持端留了配置位（`VOICE_LEFT_ID`/`VOICE_RIGHT_ID`），但网关没有映射——冒烟测试中 ID 5 直接返回 `422 command_id is not mapped`。
3. **除"停车"外，所有语音动作都依赖电脑常驻运行 `voice_gateway.py`**。车端只暂存 1 条、有效期 1 秒的指令；没有轮询进程时，说"前进"只会得到 `204`，车轮不动。
4. **扩展空间集中在三处**：手持端词表（现在写死在 `config.h`，加词要重烧固件）、车端邮箱与仲裁（单槽、无事件号、无 409 原因）、网关意图层（只有 4 个 ID 的硬编码分支）。
5. **最高性价比的三件事**：①手持端改为"全 ID 转发" + 网关 `voice_map.json`（以后加词只改配置、不重烧）；②手持端直接发 `/control` 控车（彻底去掉 PC 依赖）；③车端邮箱改多槽 + 事件号去重 + 409 带原因（可靠性与控制权仲裁）。

优先级建议：

| 优先级 | 事项 | 收益 | 预计工作量 |
| --- | --- | --- | --- |
| P0 | 手持端全 ID 转发 + 网关映射表 | 加口令不再重烧，解锁左右转/多目标 | 1–2 天 |
| P0 | 手持端内建 `/control` 执行器 | 无 PC 也能前进/后退/转弯/停车 | 2–3 天 |
| P1 | 车端邮箱多槽 + 事件号 + 409 原因 | 连续口令不丢、重试不重复、可提示"手机在驾驶" | 2 天 |
| P1 | 语音提示音/音量/唤醒时长（模块 0x03–0x06） | 有"收到/被拒"反馈，体验接近产品 | 0.5 天 |
| P2 | 导航二次确认、回起点、宏指令、语音调试面板 | 语音从"点动"升级为"任务" | 3–5 天 |
| P2 | 单板车载语音 / ESP32-S3 替代方案 | 形态升级 | 1–2 周 |

---

## 1. 代码基线与本机环境核对

| 项目 | 结果 |
| --- | --- |
| 远端最新提交 | `29f8a26`（GitHub API 确认，2026-11-23） |
| 本地 HEAD | `29f8a26`，`git status` 干净，无本地改动 |
| 工作副本配置 | `firmware/wifi_local.h`、`voice_remote/wifi_local.h` 均不存在（只有 `.example.h`），因此固件当前不可直接编译；`firmware/web_assets.h` 也未生成（被 `.gitignore` 忽略） |
| 本机串口 | 存在 `COM3`、`COM4`（无法从系统查询具体设备名，权限受限） |
| Python | 3.14.2，未安装 `pyserial`（`requirements.txt` 仅 `pyserial==3.5`） |
| 语音网关 | 当前未运行（8766/80 端口无监听） |
| 冒烟测试 | `python tools/voice_gateway.py --port 8767` 后依次注入 22/5/23/24/22：返回 `202/422/202/202/202`；`verification/voice_poll.py` 单测通过 |

也就是说：**代码功能完整、文档齐全，但本机还处于"配置未落地"的状态**（没有热点口令、没有 pyserial、网关未起）。语音联调前必须先补 `wifi_local.h` 并装 `pyserial`。

---

## 2. 系统架构

### 2.1 拓扑

```
                        ┌─────────────── 2.4 GHz，无外网，不依赖云 ───────────────┐
                        │                                                         │
 [SEN0539/DF2301Q] ─I²C─▶ [BearPi 手持端 voice_remote] ──HTTP──▶ [BearPi 车端 v12] │
   离线 ASR              · I²C1 轮询 100 ms                 POST     · 热点 BearPi-Car
   0x64, 0x02/0x03       · ID 去重、8 深队列、停优先        /voice/  · 192.168.4.1:80
                        · STA 连热点、DHCP、180 ms 单次 POST  command · 邮箱 1 槽 TTL 1 s
                        │                                                  │        │
 [手机浏览器] ────────HTTP /control (arm/drive/stop)──────────────────────▶│        │
 [电脑 voice_gateway] ─GET /tasks/next 100 ms 轮询───────────────────────▶│        │
        │  └──────────POST /control (arm/drive/stop)──────────────────────▶│        │
        └── 浏览器 3D 导航台 :8766（点云/GS/路线/重建）                              │
 [USB 串口 AT+CAR / AT+DRIVE / AT+JOY]──────────────────────────────────▶ UART0    │
                        └─────────────────────────────────────────────────────────┘
```

### 2.2 三条控制链路与优先级现状

| 链路 | 入口 | 鉴权 | 会话/序号 | 超时保护 |
| --- | --- | --- | --- | --- |
| 手机网页 | `POST /control`（`arm`/`arm-fast`/`drive`/`stop`） | 需 `X-Car-Control: 1` | `owner` 会话 + 递增 `seq` + 600 ms 刷新 | 700 ms 电机看门狗 |
| 电脑网关 | 同上，或 USB `AT+JOY` | 同上 | 同上（USB 无会话） | 同上 |
| 语音 | `POST /voice/command` | **无**（不校验 `X-Car-Control`） | 无 | 1 s 邮箱 TTL |

三者**没有统一仲裁**：语音写入邮箱时绕过 `owner`，网关执行时再靠 `arm` 是否成功来"碰运气"。`docs/voice-handoff.md` 也明确写了"无线协议没有统一仲裁 USB 来源"。

### 2.3 一次语音口令的完整时序（前进）

1. 模块识别到"前进"，I²C 寄存器 `0x02` 读到 22（`voice_remote/main.c:125`）。
2. 手持端 `VoiceCommandObserve` 发现 ID 变化且在白名单内 → 入队（`command.c:29-64`）。
3. `ReportCommands` 每 20 ms 取一条，`VoicePostCommand` 发 `POST /voice/command`，JSON `{"command_id":22}`，总期限 180 ms，**只试一次**（`voice_http.c:10-11,103-121`）。
4. 车端解析请求，把 22 存进单槽邮箱，返回 `204`（`wireless.c:106-125`）。
5. 电脑 `read_car_tasks` 每 100 ms 轮询 `/tasks/next`，取走 ID（`wireless.c:127-139`，`voice_gateway.py:356-399`）。
6. 网关 `_submit(22)` → 生成 `("forward", +20, +20, 0.5 s)`（`voice_gateway.py:44-47`）。
7. `execute()` 先 `arm` 拿 session，再以 100 ms 间隔连发 `drive`，0.5 s 后 `stop`（`run_car_route.py:61-93`）。
8. 车端 `CarSetWheels` 把 `20` 映射为 **30% 占空比**（`motor_test.c:85-103`：15 以下不变、30 → 60%、急速 → 100%），电机任务输出 PWM 并启动 700 ms 看门狗。

### 2.4 时延预算（估算，未实测）

| 环节 | 依据 | 量级 |
| --- | --- | --- |
| ASR 出词 | 模块内部 | 100–300 ms（未实测） |
| I²C 轮询等待 | 100 ms 周期 | 0–100 ms |
| 入队→HTTP 发出 | 20 ms 循环 | 0–20 ms |
| TCP 连接 + POST | 180 ms 硬上限 | 10–80 ms |
| 车端存邮箱 | 内存操作 | <1 ms |
| 网关轮询 | 100 ms 周期 | 0–100 ms |
| arm + 首帧 drive | 2 次往返 | 20–60 ms |
| **合计** | | **约 0.2–0.6 s（典型），最坏 >1 s** |

再叠加 0.5 s 的固定动作时长，用户感知的"说完到车动"约 0.5–1 s。要缩短，只能砍 I²C 轮询周期、轮询周期，或去掉"手持端→车端→电脑"的两跳。

---

## 3. 逐文件解读

### 3.1 根目录与文档

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `README.md` | 总入口 | 三条使用路径（手机驾驶 / 电脑导航台 / 源码编译）；明确语音联调要 `--poll-car --blue-cup-id`；版本 car-stage1-v12 |
| `requirements.txt` | Python 依赖 | 仅 `pyserial==3.5`（网关其余全是标准库） |
| `.gitignore` | 忽略规则 | 忽略 `wifi_local.h`（口令）、`web_assets.h`、`*.bin`、`local_reconstructions/` |
| `docs/design.md` | 需求分期 | 5 个阶段，语音是"阶段 5，模块到手、待接手"；非功能设计写了停车/失联/多端/离线四条原则 |
| `docs/hardware.md` | 器材接线 | 车端 DIR1/PWM1=IO10/IO07，DIR2/PWM2=IO12/IO08；语音模块为 SEN0539/DF2301QG V1.0，双麦 |
| `docs/voice-handoff.md` | 语音交接书 | 最权威的语音接入说明：接线表、I²C 地址 0x64、命令 22/23/24、验收 6 步 |
| `docs/media/cockpit.gif` | 手机驾驶台录屏 | 演示素材，不参与运行 |

### 3.2 车端固件 `firmware/`

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `motor_test.c` | 电机控制 + AT 命令 + 主循环 | 295 行，全系统最核心的执行层 |
| `wireless.c` | 热点 + HTTP 服务 + 语音邮箱 | 237 行，手机网页和语音任务的共同入口 |
| `BUILD.gn` | 组件定义 | `static_library("car_motor_test")`，源文件只有上面两个 |
| `build_car.py` | 借 OpenHarmony SDK 出包 | 拷源码到 SDK、临时改 `sample/BUILD.gn`、跑 `build.py`、算 sha256 写 manifest，失败不导出 |
| `wifi_local.example.h` | 热点口令模板 | 只有 `CAR_AP_PASSWORD`，实际文件不入库 |

**`motor_test.c` 要点**

- 上电先 `Stop()`：停 PWM、两个使能脚拉低并切回 GPIO（`motor_test.c:22-34`），符合"上电停车"。
- `StartWheels` 用 IO10/IO12 定方向、IO7/IO8 出 PWM；`l==100` 时直接把使能脚拉高（全占空比，不产生 PWM 边沿）（`:51-76`）。
- `CarSetWheels` 是手机/网关的入口：输入 ±30，先按 `peak` 做**分段增益**——15 以下线性保留手感，15 以上按比例压到 60%（普通）或 100%（急速）（`:85-103`）。这就是"摇杆小幅=精细、大幅=全速"的实现。
- 主循环每 10 ms 检查 `g_drive` 与 `g_drive_tick`，700 ms 未刷新就打印 `WATCHDOG STOP` 并停车（`:245-249`）。方向反转前强制停 100 ms（`Reverses`）。
- AT 协议三组：`AT+CAR=n`（点动，1–6，每次上限 500 ms）、`AT+DRIVE=c`、`AT+JOY=llrr`（四位十进制，30 为中点）。三组共用一把互斥锁，`g_busy`/`g_request` 保证同一时刻只有一个运动来源。

**`wireless.c` 要点**

- 热点固定 `BearPi-Car`、2.4G、信道 6、IP 192.168.4.1，自带 DHCP 服务（`:204-231`）。
- 静态网页三件套从 `web_assets.h` 直接返回，无需文件系统（`:155-157`）。
- `/control`：`status`/`arm`/`arm-fast`/`drive`/`stop`，会话 600 ms 过期，`drive` 校验 token、递增 seq、±30 边界（`:49-74`）。409 的响应体统一是 `{"error":"Release controls and retry"}`——**不区分"被手机占用"还是"序号回退"**。
- 语音邮箱：`pendingVoiceId` 单槽 + 1 s TTL；收到 24 立即停车并释放 owner；邮箱里是 24 时拒绝 `arm`、拒绝新的移动指令（`:106-125`）。
- `/tasks/next` 只认 `X-Car-Control: 1`，取走即清空（`:127-139`）。
- 请求解析是手写状态机：首行人脸识别式匹配路径，头部循环找 `Content-Length`（1–95）、`Content-Type: application/json`，正文严格 `{"command_id":N}`（`:82-104`）。**加字段必须同步改这个解析器。**

### 3.3 手持语音端 `voice_remote/`

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `main.c` | I²C 轮询 + F1 唤醒 | 100 ms 读 `0x02`；F1（GPIO11）写 `0x03=1` 唤醒；读失败只在错误码变化时打印 |
| `command.c` | 事件去重/队列 | 白名单 6 个 ID；同一 ID 必须"变过"才再报；停车清空队列；500 ms 过期 |
| `remote.c` | Wi-Fi STA + 上报循环 | 扫描选最强同 SSID 的 PSK AP、连 DHCP、20 ms 取队列表、断线重连 |
| `voice_http.c` | 极简 HTTP 客户端 | 非阻塞 connect + `select`，180 ms 覆盖连接/发送/首行，只解析状态码 |
| `config.h` | 编译期配置 | 端口 8766、三个学习 ID 默认 0，`#error` 强制 5–21 且互不相同 |
| `command.h` / `remote.h` | 接口声明 | 4 个函数 + `VoiceRemoteStart` + `VoiceTicks` |
| `BUILD.gn` | 组件定义 | `static_library("voice_id_reader")` |
| `wifi_local.example.h` | 配置模板 | SSID/口令/后端 IP/端口 + 三个 ID |
| `README.md` | 手持端手册 | 编译脚本、烧录、联调 6 步、日志样例 |

这一层的行为细节值得单独记：

- **去重语义**：`changed = lastId >= 0 && lastId != id`，首次读数只作基线；读到 0 或别的 ID 后，同一个词才能再触发。所以连续说两次"前进"中间必须等模块回到 0——文档也提醒"待串口出现 `ID=0` 后再说"。
- **白名单**：`id == 22 || 23 || 24 || VOICE_LEFT_ID || VOICE_RIGHT_ID || VOICE_BLUE_CUP_ID`（`command.c:37-39`）。**其他 ID 在手持端就被丢弃**，网关根本收不到。
- **队列**：容量 8，但事件 500 ms 过期、上报循环 20 ms，实际很少堆满；停车会把队列里的移动/导航全部丢弃并只保留停车。
- **上报**：`VoicePostCommand` 只发一次，失败只打日志（带阶段 `connect`/`send`/`response`），不重试；车端 204 即认为成功。
- **断线**：`ReportCommands` 每 250 ms 检查链路，掉线则清空队列并回到重连循环。

### 3.4 电脑网关 `tools/voice_gateway.py`（586 行，语音的"大脑"）

按职责拆成四块：

1. **`VoiceGateway` 状态机**（`:34-190`）
   - `manual_actions` 只有 22→前进、23→后退，时长 `--manual-seconds`（默认 0.5 s），轮速 `--wheel-level`（默认 20）。
   - `_submit` 校验：ID 必须是 `int`，且在 {22,23,24,cup_id} 内，否则 `422`；有任务在跑时只接受 24，其他返回 `409 "a movement or stop is already running"`。
   - 导航：若配置了 `--navigation-gs` 且目标是场景里的 target，就按当前位姿重新规划一段"转向+直行"。
   - 执行：`execute()` 统一处理 arm→drive 循环→stop，可被 `cancel` 事件中断。
2. **HTTP 服务**（`:192-319`）
   - `GET /status`、`GET /scene`、`/scene/cloud.ply`、`/scene/gaussians.ply`、静态 dashboard 资源。
   - `POST /stop`、`POST /navigate/<target>`、`POST /navigation/reset`、`POST /reconstruction`、`POST /voice/command`。
   - 导航/重置/重建都限制 `127.0.0.1`，并校验自定义头。
3. **物理输入**（`:322-399`）
   - 串口：正则 `\[VOICE\] ID=(\d{1,3})\r?\n` 且要求 ID 是行尾字段（兼容 bootloader 前缀），`previous_id` 去重。
   - 轮询：`GET /tasks/next`，0.35 s 超时，0.1 s 间隔，校验 1–255。
4. **`main()`**（`:402-586`）：参数校验（`--plan` 必须配 `--blue-cup-id`、cup ID 不能与 22/23/24 冲突、`--poll-car` 与 `--serial-port` 互斥、`--car-serial-port` 必须配 `--live`）→ 场景加载 → 速度标定 → 起服务。

### 3.5 手机驾驶台 `web/`

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `index.html` | 驾驶台骨架 | 驾驶页（油门/转向/挡位/路面 canvas）+ 表演页（录制、五种预设、计时） |
| `app.js` | 交互与状态机 | 双指输入、arm/pump、松手停车、失焦停车、录制回放、预设帧、Canvas 透视路面 |
| `board_transport.js` | 板端传输适配 | 把 `x,y` 映射成左右轮 ±30（含倒车转向修正），拼 `drive SESSION SEQ L R` 文本 |
| `style.css` | 样式 | 深色仪表盘、普通青/急速橙两套主题、响应式 |

`tools/embed_web.py` 在打包时把 `app.js` 里的 `api()` 整段替换成 `board_transport.js`——**同一套 UI，桌面预览和板端只差传输层**。这是这个仓库最巧的设计之一，语音若要做网页面板也可以照此模式。

### 3.6 3D 导航台 `dashboard/`

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `index.html` | 导航台骨架 | 顶栏连接/模式/停车；场景视图（点云/GS/俯视）；重建面板；目标搜索；路线步骤；语音配置提示 |
| `dashboard.js` | 945 行交互逻辑 | PLY 解析、正交投影、GS 覆盖层、目标选择、`/status` 750 ms 轮询、出发/重置、重建轮询 |
| `dashboard.css` | 样式 | 两列布局，窄屏单列 |
| `vendor/supersplat/*` | 第三方 3DGS 查看器 1.43.3 | 4 MB 打包，按需 `import()` |
| `demo/scene.json` | 示例场景 | 转向 10.34°、距离 23.81 cm、`cm_per_scene_unit` 5.16、几何五向量 |
| `demo/scene_push_blue_cup.json` | 推杯场景变体 | 供 `--push-cm` 演示 |
| `demo/desktop_objects.json` | 桌面物体索引 | 耳机/插排/笔记本的标注 |
| `demo/cup_and_car_semantic.ply` | 语义点云 | 蓝杯 255,115,20；小车 0,210,245 |

### 3.7 工具链 `tools/`

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `voice_gateway.py` | 语音网关 + 导航台后端 | 见 §3.4 |
| `run_car_route.py` | 路线执行器 | `arm`→按 100 ms 刷新 `drive`→`stop`；`--calibrate` 可做单次标定 |
| `scene_navigation.py` | 连续导航 | 从上一段停车位姿推算下一段转向角/距离；`edit_pose` 维护位姿来源 |
| `usb_car_control.py` | 串口 AT 适配 | 把 `arm/drive/stop` 翻译成 `AT+JOY`/`AT+CAR=0`，校验 v12 版本 |
| `dashboard_scene.py` | 场景清单加载/校验 | 校验 PLY 与 JSON 同目录、几何字段、GS 清单的 sha256/fov/轮廓点数 |
| `plan_car_route.py` | 离线路线标定 | COLMAP 三角化杯心 + 桌面法向 + 5% 分位近表面，输出 `turn_deg`/`distance_cm` |
| `align_navigation_gs.py` | 3DGS 与导航坐标对齐 | SVD 相似变换，要求 ≥3 张同哈希照片、中心误差 ≤5%、方向差 ≤5° |
| `cup_visual_hull.py` | 杯子视觉外壳 | 多视图掩码 + 凸包，给 GS 点选区域 |
| `segment_tabletop.py` | 零样本分割 | Grounding DINO + SAM2.1，输出 mask/overlay/results.json |
| `label_sparse_model.py` | 语义点云上色 | 多视图投票给稀疏点上色（蓝杯/小车） |
| `label_car_heading.py` | 人工标车头 | Tkinter 点选前/后点，至少 2 张图 |
| `reconstruct_scene.py` | COLMAP 重建 worker | SIFT→匹配→建图→导出，可选 Brush 训练 |
| `reconstruction_jobs.py` | 上传/作业管理 | 40 张/20 MB/160 MB 限额，魔数校验，子进程状态机 |
| `train_gaussians.py` | Brush 训练 | 900 s 超时，校验 PLY 头字段 |
| `embed_web.py` | 网页打包成 C 头 | 替换 `api()` 为板端实现，生成 `web_assets.h` |
| `requirements-vision.txt` | 视觉依赖 | torch/transformers/Pillow |

### 3.8 桌面端、遗留与验证

| 文件 | 作用 | 关键点 |
| --- | --- | --- |
| `desktop/control_panel.py` | Tk 串口控制台 | 连接后查 `AT+CAR=?` 认 v5–v12；键盘/摇杆/路线三合一；失焦停车 |
| `desktop/joystick.py` | 虚拟摇杆 | 死区 0.10，35 ms 刷新，0.65 s 无 ACK 松手 |
| `desktop/panel_features.py` | 路线与键盘 mixin | 方向键→4/3/5/6 与斜向 7/8/9/a；`AT+DRIVE` 0.85 s 超时；路线保存/回放 |
| `desktop/routes.py` | 路线校验与执行 | 1–40 步、每步 1–20、总 ≤80；`Runner` 等 `[CAR] TEST/STOP` 回执 |
| `desktop/test_controls.py` | 离线单测 | 假串口，覆盖校验/超时/失焦/丢 ACK |
| `legacy/bridge.py` | 旧手机 HTTP 桥（v6） | 已被板载网页取代，保留参考 |
| `verification/boot-v11.txt`、`boot-v12.txt` | 启动摘录 | v12 三行：READY/STOPPED、VERSION、AP READY |
| `verification/v11-manifest.json`、`v12-manifest.json` | 固件清单 | v12 sha256 `eebe179a…`，`hardware_test: NOT_RUN` |
| `verification/mobile.cjs` | Playwright E2E | 拦截 `/control` 断言 arm-fast/drive/stop、回放、三种屏幕尺寸无溢出、reduced-motion |
| `verification/voice_poll.py` | 轮询单测 | 伪造车端，验证 204/坏 JSON/重复 ID/24 的语义 |

---

## 4. 语音链路现状深挖

### 4.1 模块能力（DFRobot SEN0539 / DF2301Q）

| 项 | 值 | 在当前代码中的使用 |
| --- | --- | --- |
| I²C 地址 | 0x64（7 位） | `main.c:16` |
| 0x02 命令 ID | 读当前识别结果，0 表示无 | 100 ms 轮询（`:125`） |
| 0x03 播放 | 按命令 ID 播放本地应答音；写 1 进入唤醒 | 仅用于 F1 唤醒（`:56-70`） |
| 0x04 静音 | 1 静音 / 0 取消 | **未使用** |
| 0x05 音量 | 1–7 | **未使用** |
| 0x06 唤醒时长 | 0–255 秒 | **未使用** |
| 固定词条 | 中文版 135 条（英文版 121 条） | 只用到 22/23/24 |
| 自学习 | 17 条 + 1 条自学习唤醒词 | 最多用 3 条（左右转、蓝杯）；`config.h` 限定 5–21 |
| UART 备选 | 9600，帧头 F4F5、尾 FB；0x91 ASR 结果、0x92 播放、0x9A 唤醒/播放状态通知 | 未使用（模块拨到 I²C 侧） |

数据来源：[DFRobot 官方驱动头文件](https://github.com/DFRobot/DF2301Q/blob/master/DFRobot_DF2301Q.h)、[SEN0539 中文 wiki](https://wiki.dfrobot.com.cn/SKU_SEN0539_Gravity_Voice_Recognition_I2C_UART)。

**这意味着**：模块本身还有静音、音量、唤醒时长、状态通知、按 ID 播报等能力完全没被利用；扩展不需要换硬件。

### 4.2 协议与状态机

```
手持端                                   车端 v12                         电脑网关
I²C 0x02 ──▶ 去重/白名单 ──▶ 队列 ──▶ POST /voice/command ──▶ 邮箱(1槽,1s) ──▶ GET /tasks/next ──▶ 意图映射
  100ms        6 个 ID       8 深      180ms 单次              停优先            100ms 轮询         22/23/24/cup
```

字段只有 `command_id`；响应只有 `204`（成功）/`400`（非法）/`409`（停优先）；**没有事件号、没有时长、没有回执内容、没有重试**。

### 4.3 安全边界

- 上电停车、700 ms 看门狗、方向反转 100 ms 间隔——这三条是可靠的。
- 语音动作是**开环定时**：0.5 s、30% 占空比，没有测距/避障/编码器；地面摩擦、电量都会改变实际距离。
- `/voice/command` 不校验 `X-Car-Control`，同一热点下任何设备都能注入 ID（包括 24 停车）。课堂场景可接受，但值得加一个共享 token。
- 语音不能替代物理急停：目前"停车"依赖模块识别成功，识别失败时只能靠手机网页或断电。

---

## 5. 现有实现的 16 个具体缺口

| # | 现象 | 证据 | 影响 |
| --- | --- | --- | --- |
| 1 | 词表写死在固件，加词必须重烧手持端 | `config.h:18-35` 只允许 3 个学习 ID 且必须 5–21 | 扩展成本高，现场无法调 |
| 2 | 手持端只转发 6 个 ID，其他词直接丢弃 | `command.c:37-39` | 即使网关支持新词也收不到 |
| 3 | 网关不映射左右转，实测返回 422 | `voice_gateway.py:96-98`；冒烟测试 ID 5 → 422 | 文档承诺的"五种口令"只完成三种 |
| 4 | 单一导航目标（蓝杯） | `voice_gateway.py:99-100,504-505`；`--blue-cup-id` 只有一个 | 场景里"小摆件"等多目标没有语音入口 |
| 5 | 没有电脑就只剩"停车"能用 | `wireless.c:106-125` 只存邮箱；`README` 要求 PC 进程 | "离线语音"名不副实，演示必须带电脑 |
| 6 | 邮箱单槽，连续两条口令互相覆盖 | `wireless.c:21,122` | "前进"后立刻"左转"，前一条丢失 |
| 7 | 语音绕过 `owner`，手机驾驶时语音移动 → 网关 409/error | `wireless.c:62`；`voice_gateway.py:146-164` | 多端冲突时表现为"报错"，不是"礼貌拒绝" |
| 8 | 停车不重置导航位姿 | `voice_gateway.py:174-178`（`stop_only` 跳过 `edit_pose("unknown")`） | 路线中途停车后，下一次"去 X"按旧位姿规划，可能撞桌 |
| 9 | 执行中收到新移动口令一律 409 丢弃 | `voice_gateway.py:126-129` | 快速连续口令体验差；没有"打断/排队"策略 |
| 10 | 无任何语音反馈（提示音/TTS） | 车端 204 无 body；手持端只读状态行；模块 0x03–0x06 未用 | 用户不知道"收到没有/为什么不动" |
| 11 | HTTP 单次、180 ms 上限、无事件号 | `voice_http.c:10-11,103-121` | 丢一个包就丢一条命令；重试又会重复执行 |
| 12 | 唤醒无门控、无唤醒时长设置 | `main.c:56-70` 只写 0x03=1 | 电视/环境噪声可能误触发；每次都要按 F1 |
| 13 | 全链路两跳 + 两个 100 ms 轮询 | `main.c:89`、`voice_gateway.py:399` | 端到端 0.2–0.6 s，最坏 >1 s |
| 14 | `/voice/command` 无鉴权 | `wireless.c:152-197` 只校验 Content-Type | 热点内任意设备可注入 |
| 15 | 无语音专用状态/指标 | `/status` 只有 `blue_cup_id`、`last_command_id` | 无法统计成功率、误触发、停车时延 |
| 16 | 没有"确认/取消/回起点"等会话式交互 | 网关只处理单条 ID | 语音只能点动，不能下达任务 |

---

## 6. 扩展方案（按层，从"改配置"到"改形态"）

### L0 模块层：把没用到的能力用起来（0.5 天）

| 能力 | 改法 | 用途 |
| --- | --- | --- |
| 音量 0x05 | 启动时写 5–7 | 教室/电机噪声环境下提高识别率 |
| 静音 0x04 | 提供串口命令切换 | 演示时避免提示音盖住讲解 |
| 唤醒时长 0x06 | 写 20–60 s | 一次唤醒连续说多条口令，不用反复按 F1 |
| 播放 0x03 | 收到 204 后播一个"收到"应答音 | 最便宜的反馈，不需要改车端和网关 |
| UART 模式 | 若手持板有富余 UART，改 UART 可拿到唤醒/播放状态通知和版本号 | 更精确的状态机；但接线和驱动都要重做，优先级低 |

注意：0x03 只能播放模块内置的应答音（按命令 ID），**不是任意文本 TTS**。要"说出路线名"必须外加语音合成或换方案。

### L1 手持端：词表外置 + 全 ID 转发（P0，1–2 天）

核心改动只有一处——把白名单从"6 个 ID"改成"除 0 外全部转发"（可保留一个屏蔽表）：

```c
/* command.c：替换 37-39 行的白名单判断 */
#ifndef VOICE_FORWARD_ALL
#define VOICE_FORWARD_ALL 1
#endif
static bool Reported(unsigned int id)
{
#if VOICE_FORWARD_ALL
    return id != 0;                 /* 由网关决定是否已映射 */
#else
    return id == FORWARD_ID || id == BACKWARD_ID || id == STOP_ID ||
           id == VOICE_LEFT_ID || id == VOICE_RIGHT_ID || id == VOICE_BLUE_CUP_ID;
#endif
}
```

配套把 `config.h` 的 `#error` 限制放宽为"0 或 1–255"，并允许最多 N 个学习词（模块上限 17）。

收益：**以后加口令只改网关配置，不再重烧手持端**；未知 ID 在网关侧打日志，正好用于"训练模式"登记。

同时建议加两个小改动：

- 上报失败重试 1 次（间隔 40 ms），车端配合事件号去重（见 L2），避免丢包丢命令。
- 事件 500 ms 过期对"导航类"口令偏短（网络抖动就丢），建议按 ID 分档：22/23 保持 500 ms，导航/宏 2 s。

### L1.5 手持端直控：去掉 PC（P0，2–3 天）

这是**体验提升最大**的一项。手持端已经有 HTTP 客户端（`voice_http.c`），只需再加一个 `/control` 客户端：`arm` 拿 session → 10 Hz 发 `drive` → 定时 `stop`。

```c
/* 伪代码：voice_direct.c */
void VoiceDirectForward(unsigned id) {
    int level = 20, ms = 500;
    if (!CarArm(&session)) { PlayPrompt(PROMPT_BUSY); return; }   /* 409：手机在驾驶 */
    uint32_t end = osKernelGetTickCount() + VoiceTicks(ms);
    unsigned seq = 0;
    while (osKernelGetTickCount() < end && !CarStopRequested()) {
        CarDrive(session, ++seq, level, level);
        osDelay(VoiceTicks(100));
    }
    CarStop();
}
```

设计要点：

- 只实现 22/23/24 + 左右转，**不做导航**（导航仍归 PC）。
- `arm` 失败（手机占用）时播"正在驾驶"提示音，而不是硬闯。
- 停止口令必须能打断本地循环（与 I²C 监听同优先级）。
- 这样"离线语音"才真正离线：一块车板 + 一块手持板 + 模块即可演示五种口令。

### L2 车端：邮箱扩容 + 事件号 + 仲裁（P1，2 天）

```c
/* wireless.c：把单槽换成 4 槽环形队列 */
#define VOICE_MAILBOX 4
static struct { unsigned id, event; uint32_t at; } vq[VOICE_MAILBOX];
static unsigned head, count, lastEvent;

static void voice_push(unsigned id, unsigned event) {
    if (event && event == lastEvent) return;          /* 重试去重 */
    if (event) lastEvent = event;
    if (count == VOICE_MAILBOX) { head = (head + 1) % VOICE_MAILBOX; count--; }
    vq[(head + count) % VOICE_MAILBOX] = (typeof(vq[0])){id, event, osKernelGetTickCount()};
    count++;
}
```

配套三件事：

1. **`/tasks/next` 返回最老的一条**，`/voice/status` 返回 `{"queue":n,"last_id":x,"owner":"web|voice|none"}`。
2. **409 带原因**：`{"error":"busy","source":"web"}` / `"seq"` / `"expired"`，网关据此提示"手机正在驾驶"。
3. **鉴权**：`/voice/command` 增加可选 `X-Voice-Token`，与 `wifi_local.h` 里的口令一致；不配则维持现状（兼容）。

协议 v2 建议（向后兼容）：

```http
POST /voice/command
{"command_id":22,"event_id":173,"hold_ms":500}

HTTP/1.1 200 OK
{"queued":1,"prompt":2}
```

`event_id` 用于重试去重，`hold_ms` 让网关/手持端不必猜时长，`prompt` 让手持端播对应应答音。老固件只认单字段，所以升级要**先网关后固件**或双栈解析。

### L3 网关：`voice_map.json`（P0，1–2 天）

把 `manual_actions` + `cup_id` 的硬编码换成一个可热加载的映射表：

```json
{
  "version": 1,
  "defaults": { "level": 20, "manual_ms": 500 },
  "commands": {
    "22": { "action": "forward",  "seconds": 0.6 },
    "23": { "action": "backward", "seconds": 0.6 },
    "24": { "action": "stop" },
    "5":  { "action": "turn", "deg": 30 },
    "6":  { "action": "turn", "deg": -30 },
    "7":  { "action": "target", "target": "blue_cup" },
    "8":  { "action": "target", "target": "figurine" },
    "9":  { "action": "target", "target": "start" },
    "10": { "action": "macro", "steps": [{ "forward": 0.3 }, { "turn": 90 }, { "forward": 0.5 }] },
    "11": { "action": "mode", "value": "sport" }
  }
}
```

网关侧只需一个解析器：

```python
class VoiceMap:
    def __init__(self, path=None):
        self.defaults = {"level": 20, "manual_ms": 500}
        self.commands = {}
        if path:
            self.commands = {str(k): v for k, v in json.loads(path.read_text("utf-8"))["commands"].items()}

    def resolve(self, command_id):
        return self.commands.get(str(command_id))
```

`_submit()` 改为：`intent = map.resolve(id)`；`intent is None` → `422 {"error": "未映射的命令 ID", "id": id}`；`forward/backward/turn` 走 `timed_actions`；`target` 走 `SceneNavigation`；`macro` 走 `execute()` 串行；`mode` 切换 `--wheel-level`/`fast`。

**左右转的具体动作**：原地转用 `(-level, +level)` / `(+level, -level)`，时长 = `角度 / --turn-deg-per-sec`。没有标定时直接返回 409 并提示，这与现有导航的"未标定不让实跑"原则一致。

**多目标**：把 `--blue-cup-id` 泛化为 `--voice-target 7=blue_cup --voice-target 8=figurine`，或直接由 `voice_map.json` 决定；`scene["voice_navigation_configured"]` 改成"至少一个目标配了语音 ID"。

### L4 交互与反馈（P1–P2）

1. **确认/取消**：导航类口令先存 `pending_intent`（5 s 有效），说"确认"才执行，说"取消/算了"清除；需要再学两个词。
2. **回起点**：`SceneNavigation` 增加 `history`，或直接构造 `target_id="start"` 的合成目标（转向角 = 当前朝向反方向，距离 = 与起点距离）。停车后 `edit_pose("unknown")`，避免旧位姿。
3. **打断/排队**：`_submit` 增加 `policy`：`queue`（默认，最多等 2 s）、`interrupt`（先 stop 再执行）、`drop`（现状）。语音建议 `interrupt`，因为"停车"和"左转"通常意味着改主意。
4. **语音调试面板**（dashboard 新增一块）：
   - 显示最近 10 条 `{ID, 映射名, 时间, 结果}`、队列深度、端到端时延；
   - "注入 ID" 按钮（直接 POST `/voice/command`），不用真说话就能测；
   - "训练模式"：捕获未知 ID → 下拉选动作 → 写回 `voice_map.json`；
   - `GET/PUT /voice/map` 支持热加载。
5. **指标**：每词成功次数、误触发次数、停车时延、平均端到端时延，输出 JSON，直接对应交接文档里的验收表。

### L5 形态升级（P2，1–2 周）

| 方案 | 做法 | 优点 | 风险 |
| --- | --- | --- | --- |
| 单板车载 | 把 `voice_remote` 合进车端固件，模块接车板 IO00/IO01（车端未占用） | 少一块板、少两跳网络、时延最低；仲裁在同一 MCU 内 | 电机噪声直逼麦克风；3.3 V 峰值 370 mA 需确认供电；IO00/IO01 与调试口不冲突但要复核 |
| 手持板 + 直控（L1.5） | 保留两块板，去掉 PC | 改动小、可回退、演示可靠 | 手持板要维护一套运动逻辑（与网关重复） |
| ESP32-S3 + ESP-SR | 换识别前端，支持自定义唤醒词、更多命令、I²S 喇叭 TTS | 词表自由、可播报路线名 | 要重写识别层和联网层，工作量最大 |

推荐顺序：**先 L1/L1.5/L2（软件），再评估单板车载**；ESP32 方案只在需要"任意文本播报/开放词表"时才考虑。

---

## 7. 路线图

| 阶段 | 内容 | 交付物 | 验收 |
| --- | --- | --- | --- |
| M1（1 周） | L1 全 ID 转发 + L3 `voice_map.json` + 左右转 | `command.c` 改动、`voice_map.json`、网关 `VoiceMap` | 说"左转"车轮原地转；新增一条学习词不改固件即可生效 |
| M2（1 周） | L1.5 手持端直控 | `voice_direct.c` | 拔掉电脑，五种口令可用；手机驾驶时语音移动被礼貌拒绝 |
| M3（1 周） | L2 邮箱/事件号/409 原因/鉴权 | 固件 v13 + 网关兼容层 | 连续两条口令都执行；重试不重复；`/voice/status` 可查 |
| M4（1 周） | L4 确认/回起点/打断策略/调试面板 | dashboard 语音面板、`voice_map` 热加载 | UI 能注入 ID、绑定未知词、看到时延 |
| M5（按需） | L5 单板车载或 ESP32 | 新版固件/硬件 | 噪声环境识别率、停车时延达标 |

版本策略：车端另立 `car-stage1-v13`，保留 v12 基线（交接文档明确要求）；手持端与网关同步升 minor 版本；`voice_map.json` 带 `version` 字段，网关拒绝不认识的版本。

---

## 8. 新增测试建议

| 测试 | 做法 | 断言 |
| --- | --- | --- |
| `verification/voice_map_test.py` | 纯 Python，构造 `VoiceMap` | 22/23/24/5/6/7/未知 ID 的解析结果；非法 JSON 报错 |
| `verification/voice_gateway_test.py` | 复用 `voice_poll` 的假服务器 | 连发 22/5/24 的 HTTP 状态；stop 后 `state=stopped`；导航 stop 后 `pose.source=="unknown"` |
| 固件回环 | 手持端 `--serial-port` + 网关 `--poll-car` 同时接一个假车 | 事件号去重：同一 `event_id` 发两次只执行一次 |
| 端到端时延 | 脚本记录"注入 ID 时刻"与 `state=running` 时刻 | P50/P95 写入报告 |
| 噪声识别率 | 电机运行时每词 10 次 | 成功率/误触发/停车时延，对应交接文档第 5 项 |

现有 `verification/voice_poll.py` 已验证轮询语义，可作为模板扩展。

---

## 9. 风险与注意事项

1. **不要破坏 v12 的"上电停车/无自动运动"原则**：所有语音动作仍应由执行器显式发 `drive`，不要让车端自己定时跑（除非另立安全评审）。
2. **协议改动要双栈**：手持端、车端、网关三者版本可能不同步；先加字段后删旧字段，网关做兼容。
3. **停车永远最高优先级**：任何队列/宏/导航在执行中收到 24 都必须立即 `stop` 并清空后续步骤，且把导航位姿置为 `unknown`。
4. **识别率不是代码问题**：模块是离线小词表，电机噪声、距离、口音都会影响；验收要按交接文档记录观测值，不要用"应该能识别"代替实测。
5. **供电**：模块 5 V 峰值 370 mA，Hi3861 板 3.3 V 余量未知；播报时复位优先查电源，而不是改代码。
6. **安全**：语音不能替代物理急停；建议保留断电开关，并在演示前架空车轮验证方向。

---

## 附：本次核对用到的实测

```
$ python tools/voice_gateway.py --port 8767
22 -> 202 {"accepted": true, "state": "running"}
 5 -> 422 {"error": "command_id is not mapped"}
23 -> 202 {"accepted": true, "state": "running"}
24 -> 202 {"accepted": true, "state": "stopping"}
$ python verification/voice_poll.py
Ran 1 test in 1.956s  OK
```

这两条结果分别印证了 §5 的缺口 3（左右转未映射）和现有轮询测试可用。
