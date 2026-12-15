# 给视觉设计师的交接说明

这是一套 **11页、16:9、1920×1080基准** 的技术内容骨架。讲述预算535秒，含转场约9–10分钟。请在现有事实和语义结构上美化；占位图不代表最终视觉设计。

## 先打开这三处

1. 双击 [index.html](index.html)，无需安装依赖，也无需连接小车。
2. 阅读 [slides_content.md](slides_content.md)：每页结论、精简要点、精确技术细节、视觉意图与完整讲稿。
3. 阅读 [SOURCE_AUDIT.md](SOURCE_AUDIT.md) 与 [VALIDATION.md](VALIDATION.md)：已读文件、实现差异、测试结果和实车证据边界。

也可以在仓库根目录运行 `python -m http.server 8080 --bind 127.0.0.1 --directory presentation`，访问 `http://127.0.0.1:8080/`。这是静态演示服务，不是项目控制网关。

## 文件分工

| 文件 | 用途与编辑约定 |
|---|---|
| `slides.json` | 文案唯一编辑入口：标题、核心块、细节、Speaker Notes、图位、来源、秒数 |
| `slides_content.md` | 自动生成的汇报蓝图与逐页演讲稿 |
| `diagrams-spec.json` | 图表数据入口：中文节点、技术副标题、文件/行锚点、有向边、协议、数值类别、场景原始数据 |
| `diagrams-data.js` | 上述JSON的离线镜像；通过`window.PRESENTATION_DIAGRAMS`访问，避免file:// fetch限制 |
| `index.html` | 静态语义页面；每页section、四块以内正文、图位、隐藏讲稿；无需JS注入正文 |
| `engine.js` | 分步、翻页、缩放、备注、全屏、总览、hash与生命周期 |
| `base.css` | 仅布局、层级、边界与打印；无复杂动画、渐变和阴影 |
| `theme.css` | 已引用的视觉样式扩展入口，建议在此覆盖颜色/字体/图形样式 |
| `animations.js` | 已引用的动效扩展入口，建议在此挂载SVG/Canvas生命周期 |
| `build_presentation.py` | Python标准库生成器；从slides.json重建HTML、讲稿及离线图表镜像 |
| `build_evidence.py` | 审计阶段生成图表数据并复制原素材；**手改diagrams-spec.json后不要再运行它，否则会覆盖图表数据** |
| `source-audit.json` / `SOURCE_AUDIT.md` | 实际读取集合、SHA-256、工作树快照与事实边界 |
| `checks/` / `VALIDATION.md` | 浏览器验收脚本、原始测试日志、逐页截图、缩略图及打印PDF |
| `record_audit.py` | 根据已审阅清单和已有测试日志生成审计/验收记录；散列文件不等于重新语义审计 |

修改`slides.json`或`diagrams-spec.json`后，在仓库根目录运行：

```text
python presentation/build_presentation.py
```

若要改HTML结构，请同步改生成器，否则下次生成会覆盖`index.html`。`theme.css`与`animations.js`不会被生成器覆盖。

## 图位与数据对应

| 页 | `data-layout` | `data-visual-id` | `data-spec-ref` / JSON顶层键 | 建议画法 |
|---|---|---|---|---|
| 1 | hero | capability-map | capabilityMap | 操控、感知、规划、执行四节点 |
| 2 | bento-grid | evolution | evolution | 三条能力演进线，不添加虚构版本日期 |
| 3 | architecture-flow | system-arch | systemArch | 手持/车端/电脑泳道；直控与邮箱两路 |
| 4 | code-and-diagram | firmware-control | firmwareControl | 轮序针脚表、会话流、独立看门狗 |
| 5 | split-demo | cockpit-demo | interaction | 原始驾驶台GIF + 输入到轮值混控 |
| 6 | architecture-flow | voice-state | voiceState | 三线程泳道、基线去重、离线丢弃、停车分支 |
| 7 | pipeline-steps | voice-pipeline | voicePipeline | ID→邮箱→映射→执行；串口监控旁路 |
| 8 | pipeline-steps | reconstruction-pipeline | reconstructionPipeline | 几何/语义双路关联，GS为显示分支 |
| 9 | code-and-diagram | navigation-demo | navigationDemo | 真实蓝杯坐标俯视图、转换与时长；返程可用旁注 |
| 10 | metrics-board | verification-board | verification | 源码/软件测试/历史硬件证据三层矩阵 |
| 11 | closing | roadmap | roadmap | 当前实现、复测、已知缺口、拟议反馈链路 |

图表节点使用`id/title/subtitle/source`，边使用`source/target/direction/protocol`。节点ID在各图内唯一；不是所有顶层项都强制为图，例如演进用`lanes`，结尾用`items`。数值的`evidenceKind`必须保留语义。

第9页`navigationDemo.rawScene`完整复制源JSON；`topView.points`是可复算的厘米俯视投影，原点为start，x为初始车头、y为左侧。不要把SfM原坐标直接当厘米，也不要把俯视投影当GS查看器坐标。`otherObjects`只有2D照片观测与不可达原因，不可据此伪造3D耳机/插排/电脑位置。旧蓝杯push与当前自动contact、返程是不同机制。

## 媒体与离线性

- `assets/cockpit.gif`：原样复制仓库`docs/media/cockpit.gif`，1055×488、17帧。它是**驾驶台网页录屏**，不能标成车辆真实轨迹录像。
- `assets/navigation-marker-0-50mm.svg`：原始ArUco ID0标记，可作技术图形素材；黑边50mm。演示中的缩放图不能直接当作按实尺寸打印的标定码。
- `checks/contact-sheet.png`：全部页面的验收缩略图；`checks/slide-01.png`至`slide-11.png`为1920×1080截取。
- 所有演示依赖都在`presentation/`内，没有CDN、在线字体、车端请求或网关依赖。复制整个目录即可交付；讲稿中的`../`源码链接离开仓库后仅作为路径引用，不影响演示。

## 引擎约定

- `→`/`Space`：先揭示下一组`data-step`，全部揭示后进入下一页；`←`按相反顺序回退。
- `N`备注；`F`浏览器全屏；`G`缩略图总览；总览可点击选页，`Esc`关闭。编辑控件与组合快捷键不会被抢占。
- `#slide-3`直接定位第3页；地址跳转从未揭示状态开始。页码与进度条均按页计算，页码旁另显示步骤数。
- 公开API：`window.BearPiPresentation.goTo(3,{reveal:'all'})`、`next()`、`previous()`、`revealAll()`、`getState()`。
- 生命周期：`slideleave`、`slidechange`、`stepchange`、`presentationscale`、`presentationready`，由`window`派发；`detail`含`index`（**从1开始**）、`slideEl`、`step`、`total`。`slideleave`另含`nextIndex`，`slidechange`另含`previousIndex`。
- Canvas坐标以1920×1080内部舞台为准，CSS统一缩放；切出页应停止requestAnimationFrame及视频。重入页须可重复挂载/恢复，避免重复监听。
- 缩略图会克隆DOM；Canvas像素不会自动克隆。新增Canvas图请提供静态SVG/图片兜底，避免总览或打印空白。尊重`prefers-reduced-motion`。
- 打印自动显示所有步骤、隐藏备注/控制条；每页16×9英寸。修改布局后重新检查打印页数和内容边界。

## 内容不可误改之处

基础语音可绕过电脑，但仍要连接车端热点；左右学习ID默认未启用。`fast`尚未改变网关实际arm模式，宏内stop并未逐步执行。当前导航使用估计位姿与时间开环，未实现实时定位、动态避障；返程暂借前进速度估算倒车时长。数值10.3423°与36.8129cm是规划结果，34cm是历史文件输入，均不是本次新测结果。最新轮序尚待硬件复测，历史v12启动记录不能代替当前实车验收。

缺失的`docs/voice-final-plan.md`已经记录。若后续补入文档或源码变化，请重新核对相关页与图表数据；视觉加工不应扩大这些结论。
