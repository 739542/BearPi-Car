# 质量验收记录

验收快照：2026-12-05T19:04:40+08:00。本任务没有向小车发出控制指令。

## 演示文稿

- 11页；计划讲述535秒（8分55秒），含转场约9–10分钟。标题均≤18字符，正文（要点+图位文案，含英文/数字/空格）均≤120字符，每页≤4个核心块。
- Chrome无头实测：file://直接打开及localhost静态服务均成功；GIF、样式、脚本与离线图表数据加载正常。
- 已验证：←/→/Space逐步与跨页、N备注、F进出全屏、G真实缩略图选择、URL hash、slidechange/slideleave/stepchange。
- 1920×1136（含56px工具栏）、1366×768、1024×768、390×844、844×390，共55个逐页布局检查；舞台16:9，内容无溢出。
- 打印预览11页，单页16×9英寸，无额外空白页。审阅全部页面缩略图，结构清晰，保持极简占位。
- 蓝杯JSON与源文件逐字段一致；GIF与原素材逐字节一致。

| 页码 | 标题字符 | 正文字符 | 核心块 |
|---|---:|---:|---:|
| 1 | 10 | 62 | 4 |
| 2 | 9 | 70 | 4 |
| 3 | 11 | 55 | 3 |
| 4 | 9 | 88 | 4 |
| 5 | 8 | 50 | 3 |
| 6 | 9 | 76 | 4 |
| 7 | 9 | 68 | 4 |
| 8 | 11 | 77 | 4 |
| 9 | 11 | 72 | 4 |
| 10 | 8 | 57 | 4 |
| 11 | 9 | 57 | 4 |

正文统计不含页脚源码索引、页码、标题及隐藏讲稿。小屏按比例缩放预览，不承诺手机竖屏具有桌面相同字号。

## 仓库软件回归

本次 17 个Python模块，共 **146 个测试用例通过**；另有 **4个Node断言脚本通过**。按模块独立运行以避免同名模块导入冲突。

| 日志 | 用例数 | 结果 |
|---|---:|---|
| [auto_activation-final.log](checks/auto_activation-final.log) | 11 | 通过 |
| [auto_geometry-final.log](checks/auto_geometry-final.log) | 23 | 通过 |
| [auto_targets-final.log](checks/auto_targets-final.log) | 30 | 通过 |
| [car_marker-final.log](checks/car_marker-final.log) | 断言脚本 | 通过 |
| [departure_availability-final.log](checks/departure_availability-final.log) | 断言脚本 | 通过 |
| [gs_mask_outline-final.log](checks/gs_mask_outline-final.log) | 3 | 通过 |
| [navigation_launcher-final.log](checks/navigation_launcher-final.log) | 6 | 通过 |
| [reconstruction_recovery-final.log](checks/reconstruction_recovery-final.log) | 5 | 通过 |
| [return_home-final.log](checks/return_home-final.log) | 断言脚本 | 通过 |
| [target_candidates-final.log](checks/target_candidates-final.log) | 断言脚本 | 通过 |
| [test_car_connection-final.log](checks/test_car_connection-final.log) | 2 | 通过 |
| [test_contact_navigation-final.log](checks/test_contact_navigation-final.log) | 5 | 通过 |
| [test_live_startup-final.log](checks/test_live_startup-final.log) | 4 | 通过 |
| [test_offline_setup-final.log](checks/test_offline_setup-final.log) | 5 | 通过 |
| [test_return_home-final.log](checks/test_return_home-final.log) | 13 | 通过 |
| [test_target_catalogue-final.log](checks/test_target_catalogue-final.log) | 5 | 通过 |
| [test_vehicle_footprint-final.log](checks/test_vehicle_footprint-final.log) | 5 | 通过 |
| [voice_gateway_test-final.log](checks/voice_gateway_test-final.log) | 12 | 通过 |
| [voice_poll-final.log](checks/voice_poll-final.log) | 1 | 通过 |
| [voice_turns-final.log](checks/voice_turns-final.log) | 8 | 通过 |
| [desktop-controls.log](checks/desktop-controls.log) | 8 | 通过 |

初次受限环境执行的offline_setup/voice_poll/voice_turns发生WinError 10013（本机套接字访问被拦），允许localhost后以`python -m unittest verification.<module> -v`重跑通过。原始失败日志保留，最终结果采用`*-final.log`。初次全目录discover还遇到tools/verification同名gs_mask_outline导入冲突，后改为逐模块执行；没有修改原测试来规避失败。

## 未执行项

- `verification/mobile.cjs`：已审阅，当前Node环境未安装Playwright，本次未运行；本演示浏览器验收使用已安装Chrome与CDP，不等同于重跑手机驾驶台测试。
- `verification/reconstruction_pipeline.py`、`return_home_pipeline.py`：已审阅；需指定照片、模型/运行环境，本次未启动照片重建或GS训练。
- 未烧录固件、未复测电机方向、语音模块和实车端到端任务。没有将软件通过数作为硬件验收率。

## 可复查产物

- [布局与交互检查详情](checks/presentation-report.json) / [回归汇总](checks/regression-summary.json)
- [全页缩略图](checks/contact-sheet.png) / [打印预览PDF](checks/print-preview.pdf)
- [浏览器验收脚本](checks/check_presentation.py)（额外依赖已安装Chrome、websocket-client、PyMuPDF和Pillow；演示本身无依赖）

复验示例：`python presentation/checks/check_presentation.py`。修改正文或布局后应再次复验。
