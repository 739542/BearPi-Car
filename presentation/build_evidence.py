"""Rebuild structured source evidence; no network or hardware access."""
import hashlib
import json
import math
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def read(path):
    return (ROOT / path).read_text(encoding='utf-8-sig')


def evidence(path, token=None):
    lines = read(path).splitlines()
    line = next((i for i, s in enumerate(lines, 1) if token and token in s), 1)
    return {'file': path, 'line': line, 'anchor': token}


def node(id, title, subtitle, path, token=None, **extra):
    return dict(id=id, title=title, subtitle=subtitle, source=evidence(path, token), **extra)


def edge(a, b, label, **extra):
    return dict(source=a, target=b, direction='forward', protocol=label, **extra)


def graph(title, nodes, edges, **extra):
    return dict(title=title, nodes=nodes, edges=edges, **extra)


def metric(id, title, value, unit, kind, path, token, **extra):
    return dict(id=id, title=title, value=value, unit=unit, evidenceKind=kind,
                source=evidence(path, token), **extra)


def main():
    fw = 'firmware/wireless.c'
    motor = 'firmware/motor_test.c'
    gateway = 'tools/voice_gateway.py'
    spec = {'schemaVersion': '1.0', 'auditDate': '2026-12-05', 'repositoryCommit':
            '47fdb39', 'workingTreeNote': '含审计期间新增的返程实现；逐文件快照以source-audit.json为准，不能只按HEAD复现。', 'conventions': {
        'indexes': '演示页码从1开始；节点ID仅在各图内唯一',
        'units': '各数值显式注明；原始SfM坐标不是厘米或GS查看器坐标',
        'sourcePolicy': '当前实现看源码；历史文档和硬件记录单独标注',
        'measurementPolicy': '未提供本次实车性能测量；配置/规划/模拟测试不得画成实测指标',
        'evidenceKinds': ['source_configuration', 'documented_specification', 'recorded_input',
                          'planning_result', 'historical_boot', 'software_test', 'proposed'],
        'missingSource': 'docs/voice-final-plan.md',
        'unknownPerformance': {'asrAccuracy': None, 'positionAccuracyCm': None,
                               'navigationSuccessRate': None, 'actualTopSpeedCmS': None}}}
    spec['capabilityMap'] = graph('从输入到可执行任务', [
        node('input','多端输入','Web / Desktop / 离线语音','web/app.js'),
        node('perception','照片感知','SfM / DINO / SAM 2.1','tools/reconstruct_scene.py'),
        node('plan','几何规划','尺度 / 通路 / A*','tools/auto_navigation_geometry.py'),
        node('act','执行轮控','HTTP / USB / PWM',motor)],
        [edge('input','act','基础驾驶'),edge('input','plan','扩展任务'),edge('perception','plan','目标与几何'),edge('plan','act','标定时长')])
    spec['evolution'] = {'title':'能力演进（不推测发布日期）','lanes':[
        {'id':'control','title':'操控','stages':['电机点动','USB键盘/摇杆','车端热点Web'], 'source':evidence('docs/design.md')},
        {'id':'voice','title':'语音','stages':['命令ID读取','车端邮箱','基础动作本地直控'],'source':evidence('voice_remote/voice_control.c')},
        {'id':'scene','title':'场景','stages':['手工前后点/蓝杯','GS查看与坐标对齐','标记尺度/自动目标/通路检查'],'source':evidence('tools/scene_navigation.py')}],
        'note':'这是功能依赖的叙事顺序，不是从提交记录统计的发布年表。'}
    spec['systemArch'] = graph('端侧控制与上位机感知', [
        node('web','手机浏览器','车端嵌入网页','web/board_transport.js',lane='user'),
        node('desktop','桌面控制台','Tkinter / 串口','desktop/control_panel.py',lane='computer'),
        node('asr','离线识别模块','SEN0539 / DF2301Q','voice_remote/main.c',lane='handheld'),
        node('remote','手持Hi3861','读取ID / 本地动作 / 上报','voice_remote/voice_control.c',lane='handheld'),
        node('http','车端热点HTTP','192.168.4.1:80',fw,lane='car'),
        node('mailbox','语音邮箱','4项 / 2秒 TTL',fw,lane='car'),
        node('motor','轮控任务','CarSetWheels / MotorTask',motor,lane='car'),
        node('gateway','电脑语音网关','默认127.0.0.1:8766',gateway,lane='computer'),
        node('scene','场景处理与规划','SfM / GS / 语义 / A*','tools/scene_navigation.py',lane='computer'),
        node('dashboard','Dashboard','SuperSplat / 目标 / 路线','dashboard/dashboard.js',lane='computer')], [
        edge('web','http','POST /control · 纯文本 · X-Car-Control: 1'),
        edge('desktop','motor','USB 115200 · AT+JOY / AT+CAR / AT+DRIVE'),
        edge('asr','remote','I²C1 · 地址0x64 · 寄存器0x02命令ID'),
        edge('remote','http','基础动作 POST /control'),edge('remote','mailbox','POST /voice/command · JSON ID/event'),
        edge('mailbox','gateway','网关 --poll-car 拉取 GET /tasks/next',requestDirection='gateway→mailbox'),
        edge('http','motor','CarSetWheels / CarWifiStop'),edge('gateway','scene','意图 → 路线/动作'),
        edge('gateway','http','arm → drive SESSION SEQ L R → stop'),
        edge('scene','dashboard','同源场景数据 / 模型 / 路线')],
        boundaries=['无必需云端服务','USB不受无线session统一仲裁','--watch-car仅查询状态；--poll-car才取邮箱'])
    spec['firmwareControl'] = graph('会话与电机安全分层',[
        node('idle','空闲','STOPPED',motor),node('armed','持有会话','arm / arm-fast',fw),
        node('drive','持续轮控','递增SEQ + [-30,30]',fw),node('wheels','左右轮输出','M2左 / M1右',motor)],
        [edge('idle','armed','POST /control arm'),edge('armed','drive','drive SESSION SEQ L R'),
         edge('drive','wheels','CarSetWheels'),edge('drive','idle','stop / 请求检查会话过期 / 电机看门狗')],
        pinout=[{'wheel':'左','motor':'M2','dirGpio':12,'pwmGpio':8,'pwmPort':1},
                {'wheel':'右','motor':'M1','dirGpio':10,'pwmGpio':7,'pwmPort':0}],
        pwm={'inputRange':[-30,30],'unchangedPeakAtMost':15,'normalCeilingPercent':60,'fastCeilingPercent':100,
             'example':{'input':[20,20],'normalDutyPercent':[30,30]},'call':'PwmStart(port, duty * 400, 40000)',
             'note':'40000为调用周期参数，不能标成40kHz；100%用GPIO高电平。'},
        buildFlow=['embed_web.py替换通信层并嵌入资源','BUILD.gn选择motor_test.c与wireless.c',
                   'build_car.py加锁/临时SDK配置/构建','finally恢复SDK配置；成功后记录哈希'],
        metrics=[metric('session','无线会话过期',600,'ms','source_configuration',fw,'osKernelGetTickFreq()*6/10',trigger='下一次control请求'),
                 metric('watchdog','未刷新主动停',700,'ms','source_configuration',motor,'osKernelGetTickFreq() * 7 / 10',trigger='MotorTask约10ms轮询'),
                 metric('reverse','换向停止间隔',100,'ms','source_configuration',motor,'Reverse only after 100 ms')],
        caveat='当前左右轮映射与极性仍需烧录实测；历史v12清单不覆盖当前源文件。')
    spec['interaction'] = graph('输入混控到左右轮',[
        node('web','双指触控','油门 / 转向','web/app.js'),node('joystick','桌面摇杆','死区0.10 / 倒车10°渐变','desktop/joystick.py'),
        node('route','路线编辑','1–40步 / 总点动≤80','desktop/routes.py'),node('wheels','左右轮值','统一逻辑方向',motor)],
        [edge('web','wheels','100ms tick /control'),edge('joystick','wheels','AT+JOY · 150ms刷新'),
         edge('route','wheels','AT+CAR · 匹配TEST与STOP回执')],
        asset={'path':'assets/cockpit.gif','source':'docs/media/cockpit.gif','width':1055,'height':488,'frames':17,
               'meaning':'手机驾驶台网页录屏','notEvidenceOf':'车辆真实轨迹或控制精度'},
        recording={'format':'[relativeMilliseconds,x,y]','storage':'localStorage','meaning':'输入轨迹而非测得的位置'})
    spec['voiceState'] = graph('三个线程协作',[
        node('reader','VoiceReader','I²C读ID / F1唤醒','voice_remote/main.c'),
        node('baseline','基线与变化事件','首次成功只建立基线','voice_remote/command.c'),
        node('local','VoiceLocal','基础动作 arm/drive/stop','voice_remote/voice_control.c'),
        node('queue','上报队列','8项 / 500ms / 离线清空','voice_remote/command.c'),
        node('remote','VoiceRemote','扫描BSSID / DHCP / 上报','voice_remote/remote.c'),
        node('http','共享HTTP工具','180ms总期限 / 不重试','voice_remote/voice_http.c')],
        [edge('reader','baseline','100ms读取'),edge('baseline','local','22/23 + 已配置学习左右ID'),
         edge('baseline','queue','扩展ID / 24停车'),edge('baseline','local','24取消'),
         edge('queue','remote','在线且事件未超时'),edge('local','http','POST /control'),edge('remote','http','POST /voice/command')],
        registers={'address7bit':'0x64','sdkAddress':'0x64 << 1','command':'0x02','reply':'0x03','mute':'0x04','volume':'0x05','wake':'0x06'},
        modules=[{'file':'main.c','role':'入口与读ID'},{'file':'command.c','role':'去重/队列/分流'},
                 {'file':'remote.c','role':'Wi-Fi与上报线程'},{'file':'voice_control.c','role':'本地动作线程'},
                 {'file':'voice_http.c','role':'有界HTTP请求'},{'file':'config.h','role':'可覆盖配置'}],
        actions=[{'id':22,'action':'forward','wheelLevel':20,'durationMs':500},
                 {'id':23,'action':'backward','wheelLevel':20,'durationMs':500},
                 {'id':'VOICE_LEFT_ID / VOICE_RIGHT_ID','action':'turn','defaultId':0,'enabledByDefault':False,'wheelLevel':18,'durationMs':300}],
        caveat='24取消与本地pendingId并发需要专项验证，不宣称彻底清除所有本地排队动作。')
    spec['voicePipeline'] = graph('扩展口令与监控分流',[
        node('id','识别命令ID','模块负责离线识别','voice_remote/main.c'),
        node('mailbox','车端邮箱','停车优先 / TTL',fw),node('map','网关语义映射','9类意图 / 宏1–12步','tools/voice_map.py'),
        node('execute','执行器','当前申请普通arm','tools/run_car_route.py'),
        node('monitor','日志监控','8770 /api/state','tools/voice_monitor.py')],
        [edge('id','mailbox','车端 POST /voice/command'),edge('mailbox','map','GET /tasks/next → 网关处理'),
         edge('map','execute','forward / backward / turn / target / home / stop / fast / level / macro'),
         edge('id','monitor','USB串口日志115200'),edge('execute','monitor','网关状态查询')],
        mapping=json.loads(read('tools/voice_map.json')),
        knownGaps=['fast仅修改self.fast，execute未使用arm-fast','macro中stop子步骤跳过，最终finally停车',
                   'figurine映射与部分场景toy_figurine需统一'],
        monitor={'reportMs':'电脑收到ID日志到上报日志的间隔，不是ASR延迟','inject':'/api/inject仅向监控注入事件','eventCapacity':100,'logCapacity':240})
    spec['reconstructionPipeline'] = graph('几何与语义双路关联',[
        node('photos','多视角照片','相同照片与注册相机','tools/reconstruct_scene.py'),
        node('sfm','稀疏重建','SIFT → 穷举匹配 → 增量SfM','tools/reconstruct_scene.py'),
        node('gs','Gaussian展示','Brush → Gaussian PLY','tools/train_gaussians.py'),
        node('mask','检测与掩码','Grounding DINO tiny / SAM2.1 tiny','tools/segment_tabletop.py'),
        node('associate','跨视角关联','共享轨迹 / 互为最佳 / 歧义拒绝','tools/auto_scene_targets.py'),
        node('targets','可信三维目标','≥2视角 / ≥6可靠点','tools/auto_scene_targets.py'),
        node('hull','历史视觉外壳','≥3视角 / 体素交集 / 最大连通分量','tools/cup_visual_hull.py'),
        node('outline','GS显示轮廓','掩码筛选高斯中心','tools/gs_mask_outline.py')],
        [edge('photos','sfm','RGB照片'),edge('sfm','gs','注册相机 / 图像'),edge('photos','mask','图像'),
         edge('sfm','associate','3D轨迹与投影'),edge('mask','associate','同类实例掩码'),edge('associate','targets','多视角一致性'),
         edge('sfm','hull','相机位姿'),edge('mask','hull','轮廓投影求交'),edge('gs','outline','稠密GS中心'),edge('mask','outline','掩码支持')],
        configurations={'brushGatewaySteps':2500,'brushStandaloneSteps':3000,'maxResolution':1200,
                        'maxSplats':180000,'refineEvery':50,'sharedTracksMinimum':3,'sharedTrackFractionMinimum':0.25,
                        'visualHullDilationPx':4},
        note='配置/阈值不是本次实测；GS与外壳用于显示，不绕过通路检查。')
    scene = json.loads(read('dashboard/demo/scene_push_blue_cup.json'))
    geom = scene['geometry']
    def sub(a,b): return [x-y for x,y in zip(a,b)]
    def dot(a,b): return sum(x*y for x,y in zip(a,b))
    def unit(a): return [x / math.sqrt(dot(a,a)) for x in a]
    up = unit(geom['up'])
    raw = sub(geom['front'],geom['start'])
    forward = unit([x-dot(raw,up)*z for x,z in zip(raw,up)])
    left = [up[1]*forward[2]-up[2]*forward[1],up[2]*forward[0]-up[0]*forward[2],up[0]*forward[1]-up[1]*forward[0]]
    projection = {k:[dot(sub(geom[k],geom['start']),a)*scene['cm_per_scene_unit'] for a in (forward,left)] for k in ('start','front','target','stop')}
    spec['navigationDemo'] = graph('历史蓝杯案例与当前规划链',[
        node('scale','尺度与朝向','历史间隙 / 新ArUco5cm','tools/auto_navigation_geometry.py'),
        node('align','GS坐标对齐','SVD相似变换 / [-x,-y,z]','tools/align_navigation_gs.py'),
        node('plan','通路检查与规划','圆车A* / 矩形扫掠','tools/vehicle_footprint.py'),
        node('time','标定为时长','t=d/v；t=|θ|/ω','tools/run_car_route.py'),
        node('execute','执行与过期门禁','scene_id / revision / motion_epoch',gateway),
        node('view','SuperSplat看板','目标选择 / 路线显示','dashboard/dashboard.js')],
        [edge('scale','plan','厘米平面与障碍'),edge('align','view','统一显示坐标'),edge('plan','time','路径分段'),
         edge('time','execute','每100ms刷新轮控'),edge('plan','view','候选路线')],
        source=evidence('dashboard/demo/scene_push_blue_cup.json'), rawScene=scene,
        baselineScene=json.loads(read('dashboard/demo/scene.json')),
        otherObjects=json.loads(read('dashboard/demo/desktop_objects.json')),
        topView={'units':'cm','origin':'geometry.start','xAxis':'投影到桌面的初始车头方向','yAxis':'up × forward（左侧）',
                 'basis':{'up':up,'forward':forward,'left':left},'points':projection,
                 'formula':'[dot(p-start,forward),dot(p-start,left)] * cm_per_scene_unit',
                 'derived':True,'notMeasured':'仅为原始规划数据的二维投影，不推测桌面边界和杯子半径'},
        metrics=[metric('gap','文件记录的间隙输入',scene['measured_gap_cm'],'cm','recorded_input','dashboard/demo/scene_push_blue_cup.json','measured_gap_cm'),
                 metric('turn','规划转角',scene['turn_deg'],'deg','planning_result','dashboard/demo/scene_push_blue_cup.json','turn_deg'),
                 metric('distance','规划前进距离',scene['distance_cm'],'cm','planning_result','dashboard/demo/scene_push_blue_cup.json','distance_cm')],
        caveats=['desktop_objects只有图像坐标与不可达原因，不含3D物体位置',
                 '历史push=3cm不等于当前contact默认gap=2cm/overlap=1cm',
                 '执行后为预计位姿，无实时定位反馈；接触执行使当前场景失效'])
    spec['verification'] = {'title':'证据分层','layers':[
        {'id':'build','title':'构建清单','kind':'source_configuration','files':['verification/v11-manifest.json','verification/v12-manifest.json'], 'status':'hardware_test=NOT_RUN'},
        {'id':'boot','title':'历史启动记录','kind':'historical_boot','files':['verification/boot-v11.txt','verification/boot-v12.txt'],'status':'STOPPED / VERSION / AP READY'},
        {'id':'tests','title':'软件回归','kind':'software_test','files':['verification/auto_activation.py','verification/auto_geometry.py','verification/auto_targets.py','verification/test_contact_navigation.py','verification/test_vehicle_footprint.py'], 'status':'本次执行结果见VALIDATION.md，不是实车验收'}],
        'manifests':{v:json.loads(read('verification/'+v+'-manifest.json')) for v in ('v11','v12')},
        'currentMotorSha256':hashlib.sha256((ROOT/motor).read_bytes()).hexdigest(),
        'unsatisfied':['当前轮序/极性烧录复测','五种口令与取消并发专项','速度/停止距离/终点误差实测']}
    spec['roadmap'] = {'title':'从可检查任务链到运动反馈','items':[
        {'id':'delivered','title':'当前实现','subtitle':'多端输入 / 语音分流 / 照片到路线','status':'implemented'},
        {'id':'validate','title':'先完成复测','subtitle':'轮序与极性 / 断连停车 / 同档运动标定','status':'pending_hardware'},
        {'id':'fix','title':'补齐语义与并发','subtitle':'fast / macro stop / 本地取消 / 目标ID','status':'known_gap'},
        {'id':'feedback','title':'引入运动反馈','subtitle':'编码器或视觉定位 / 动态障碍','status':'proposed'}],
        'sources':[evidence('docs/hardware.md'),evidence('tools/run_car_route.py'),evidence('voice_remote/voice_control.c')]}
    spec['navigationDemo']['returnHome'] = {
        'source': evidence('tools/return_navigation.py','def plan_retrace_home'),
        'algorithm':['记录已完成路径段','逆序倒车平移','在原转弯位置撤销转角','矩形车身逐段扫掠检查','恢复拍摄时估计位姿'],
        'limits':['仅矩形车身','倒车暂用前进标定速度','仅接触后的初始撤离可豁免该目标独占栅格',
                  '未知区域与其他障碍不豁免','完成返程仍需更新场景才能发起新物体任务','无实时定位反馈'],
        'tests':['verification/test_return_home.py','verification/return_home.cjs'],
        'evidenceKind':'software_test'}
    (HERE/'diagrams-spec.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    shutil.copy2(ROOT/'docs/media/cockpit.gif',HERE/'assets/cockpit.gif')
    shutil.copy2(ROOT/'docs/media/navigation-marker-0-50mm.svg',HERE/'assets/navigation-marker-0-50mm.svg')
    print('Structured diagrams and two source assets written.')


if __name__ == '__main__': main()
