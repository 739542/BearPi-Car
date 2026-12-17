# 源码审计与事实边界

快照时间：2026-12-05T19:04:40+08:00；HEAD：`47fdb398511301b6193381560dd488a098595919`。

实际审阅/核验 88 个文件。下列清单是已读集合，不是仅按目录列出的文件。完整 SHA-256、字节数与行数见 [source-audit.json](source-audit.json)。

审计期间工作树新增返程实现，已补读 `return_navigation.py`、导航/网关/Dashboard 差异及返程测试。HEAD 本身不足以复现该快照；本任务只写 `presentation/`。

## 缺失与边界

- 请求中的 `docs/voice-final-plan.md` 当前不存在；未用猜测补齐。
- `voice_remote/wifi_local.h` 只审阅非敏感配置，不转录 Wi-Fi 密码。
- 这是核心实现审计，不是对 SDK、第三方 SuperSplat 压缩产物或模型权重的逐行审计。
- 日志/清单、配置阈值、规划数据、软件夹具和实车测量严格区分。没有本次实车测量，不填识别率、定位精度、实车成功率或速度数字。

## 关键差异与采用依据

| 主题 | 汇报采用的事实 | 依据 |
|---|---|---|
| 左右轮 | 当前左M2、右M1；高电平方向为前进，仍需烧录复测 | motor_test.c；hardware.md；旧design.md描述过时 |
| 版本 | /control状态v12，voice字段/语音状态v13 | wireless.c |
| 网关模式 | 默认live等待连接；--preview才为纯软件模式 | voice_gateway.py；旧README的默认预演说法不采用 |
| 手持转向 | 轮值18/300ms；前后20/500ms；左右学习ID默认0未启用 | config.h / voice_control.c / 非敏感本地配置 |
| 急速/宏 | self.fast未传入arm-fast；宏内stop被跳过、结束统一停车 | voice_gateway.py / run_car_route.py |
| 目标ID | figurine映射与场景toy_figurine需核对 | voice_map.json / align_navigation_gs.py |
| 蓝杯数值 | 34cm是文件记录的标尺输入；10.3423°/36.8129cm是规划输出 | scene_push_blue_cup.json |
| 场景失效与返程 | 接触后新物体路线失效；最新工作树保留估计位姿，可检查沿历史路线倒车返程 | scene_navigation.py / return_navigation.py |
| 实机媒体 | cockpit.gif是驾驶台网页录屏，非车辆运动录像 | README.md / GIF尺寸与17帧核验 |
| 硬件证据 | v11/v12清单hardware_test=NOT_RUN；历史boot只证明启动与AP就绪 | verification/manifest与boot；当前motor哈希不同 |
| GS与外壳 | 用于空间显示，不绕过导航几何与通路检查 | train_gaussians.py / cup_visual_hull.py / gs_mask_outline.py |

## 实际读取清单

### 项目文档

- [README.md](../README.md)
- [docs/design.md](../docs/design.md)
- [docs/hardware.md](../docs/hardware.md)
- [docs/voice-handoff.md](../docs/voice-handoff.md)
- [voice_remote/README.md](../voice_remote/README.md)
- [docs/media/navigation-marker-readme.md](../docs/media/navigation-marker-readme.md)

### 车端与构建

- [firmware/wireless.c](../firmware/wireless.c)
- [firmware/motor_test.c](../firmware/motor_test.c)
- [firmware/BUILD.gn](../firmware/BUILD.gn)
- [firmware/build_car.py](../firmware/build_car.py)
- [tools/embed_web.py](../tools/embed_web.py)

### 手持语音与网关

- [voice_remote/main.c](../voice_remote/main.c)
- [voice_remote/command.c](../voice_remote/command.c)
- [voice_remote/remote.c](../voice_remote/remote.c)
- [voice_remote/voice_control.c](../voice_remote/voice_control.c)
- [voice_remote/voice_http.c](../voice_remote/voice_http.c)
- [voice_remote/config.h](../voice_remote/config.h)
- [voice_remote/command.h](../voice_remote/command.h)
- [voice_remote/remote.h](../voice_remote/remote.h)
- [voice_remote/voice_control.h](../voice_remote/voice_control.h)
- [voice_remote/wifi_local.example.h](../voice_remote/wifi_local.example.h)
- [voice_remote/BUILD.gn](../voice_remote/BUILD.gn)
- [tools/voice_gateway.py](../tools/voice_gateway.py)
- [tools/voice_map.py](../tools/voice_map.py)
- [tools/voice_map.json](../tools/voice_map.json)
- [tools/voice_monitor.py](../tools/voice_monitor.py)

### 多端交互

- [web/app.js](../web/app.js)
- [web/board_transport.js](../web/board_transport.js)
- [desktop/control_panel.py](../desktop/control_panel.py)
- [desktop/panel_features.py](../desktop/panel_features.py)
- [desktop/joystick.py](../desktop/joystick.py)
- [desktop/routes.py](../desktop/routes.py)
- [desktop/test_controls.py](../desktop/test_controls.py)
- [tools/usb_car_control.py](../tools/usb_car_control.py)

### 重建与导航

- [tools/reconstruct_scene.py](../tools/reconstruct_scene.py)
- [tools/train_gaussians.py](../tools/train_gaussians.py)
- [tools/segment_tabletop.py](../tools/segment_tabletop.py)
- [tools/cup_visual_hull.py](../tools/cup_visual_hull.py)
- [tools/align_navigation_gs.py](../tools/align_navigation_gs.py)
- [tools/plan_car_route.py](../tools/plan_car_route.py)
- [tools/run_car_route.py](../tools/run_car_route.py)
- [tools/scene_navigation.py](../tools/scene_navigation.py)
- [tools/auto_navigation_geometry.py](../tools/auto_navigation_geometry.py)
- [tools/auto_scene_targets.py](../tools/auto_scene_targets.py)
- [tools/vehicle_footprint.py](../tools/vehicle_footprint.py)
- [tools/contact_navigation.py](../tools/contact_navigation.py)
- [tools/gs_mask_outline.py](../tools/gs_mask_outline.py)
- [tools/dashboard_scene.py](../tools/dashboard_scene.py)
- [tools/reconstruction_jobs.py](../tools/reconstruction_jobs.py)
- [tools/navigation_launcher.py](../tools/navigation_launcher.py)
- [tools/runtime_setup.py](../tools/runtime_setup.py)
- [tools/target_catalogue.py](../tools/target_catalogue.py)
- [tools/return_navigation.py](../tools/return_navigation.py)
- [dashboard/dashboard.js](../dashboard/dashboard.js)
- [dashboard/index.html](../dashboard/index.html)
- [dashboard/demo/scene.json](../dashboard/demo/scene.json)
- [dashboard/demo/scene_push_blue_cup.json](../dashboard/demo/scene_push_blue_cup.json)
- [dashboard/demo/desktop_objects.json](../dashboard/demo/desktop_objects.json)

### 验证与历史硬件记录

- [verification/auto_activation.py](../verification/auto_activation.py)
- [verification/auto_geometry.py](../verification/auto_geometry.py)
- [verification/auto_targets.py](../verification/auto_targets.py)
- [verification/gs_mask_outline.py](../verification/gs_mask_outline.py)
- [verification/navigation_launcher.py](../verification/navigation_launcher.py)
- [verification/reconstruction_pipeline.py](../verification/reconstruction_pipeline.py)
- [verification/reconstruction_recovery.py](../verification/reconstruction_recovery.py)
- [verification/test_car_connection.py](../verification/test_car_connection.py)
- [verification/test_contact_navigation.py](../verification/test_contact_navigation.py)
- [verification/test_live_startup.py](../verification/test_live_startup.py)
- [verification/test_offline_setup.py](../verification/test_offline_setup.py)
- [verification/test_target_catalogue.py](../verification/test_target_catalogue.py)
- [verification/test_vehicle_footprint.py](../verification/test_vehicle_footprint.py)
- [verification/voice_gateway_test.py](../verification/voice_gateway_test.py)
- [verification/voice_poll.py](../verification/voice_poll.py)
- [verification/voice_turns.py](../verification/voice_turns.py)
- [verification/mobile.cjs](../verification/mobile.cjs)
- [verification/car_marker.cjs](../verification/car_marker.cjs)
- [verification/departure_availability.cjs](../verification/departure_availability.cjs)
- [verification/target_candidates.cjs](../verification/target_candidates.cjs)
- [verification/v11-manifest.json](../verification/v11-manifest.json)
- [verification/v12-manifest.json](../verification/v12-manifest.json)
- [verification/boot-v11.txt](../verification/boot-v11.txt)
- [verification/boot-v12.txt](../verification/boot-v12.txt)
- [verification/test_return_home.py](../verification/test_return_home.py)
- [verification/return_home.cjs](../verification/return_home.cjs)
- [verification/return_home_pipeline.py](../verification/return_home_pipeline.py)

### 媒体核验

- [docs/media/cockpit.gif](../docs/media/cockpit.gif)
- [docs/media/navigation-marker-0-50mm.svg](../docs/media/navigation-marker-0-50mm.svg)

### 本地配置（脱敏审阅）

- `voice_remote/wifi_local.h`：只确认热点名、后端地址、基础/学习ID相关配置。
