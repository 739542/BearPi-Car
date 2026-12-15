# BearPi-Car 技术汇报蓝图与逐页讲稿

审计日期：2026-12-05。11页，建议讲述535秒（8分55秒），加页面切换约9–10分钟。正文只保留结论，精确参数放入本文件与备注。

内容源：`slides.json`。修改后运行 `python presentation/build_presentation.py`；生成 `index.html`、本文件与 `diagrams-data.js`。生成器不覆盖已存在的 `slides.json` 和 `diagrams-spec.json`。

叙事：项目定位 → 演进 → 分层 → 车端 → 人机交互 → 手持语音 → 网关 → 重建 → 导航 → 验证 → 下一步。

事实规则：源码为当前实现依据；文档中的历史状态、配置值、规划数值、模拟测试和实车证据分开标注。缺失的 `docs/voice-final-plan.md` 不补写为既有成果。`cockpit.gif` 是驾驶台录屏。没有证据支持最高车速、识别率或定位精度。

## 01｜让小车听懂并走向目标

- 布局：`hero`；图位：`capability-map` → `capabilityMap`；建议 35 秒。
- 页面精简要点：BearPi-Car；Hi3861 · 差速驱动；离线语音 · 多端操控；三维重建 · 标定导航。
- 图位兜底：操控 → 感知 → 规划 → 执行。

### 真实技术细节

- 车端：BearPi-HM Nano / Hi3861；OpenHarmony SDK、CMSIS-RTOS2 接口。
- 语音识别在 SEN0539 / DF2301Q 模块完成，手持板读取命令 ID。
- 照片重建、分割、导航及 Dashboard 在电脑运行；无必需云端服务。

### 视觉与动效意图

以小车为中心放置四类能力；分步点亮操控、语音、三维、导航。不要画云端 ASR 或实时雷达。

### Speaker Notes

各位老师好，今天汇报 BearPi-Car。项目从两只电机的点动调试出发，逐步形成手机驾驶、电脑路线编排、离线语音遥控和照片场景导航。底层是 Hi3861 差速小车，语音由独立模块识别，三维处理放在电脑上完成。今天我重点说明不同入口如何连接到同一套轮控能力，以及场景中的目标如何变成可执行动作。这里的导航基于拍摄场景和运动标定，车辆目前没有实时定位反馈。

### 源码证据

- [`README.md`](../README.md)
- [`firmware/motor_test.c`](../firmware/motor_test.c)
- [`voice_remote/main.c`](../voice_remote/main.c)
- [`tools/voice_gateway.py`](../tools/voice_gateway.py)

## 02｜能力沿三条主线演进

- 布局：`bento-grid`；图位：`evolution` → `evolution`；建议 40 秒。
- 页面精简要点：点动 → USB → 热点驾驶；离线口令 → 本地直控；照片 → 目标 → 路线；难点：控制权、尺度、停车。
- 图位兜底：输入连续化 · 算力分层 · 证据可追溯。

### 真实技术细节

- docs/design.md 保留了阶段 1–5 的历史叙述，语音“待开发”不代表当前源码状态。
- 当前手持 VOICE_LOCAL_CONTROL 默认 1；左右转须配置学习 ID，config.h 默认均为 0。
- 原路返回、环绕和路线预览依靠输入/时序；不具备轨迹闭环。

### 视觉与动效意图

三条横向时间线：操控、语音、场景。源码已实现用实线，待验证用空心标记；不要虚构版本日期。

### Speaker Notes

演进主要沿三条线展开。第一条把离散点动扩展为 USB 键盘和摇杆，再把网页直接放进车端，解决手机驾驶对电脑中转的依赖。第二条加入语音：基础动作可以由手持板直接控制小车，扩展任务交给电脑。第三条从照片恢复空间，再把物体定位和路径生成连接起来。真正贯穿这些阶段的难点，是多个入口争用控制权、失联后怎样停车，以及如何把重建坐标换算成厘米。旧设计文档保留了早期分期，因此本汇报以当前实现说明能力，以日志单独说明验证范围。

### 源码证据

- [`docs/design.md`](../docs/design.md)
- [`voice_remote/config.h`](../voice_remote/config.h)
- [`voice_remote/voice_control.c`](../voice_remote/voice_control.c)
- [`tools/auto_scene_targets.py`](../tools/auto_scene_targets.py)

## 03｜端侧控车，上位机做感知

- 布局：`architecture-flow`；图位：`system-arch` → `systemArch`；建议 50 秒。
- 页面精简要点：车端：热点、邮箱、轮控；手持：识别 ID 与基础动作；电脑：语义、规划、看板。
- 图位兜底：HTTP 会话 / USB → 左右轮。

### 真实技术细节

- 车端 AP：BearPi-Car，2.4 GHz 信道 6，192.168.4.1:80，DHCP。
- Web 与手持直控：POST /control；扩展语音：POST /voice/command → GET /tasks/next → 网关。
- 电脑网关默认 127.0.0.1:8766；桌面导航启动器使用 8876；语音监控默认 8770。
- USB：115200 波特率 AT+CAR / AT+DRIVE / AT+JOY；无线 session 没有统一仲裁 USB。

### 视觉与动效意图

按手持端、车端、电脑三泳道绘制；基础口令绕过电脑，扩展语音经邮箱。以有向流线区别事件、轮控和显示。

### Speaker Notes

系统可以看成三个协作节点。车端提供热点、网页和 HTTP 服务，同时管理无线轮控会话与电机任务。手持板加入这个热点，读取语音模块的命令 ID；基础动作直接走车端控制接口，导航等扩展命令进入语音邮箱。电脑按需轮询邮箱，并承担重建、语义识别、路径规划和 Dashboard。浏览器看板与网关同源，已准备好的模型可在本机离线查看。USB 串口是另一条调试和控制通道，但它没有纳入无线会话统一仲裁，所以不能把这张图讲成所有来源已经自动互斥。整个系统也不需要云端替车辆作运动决策。

### 源码证据

- [`firmware/wireless.c`](../firmware/wireless.c)
- [`tools/voice_gateway.py`](../tools/voice_gateway.py)
- [`tools/navigation_launcher.py`](../tools/navigation_launcher.py)
- [`tools/voice_monitor.py`](../tools/voice_monitor.py)
- [`tools/usb_car_control.py`](../tools/usb_car_control.py)

## 04｜轮控入口收敛到固件

- 布局：`code-and-diagram`；图位：`firmware-control` → `firmwareControl`；建议 55 秒。
- 页面精简要点：左 M2：DIR12 / PWM8；右 M1：DIR10 / PWM7；普通 60% · 急速 100%；600ms 会话 · 700ms 看门狗。
- 图位兜底：arm → drive → stop。

### 真实技术细节

- DRI0044 / TB6612FNG；MiniQ ROB0049 底盘约 122 mm，轮径 42 mm（硬件文档规格）。
- CarSetWheels(l,r,fast)：输入 −30…30；峰值≤15 保持，峰值>15 映射至 60/100；轮值 20 普通模式映射 30% PWM。
- StartWheels：M1=右轮 PWM0/IO7，M2=左轮 PWM1/IO8；PwmStart(port,duty*400,40000)，100% 置 GPIO 高，不把 40000 当 Hz。
- POST /control，X-Car-Control: 1；纯文本 arm / arm-fast / drive SESSION SEQ L R / stop / status。拒绝无效请求返回 409。
- 无线会话 600 ms 在下一次 control 请求检查；电机任务约 10 ms 检查、700 ms 未刷新主动停；换向需停约 100 ms。
- tools/embed_web.py 替换 api 后嵌入 web_assets.h；BUILD.gn 编译两个 C 文件；build_car.py 用 fcntl 锁、finally 恢复 SDK BUILD.gn，成功后才导出哈希。

### 视觉与动效意图

左侧针脚表，右侧会话状态和 PWM 映射小图；用两条独立计时线区分请求触发的会话过期与电机看门狗。

### Speaker Notes

车端用一个统一函数接收逻辑左右轮指令，再集中映射到物理电机。当前源码的左轮是 M2，右轮是 M1，方向高电平为前进。普通模式满输入对应百分之六十占空比，急速为百分之百，这些是电气输出，不是车速。HTTP 控制先申请会话，再携带递增序号发送左右轮值，最后释放会话。两种超时需要分清：六百毫秒会话过期在后续请求到达时检查，而七百毫秒电机看门狗由任务主动检查。构建时先嵌入网页，脚本再临时选择 SDK 组件，并保证恢复原配置。最新轮序与极性组合已经写进源码，硬件文档仍要求烧录后复测，不能用旧启动日志替它背书。

### 源码证据

- [`firmware/motor_test.c`](../firmware/motor_test.c)
- [`firmware/wireless.c`](../firmware/wireless.c)
- [`firmware/BUILD.gn`](../firmware/BUILD.gn)
- [`firmware/build_car.py`](../firmware/build_car.py)
- [`tools/embed_web.py`](../tools/embed_web.py)
- [`docs/hardware.md`](../docs/hardware.md)

## 05｜多端共享逻辑轮控

- 布局：`split-demo`；图位：`cockpit-demo` → `interaction`；建议 45 秒。
- 页面精简要点：Web：双指油门与转向；Desktop：摇杆与路线；松手、失焦触发停车。
- 图位兜底：驾驶台网页录屏 · 非车辆轨迹录像。

### 真实技术细节

- web/app.js 的原 api 面向早期网桥；板端构建用 board_transport.js 替换成纯文本 /control。
- Web tick=100 ms；记录 [相对毫秒,x,y] 至 localStorage；两种模式及录制重演。
- desktop/joystick.py：半径死区 .10，倒车在水平轴下 10° 区间平滑交换轮值；AT+JOY 每轮两位，30 为中点。
- desktop/routes.py：1–40 步，每步1–20次，合计≤80次；每次点动约500 ms，40秒只计动作时长，不含等待回执/间隔。
- cockpit.gif：1055×488，17帧；README 将其描述为手机驾驶台网页录屏，不能当作车辆运动实测视频。

### 视觉与动效意图

使用原 GIF 保真展示，不重绘 UI；旁边预留摇杆混控到左右轮的两条线。未来可加入真实车辆录像，但须独立标明来源。

### Speaker Notes

手机侧的交互是两只手分别控制油门和转向，松开油门即请求停车；失焦、切页和页面隐藏也会结束驾驶。需要注意，源码里的网页原始通信层还保留早期网桥格式，烧进车端前会被替换成板端纯文本协议，因此不能直接拿原 app.js 的 JSON 请求描述实车接口。电脑端提供键盘、圆形摇杆和 JSON 路线编排，路线执行等待匹配的动作和停车回执。右侧素材是仓库真实的驾驶台录屏，它展示界面交互，不证明车辆按图中路线行走。无论手机还是电脑，显示的轨迹都是输入或计划的示意。

### 源码证据

- [`web/app.js`](../web/app.js)
- [`web/board_transport.js`](../web/board_transport.js)
- [`desktop/control_panel.py`](../desktop/control_panel.py)
- [`desktop/panel_features.py`](../desktop/panel_features.py)
- [`desktop/joystick.py`](../desktop/joystick.py)
- [`desktop/routes.py`](../desktop/routes.py)
- [`docs/media/cockpit.gif`](../docs/media/cockpit.gif)

## 06｜基础语音可脱离电脑

- 布局：`architecture-flow`；图位：`voice-state` → `voiceState`；建议 55 秒。
- 页面精简要点：I²C1：0x64 / 100kHz；读取 → 去重 → 分流；前后 500ms · 转向 300ms；停车取消本地并上报。
- 图位兜底：首次读数仅建基线；左右转须配置 ID。

### 真实技术细节

- main.c：IO00/01=I²C1；SDK 地址传入0x64<<1；读寄存器0x02，写0x03播放应答；F1=IO11，20 ms采样、两次一致判定。
- VoiceReader / VoiceRemote / VoiceLocal 三线程；command.c 在首次成功读数建立基线，变化事件去重，失败读保留前值。
- 本地前后轮值默认20；voice_control.c 的 TURN_LEVEL=18 覆盖转向轮值。VOICE_LEFT_ID/RIGHT_ID 默认0，当前本地配置未覆盖，故左右转未启用。
- command.c 上报队列8条、500ms有效，离线清空；remote.c 扫描匹配BSSID，freq=0异步连接，DHCP后置online。
- voice_http.c：连接/发送/接收共享180ms期限，一次尝试；本地 arm→drive，每轮循环后等待100ms→stop；24走上报且取消本地动作。

### 视觉与动效意图

把三个线程画成泳道：读ID、Wi-Fi上报、本地动作。标注基线、重复、离线丢弃和24取消分支，不画音频流上传。

### Speaker Notes

手持固件已经拆成清晰的模块。main 负责 I²C 读取和按钮唤醒，command 管事件去重与队列，remote 管 Wi-Fi，voice_http 管 HTTP，voice_control 执行基础动作。识别结果约每一百毫秒读取一次，首次读数只建立基线，避免上电重放旧口令。默认前后动作持续五百毫秒；学习 ID 配好后，左右转持续三百毫秒，源码专门使用轮值十八，和前后的二十不同。基础动作不再转交电脑，停车则同时取消本地动作并进入邮箱。离线事件和过期上报会丢弃。这里的本地执行仍然依赖与车端热点连通，并不表示语音模块直接驱动电机。

### 源码证据

- [`voice_remote/main.c`](../voice_remote/main.c)
- [`voice_remote/command.c`](../voice_remote/command.c)
- [`voice_remote/remote.c`](../voice_remote/remote.c)
- [`voice_remote/voice_control.c`](../voice_remote/voice_control.c)
- [`voice_remote/voice_http.c`](../voice_remote/voice_http.c)
- [`voice_remote/config.h`](../voice_remote/config.h)

## 07｜扩展口令映射为任务

- 布局：`pipeline-steps`；图位：`voice-pipeline` → `voicePipeline`；建议 50 秒。
- 页面精简要点：ID → 邮箱 → 意图 → 动作；车端邮箱：4条 / 2秒；映射表承载导航与宏；监控区分识别、上报、本地。
- 图位兜底：24 优先停车；未知映射返回 422。

### 真实技术细节

- 车端 POST /voice/command 接收 {command_id,event_id}；GET /tasks/next 带 X-Car-Control: 1，有任务200、空204。
- 网关 read_car_tasks 每次处理后等待0.1s；voice_map.py 验证9类意图，宏1–12步，不允许嵌套宏。
- voice_map.json：22前进、23后退、24停车；5/6映射±30°，7蓝杯、8 figurine、9 home、10 macro、11 fast、12 level。学习 ID 是配置，不能视作模块固定词表。
- fast 意图只设置 self.fast，当前 execute 仍申请 arm，未接入 arm-fast；macro 的 stop 子步骤被跳过，结束由 execute 的 finally 停车。不能宣称这些扩展语义完整落地。
- voice_monitor.py：串口115200；HTTP 8770 的 GET /api/state；report_ms为电脑收到ID日志至上报日志的间隔，不是语音识别延迟；/api/inject只注入监控事件。
- 网关默认live等待连接；--preview纯软件；--watch-car只GET状态；--poll-car才消费邮箱。

### 视觉与动效意图

序列图标注车端与电脑端各自的同名 /voice/command；旁边用事件时间线示意识别、本地执行、上报。不要造延迟数字。

### Speaker Notes

扩展语音走的是事件链路。手持板把命令 ID 和事件号送进车端邮箱，电脑主动取任务，再通过 JSON 映射表解析为意图。邮箱只保留四条、约两秒有效，停车到达时会清理排队任务并请求停车。映射表支持目标、回起点、调速和宏，但学习 ID 仍要和实物模块核对。审计还发现，急速意图目前只改了网关状态，执行器仍申请普通会话；宏内停车也没有单独执行，因此汇报不把这些当成完整成果。监控页把识别、本地执行和上报结果分开，帮助定位问题；其中日志时间差不是端到端识别延迟。

### 源码证据

- [`firmware/wireless.c`](../firmware/wireless.c)
- [`tools/voice_gateway.py`](../tools/voice_gateway.py)
- [`tools/voice_map.py`](../tools/voice_map.py)
- [`tools/voice_map.json`](../tools/voice_map.json)
- [`tools/voice_monitor.py`](../tools/voice_monitor.py)
- [`tools/run_car_route.py`](../tools/run_car_route.py)

## 08｜几何与语义共同定位目标

- 布局：`pipeline-steps`；图位：`reconstruction-pipeline` → `reconstructionPipeline`；建议 60 秒。
- 页面精简要点：SIFT → 匹配 → 稀疏重建；Brush → Gaussian PLY；DINO + SAM 2.1 → 掩码；多视角关联 → 三维目标。
- 图位兜底：视觉外壳用于轮廓展示。

### 真实技术细节

- reconstruct_scene.py：SIFT、穷举匹配、增量建图；优先可用CUDA，否则CPU；一次受限初始化重试用8°，不等于重建精度。
- train_gaussians.py：Brush max-resolution=1200、max-splats=180000、refine-every=50；网关默认2500步，独立重建CLI默认3000步；均为配置上限/默认值。
- segment_tabletop.py：grounding-dino-tiny + sam2.1-hiera-tiny；自动流程仅本地缓存权重；独立单图CLI允许下载。
- auto_scene_targets.py：同类跨视角共享至少3条轨迹、相互最佳匹配；实例至少2视角，至少6个可靠三维点；拒绝同视角重叠歧义。
- cup_visual_hull.py：至少3个共享注册视角，掩码膨胀4像素；体素投影求交→最大连通分量→边界凸包。gs_mask_outline.py另以掩码筛选稠密GS中心生成显示轮廓。

### 视觉与动效意图

照片进入几何与语义两路，中间通过相机位姿/轨迹关联；GS作为展示分支。视觉外壳用三束轮廓投影交集表示，明确其显示用途。

### Speaker Notes

三维部分首先通过 SIFT 特征和穷举匹配恢复相机位姿与稀疏点；如果配置了 Brush，再利用这些相机和已注册照片训练 Gaussian Splatting，提供实景浏览。语义链路则由 Grounding DINO 给出检测框，SAM 二点一生成掩码。单张图里出现一个杯子还不够，程序用跨视角共享的三维轨迹关联实例，只有多视角一致的点才产生可信目标。对于杯子的完整外形，历史工具把多个掩码投影到体素空间求交；新显示链路也可以筛选落在多个掩码里的高斯中心。两者都是改善轮廓展示，不能因此放宽导航的几何和通路检查。训练步数与高斯数量上限是配置，不是本次运行实测性能。

### 源码证据

- [`tools/reconstruct_scene.py`](../tools/reconstruct_scene.py)
- [`tools/train_gaussians.py`](../tools/train_gaussians.py)
- [`tools/segment_tabletop.py`](../tools/segment_tabletop.py)
- [`tools/auto_scene_targets.py`](../tools/auto_scene_targets.py)
- [`tools/cup_visual_hull.py`](../tools/cup_visual_hull.py)
- [`tools/gs_mask_outline.py`](../tools/gs_mask_outline.py)

## 09｜坐标变路线，标定变时长

- 布局：`code-and-diagram`；图位：`navigation-demo` → `navigationDemo`；建议 65 秒。
- 页面精简要点：蓝杯：左转 10.3423°；规划前进 36.8129cm；历史方案：接触后推进3cm；新场景：轮廓检查与 A*。
- 图位兜底：规划值 · 非实时定位；实车需速度标定。

### 真实技术细节

- scene_push_blue_cup.json：measured_gap_cm=34，stand_off_cm=−3，push_cm=3，cm_per_scene_unit=5.164140031145244。完整原始geometry保留于diagrams-spec.json。
- plan_car_route.py：前后点多视图三角化（SVD初值、soft_l1重投影优化），投影到桌面，atan2求转角，杯子方向5%分位估计近表面，实测间隙恢复尺度。
- align_navigation_gs.py：至少3个共用注册照片、照片SHA-256一致；非共线相机中心SVD相似变换；查看器再作[-x,-y,z]。
- 自动场景用ArUco DICT_4X4_50/ID0、黑边5cm；桌面SVD拟合，至少两视角支持栅格；圆车膨胀栅格A*，矩形车优先检查直达再8朝向局部A*与扫掠。
- run_car_route.py：t直行=d/v，t转向=|θ|/ω；刷新0.1s，动作间零轮值0.15s，finally stop；scene_id/revision/motion_epoch阻止旧计划发车。
- 当前自动contact与旧push不同：近杯间隙默认2cm，终点进入估计杯界1cm；接触执行后使场景失效。
- Dashboard以SuperSplat同源查看GS、搜索/点击目标；连续导航使用预计位姿，无实时定位和动态绕障。
- 审计期间工作树新增return_navigation.py：矩形车沿已执行路径倒车、撤销原转角，逐段扫掠检查；仅初始离开接触点可豁免该目标独占栅格。倒车暂用前进标定速度。接触后的物体任务仍失效，但可检查返程。

### 视觉与动效意图

使用JSON中原始世界坐标计算俯视投影；只画start/front/target/stop和路线箭头，不编造桌面边界。另列坐标变换、时长换算、新场景规划三层注释。

### Speaker Notes

这页用仓库里的真实蓝杯案例。文件记录的输入间隙是三十四厘米，计算得到左转十点三四度、前进三十六点八一厘米，终点设置为接触后再推进三厘米。这是历史规划文件中的数值，不是实车到达精度。旧流程用多视角前后点恢复朝向，再通过相似变换把路线对齐到 GS；新自动流程使用五厘米 ArUco 标记恢复尺度和车头，结合桌面和障碍栅格检查车身通路。圆形车使用膨胀栅格 A 星，矩形车还检查转弯扫过的空间。最后根据同档位测得的厘米每秒、角度每秒换成动作时长。执行结束只更新预计位姿；接触后需更新场景才能做新物体任务；最新实现允许沿已执行路径检查倒车返程，但倒车暂用前进标定速度估算。它是一条可检查的开环任务链，还不是实时自主驾驶。

### 源码证据

- [`dashboard/demo/scene_push_blue_cup.json`](../dashboard/demo/scene_push_blue_cup.json)
- [`dashboard/demo/scene.json`](../dashboard/demo/scene.json)
- [`tools/plan_car_route.py`](../tools/plan_car_route.py)
- [`tools/align_navigation_gs.py`](../tools/align_navigation_gs.py)
- [`tools/auto_navigation_geometry.py`](../tools/auto_navigation_geometry.py)
- [`tools/vehicle_footprint.py`](../tools/vehicle_footprint.py)
- [`tools/contact_navigation.py`](../tools/contact_navigation.py)
- [`tools/scene_navigation.py`](../tools/scene_navigation.py)
- [`tools/run_car_route.py`](../tools/run_car_route.py)
- [`dashboard/dashboard.js`](../dashboard/dashboard.js)
- [`tools/return_navigation.py`](../tools/return_navigation.py)
- [`verification/test_return_home.py`](../verification/test_return_home.py)

## 10｜验证证据按层分开

- 布局：`metrics-board`；图位：`verification-board` → `verification`；建议 45 秒。
- 页面精简要点：固件：哈希与启动摘录；交互：触控、回执、停车；几何：标定、障碍、旧场景；最新轮序仍待烧录复测。
- 图位兜底：启动成功 ≠ 全链路实车验收。

### 真实技术细节

- verification/v11-manifest.json 与 v12-manifest.json 的hardware_test均为NOT_RUN；随后boot-v12.txt证明v12启动停车、版本及AP就绪。
- 当前 motor_test.c 哈希与v12清单source_sha256不同；不能将旧清单覆盖当前轮序/极性修正或语音邮箱。
- mobile.cjs拦截HTTP验证双指、急速会话、松手、重演中止和3种视口；desktop/test_controls.py用模拟串口验证回执/失焦。
- auto_activation.py：旧scene/revision拒绝、规划不阻塞停车；auto_geometry.py/auto_targets.py：几何门槛与关联；test_contact_navigation.py：仅目标网格例外与接触失效。
- 本次运行结果、失败与未运行项以checks/和VALIDATION.md为准；测试夹具参数不得转写成实测车速/精度。

### 视觉与动效意图

三层证据矩阵而非百分比仪表：源码配置、软件回归、硬件记录。展示哈希缩写和真实测试类别，保留待验证标记。

### Speaker Notes

工程质量的核心是让证据和结论对应。构建清单记录二进制与源码哈希，启动摘录证明历史 v12 已上电停车并开启热点，但清单中的硬件测试标志仍是打包时的未运行。软件回归覆盖手机双指和松手、桌面回执，以及新场景标定、未知区域阻挡、矩形车转向扫掠和旧路线拒绝。一个很重要的修正是把耗时规划放到停车锁外，并用版本与运动代次防止旧结果发车。最新轮序和极性已修改源码，仍需对应硬件复测。因此我们不把历史启动、模拟测试和最新实车结果混为一谈。

### 源码证据

- [`verification/v12-manifest.json`](../verification/v12-manifest.json)
- [`verification/boot-v12.txt`](../verification/boot-v12.txt)
- [`verification/mobile.cjs`](../verification/mobile.cjs)
- [`verification/auto_activation.py`](../verification/auto_activation.py)
- [`verification/auto_geometry.py`](../verification/auto_geometry.py)
- [`verification/test_contact_navigation.py`](../verification/test_contact_navigation.py)
- [`docs/hardware.md`](../docs/hardware.md)

## 11｜下一步补齐运动反馈

- 布局：`closing`；图位：`roadmap` → `roadmap`；建议 35 秒。
- 页面精简要点：已实现：多端与语音入口；已实现：照片到路线候选；待验收：轮序与整链路；后续：闭环定位与运动标定。
- 图位兜底：先量化复测，再扩展自主能力。

### 真实技术细节

- 当前成果是源码实现与分层验证；不宣称语音识别率、最高车速、定位精度或实车导航成功率。
- 优先复测左右轮和前后方向、五种口令、断连停车、同档速度与路线终点误差。
- 修复待办：网关fast未进入arm-fast，macro内stop语义、手持本地动作的取消与排队并发需要专项测试；核对figurine/toy_figurine目标ID。
- 后续建议：编码器/视觉定位反馈、动态障碍观测、持续校准；属于规划，不是现有模块。

### 视觉与动效意图

两列收束：当前可交付能力与下一阶段可量化验收。将新增反馈链路画虚线，避免和现有实现混淆。

### Speaker Notes

总结来看，项目的价值是把嵌入式轮控、多端交互、离线语音和三维场景处理连接成一条能追溯的任务链。下一步先完成当前轮序与极性的实车复测，再在同档位记录速度、停止距离、口令触发情况和路线终点偏差。同时补齐扩展意图与取消并发的专项验证。之后再考虑编码器或视觉定位反馈，把预计位姿逐步替换为测得的位姿。这样新增能力都有明确的验收依据。我的汇报到这里，谢谢。

### 源码证据

- [`docs/design.md`](../docs/design.md)
- [`docs/hardware.md`](../docs/hardware.md)
- [`tools/voice_gateway.py`](../tools/voice_gateway.py)
- [`tools/run_car_route.py`](../tools/run_car_route.py)
- [`voice_remote/voice_control.c`](../voice_remote/voice_control.c)
