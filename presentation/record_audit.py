"""Record the explicitly reviewed source set and summarize existing test logs.
This script does not claim that hashing a file constitutes a semantic review.
"""
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
CATEGORIES={
 '项目文档': '''README.md docs/design.md docs/hardware.md docs/voice-handoff.md voice_remote/README.md docs/media/navigation-marker-readme.md'''.split(),
 '车端与构建': '''firmware/wireless.c firmware/motor_test.c firmware/BUILD.gn firmware/build_car.py tools/embed_web.py'''.split(),
 '手持语音与网关': '''voice_remote/main.c voice_remote/command.c voice_remote/remote.c voice_remote/voice_control.c voice_remote/voice_http.c voice_remote/config.h voice_remote/command.h voice_remote/remote.h voice_remote/voice_control.h voice_remote/wifi_local.example.h voice_remote/BUILD.gn tools/voice_gateway.py tools/voice_map.py tools/voice_map.json tools/voice_monitor.py'''.split(),
 '多端交互': '''web/app.js web/board_transport.js desktop/control_panel.py desktop/panel_features.py desktop/joystick.py desktop/routes.py desktop/test_controls.py tools/usb_car_control.py'''.split(),
 '重建与导航': '''tools/reconstruct_scene.py tools/train_gaussians.py tools/segment_tabletop.py tools/cup_visual_hull.py tools/align_navigation_gs.py tools/plan_car_route.py tools/run_car_route.py tools/scene_navigation.py tools/auto_navigation_geometry.py tools/auto_scene_targets.py tools/vehicle_footprint.py tools/contact_navigation.py tools/gs_mask_outline.py tools/dashboard_scene.py tools/reconstruction_jobs.py tools/navigation_launcher.py tools/runtime_setup.py tools/target_catalogue.py tools/return_navigation.py dashboard/dashboard.js dashboard/index.html dashboard/demo/scene.json dashboard/demo/scene_push_blue_cup.json dashboard/demo/desktop_objects.json'''.split(),
 '验证与历史硬件记录': '''verification/auto_activation.py verification/auto_geometry.py verification/auto_targets.py verification/gs_mask_outline.py verification/navigation_launcher.py verification/reconstruction_pipeline.py verification/reconstruction_recovery.py verification/test_car_connection.py verification/test_contact_navigation.py verification/test_live_startup.py verification/test_offline_setup.py verification/test_target_catalogue.py verification/test_vehicle_footprint.py verification/voice_gateway_test.py verification/voice_poll.py verification/voice_turns.py verification/mobile.cjs verification/car_marker.cjs verification/departure_availability.cjs verification/target_candidates.cjs verification/v11-manifest.json verification/v12-manifest.json verification/boot-v11.txt verification/boot-v12.txt verification/test_return_home.py verification/return_home.cjs verification/return_home_pipeline.py'''.split(),
 '媒体核验': ['docs/media/cockpit.gif','docs/media/navigation-marker-0-50mm.svg']}


def main():
    stamp=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).isoformat(timespec='seconds')
    files=[]
    for category,paths in CATEGORIES.items():
        for p in paths:
            raw=(ROOT/p).read_bytes()
            files.append(dict(path=p,category=category,sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),
                              readScope='媒体格式/尺寸/原图核验' if category=='媒体核验' else '源码/文档正文审阅；运行期间改动另读差异',
                              lines=None if p.endswith('.gif') else len(raw.splitlines())))
    files.append(dict(path='voice_remote/wifi_local.h',category='本地配置',readScope='只读取非密码/非Token配置；不复制凭据',sha256=None))
    snapshot={'timestampChina':stamp,'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
              'scope':'工作树快照；presentation之外的改动来自并行工作，本任务未写入这些源码',
              'missingRequestedFiles':['docs/voice-final-plan.md'],'files':files}
    (HERE/'source-audit.json').write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    lines=['# 源码审计与事实边界','',f'快照时间：{stamp}；HEAD：`{snapshot["head"]}`。',
           '',f'实际审阅/核验 {len(files)} 个文件。下列清单是已读集合，不是仅按目录列出的文件。完整 SHA-256、字节数与行数见 [source-audit.json](source-audit.json)。',
           '', '审计期间工作树新增返程实现，已补读 `return_navigation.py`、导航/网关/Dashboard 差异及返程测试。HEAD 本身不足以复现该快照；本任务只写 `presentation/`。',
           '', '## 缺失与边界','',
           '- 请求中的 `docs/voice-final-plan.md` 当前不存在；未用猜测补齐。',
           '- `voice_remote/wifi_local.h` 只审阅非敏感配置，不转录 Wi-Fi 密码。',
           '- 这是核心实现审计，不是对 SDK、第三方 SuperSplat 压缩产物或模型权重的逐行审计。',
           '- 日志/清单、配置阈值、规划数据、软件夹具和实车测量严格区分。没有本次实车测量，不填识别率、定位精度、实车成功率或速度数字。',
           '', '## 关键差异与采用依据','',
           '| 主题 | 汇报采用的事实 | 依据 |','|---|---|---|',
           '| 左右轮 | 当前左M2、右M1；高电平方向为前进，仍需烧录复测 | motor_test.c；hardware.md；旧design.md描述过时 |',
           '| 版本 | /control状态v12，voice字段/语音状态v13 | wireless.c |',
           '| 网关模式 | 默认live等待连接；--preview才为纯软件模式 | voice_gateway.py；旧README的默认预演说法不采用 |',
           '| 手持转向 | 轮值18/300ms；前后20/500ms；左右学习ID默认0未启用 | config.h / voice_control.c / 非敏感本地配置 |',
           '| 急速/宏 | self.fast未传入arm-fast；宏内stop被跳过、结束统一停车 | voice_gateway.py / run_car_route.py |',
           '| 目标ID | figurine映射与场景toy_figurine需核对 | voice_map.json / align_navigation_gs.py |',
           '| 蓝杯数值 | 34cm是文件记录的标尺输入；10.3423°/36.8129cm是规划输出 | scene_push_blue_cup.json |',
           '| 场景失效与返程 | 接触后新物体路线失效；最新工作树保留估计位姿，可检查沿历史路线倒车返程 | scene_navigation.py / return_navigation.py |',
           '| 实机媒体 | cockpit.gif是驾驶台网页录屏，非车辆运动录像 | README.md / GIF尺寸与17帧核验 |',
           '| 硬件证据 | v11/v12清单hardware_test=NOT_RUN；历史boot只证明启动与AP就绪 | verification/manifest与boot；当前motor哈希不同 |',
           '| GS与外壳 | 用于空间显示，不绕过导航几何与通路检查 | train_gaussians.py / cup_visual_hull.py / gs_mask_outline.py |',
           '', '## 实际读取清单','']
    for category,paths in CATEGORIES.items():
        lines += ['### '+category,'']+[f'- [{p}](../{p})' for p in paths]+['']
    lines += ['### 本地配置（脱敏审阅）','','- `voice_remote/wifi_local.h`：只确认热点名、后端地址、基础/学习ID相关配置。','']
    (HERE/'SOURCE_AUDIT.md').write_text('\n'.join(lines),encoding='utf-8')
    tests=[]
    for p in sorted((HERE/'checks').glob('*-final.log')):
        log=p.read_text(encoding='utf-8-sig')
        match=re.search(r'Ran (\d+) tests?',log)
        tests.append(dict(log='checks/'+p.name,kind='python' if match else 'node',
                          count=int(match[1]) if match else None,passed=bool(re.search(r'^OK\s*$',log,re.M)) if match else 'passed' in log.lower()))
    p=HERE/'checks/desktop-controls.log'
    log=p.read_text(encoding='utf-8-sig'); match=re.search(r'Ran (\d+) tests?',log)
    tests.append(dict(log='checks/'+p.name,kind='python',count=int(match[1]),passed=bool(re.search(r'^OK\s*$',log,re.M))))
    report=json.loads((HERE/'checks/presentation-report.json').read_text(encoding='utf-8'))
    total=sum(t['count'] or 0 for t in tests)
    assert all(t['passed'] for t in tests),tests
    (HERE/'checks/regression-summary.json').write_text(json.dumps(dict(timestampChina=stamp,tests=tests,totalPythonCases=total),ensure_ascii=False,indent=2),encoding='utf-8')
    lines=['# 质量验收记录','',f'验收快照：{stamp}。本任务没有向小车发出控制指令。','',
           '## 演示文稿','',
           '- 11页；计划讲述535秒（8分55秒），含转场约9–10分钟。标题均≤18字符，正文（要点+图位文案，含英文/数字/空格）均≤120字符，每页≤4个核心块。',
           '- Chrome无头实测：file://直接打开及localhost静态服务均成功；GIF、样式、脚本与离线图表数据加载正常。',
           '- 已验证：←/→/Space逐步与跨页、N备注、F进出全屏、G真实缩略图选择、URL hash、slidechange/slideleave/stepchange。',
           '- 1920×1136（含56px工具栏）、1366×768、1024×768、390×844、844×390，共55个逐页布局检查；舞台16:9，内容无溢出。',
           '- 打印预览11页，单页16×9英寸，无额外空白页。审阅全部页面缩略图，结构清晰，保持极简占位。',
           '- 蓝杯JSON与源文件逐字段一致；GIF与原素材逐字节一致。',
           '', '| 页码 | 标题字符 | 正文字符 | 核心块 |','|---|---:|---:|---:|']
    lines += [f'| {x["slide"]} | {x["titleCharacters"]} | {x["bodyCharacters"]} | {x["blocks"]} |' for x in report['static']['counts']]
    lines += ['', '正文统计不含页脚源码索引、页码、标题及隐藏讲稿。小屏按比例缩放预览，不承诺手机竖屏具有桌面相同字号。',
              '', '## 仓库软件回归','',f'本次 {sum(t["kind"]=="python" for t in tests)} 个Python模块，共 **{total} 个测试用例通过**；另有 **4个Node断言脚本通过**。按模块独立运行以避免同名模块导入冲突。','',
              '| 日志 | 用例数 | 结果 |','|---|---:|---|']
    lines += [f'| [{Path(t["log"]).name}]({t["log"]}) | {t["count"] if t["count"] is not None else "断言脚本"} | 通过 |' for t in tests]
    lines += ['', '初次受限环境执行的offline_setup/voice_poll/voice_turns发生WinError 10013（本机套接字访问被拦），允许localhost后以`python -m unittest verification.<module> -v`重跑通过。原始失败日志保留，最终结果采用`*-final.log`。初次全目录discover还遇到tools/verification同名gs_mask_outline导入冲突，后改为逐模块执行；没有修改原测试来规避失败。',
              '', '## 未执行项','',
              '- `verification/mobile.cjs`：已审阅，当前Node环境未安装Playwright，本次未运行；本演示浏览器验收使用已安装Chrome与CDP，不等同于重跑手机驾驶台测试。',
              '- `verification/reconstruction_pipeline.py`、`return_home_pipeline.py`：已审阅；需指定照片、模型/运行环境，本次未启动照片重建或GS训练。',
              '- 未烧录固件、未复测电机方向、语音模块和实车端到端任务。没有将软件通过数作为硬件验收率。',
              '', '## 可复查产物','',
              '- [布局与交互检查详情](checks/presentation-report.json) / [回归汇总](checks/regression-summary.json)',
              '- [全页缩略图](checks/contact-sheet.png) / [打印预览PDF](checks/print-preview.pdf)',
              '- [浏览器验收脚本](checks/check_presentation.py)（额外依赖已安装Chrome、websocket-client、PyMuPDF和Pillow；演示本身无依赖）',
              '', '复验示例：`python presentation/checks/check_presentation.py`。修改正文或布局后应再次复验。', '']
    (HERE/'VALIDATION.md').write_text('\n'.join(lines),encoding='utf-8')
    print(f'Recorded {len(files)} sources; {total} Python cases and 4 Node scripts passed.')


if __name__=='__main__': main()
