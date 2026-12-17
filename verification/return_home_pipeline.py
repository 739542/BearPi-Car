"""Fresh HTTP photo upload -> normal worker -> outbound/home using motor stubs.

No physical car connection is created. Original runtime setup is read-only.
Run: python verification/return_home_pipeline.py F:/qvanzhan/data/images8
"""
import argparse
import json
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
from threading import Thread
import time
from urllib.request import ProxyHandler, Request, build_opener

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from dashboard_scene import load_dashboard_scene, DEMO_SCENE
from reconstruction_jobs import ReconstructionJobs
from runtime_setup import RuntimeSetup
from voice_gateway import VoiceGateway, handler_for


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('images', type=Path)
    parser.add_argument('--root', type=Path, default=Path('local_runtime/return-home-verification/jobs'))
    parser.add_argument('--report', type=Path, default=Path('local_runtime/return_home_pipeline.json'))
    args = parser.parse_args()
    photos = sorted(p for p in args.images.iterdir() if p.suffix.lower() in ('.jpg','.jpeg','.png'))
    if not 2 <= len(photos) <= 40:
        parser.error('Select 2-40 original photos')
    sent = []
    def motor_stub(body):
        sent.append(body)
        return {'session':'1'} if body == 'arm' else {}
    saved = RuntimeSetup(Path('local_runtime/setup.json')).read()
    gateway = VoiceGateway(None, 0, 0, saved.get('wheel_level',20), None, post=motor_stub)
    gateway.navigation_rates = tuple(saved.get(k) for k in ('forward_cm_per_sec','left_deg_per_sec','right_deg_per_sec'))
    gateway.report_car_connection('online')  # Stub only; never probes 192.168.4.1.
    jobs = ReconstructionJobs(args.root.resolve(), 'auto')
    scene, cloud = load_dashboard_scene(DEMO_SCENE)
    server = ThreadingHTTPServer(('127.0.0.1',0), handler_for(gateway,scene,cloud,jobs))
    thread = Thread(target=server.serve_forever)
    thread.start()
    opener = build_opener(ProxyHandler({}))
    base = 'http://127.0.0.1:' + str(server.server_port)

    def request(path, data=None, headers=None):
        with opener.open(Request(base+path, data=data, headers=headers or {}), timeout=120) as response:
            return json.load(response)

    def wait_status(path, busy, timeout=1200):
        deadline = time.monotonic()+timeout
        while True:
            result = request(path)
            if result['state'] not in busy:
                return result
            if time.monotonic()>deadline:
                raise TimeoutError(path)
            time.sleep(1)

    try:
        manifest = dict(name=args.images.name, train_gs=False, auto_targets=True,
                        marker_size_cm=5., car_width_cm=17., car_length_cm=17., car_shape='rectangle',
                        table_support_mode='flat_tabletop', cup_action='contact',
                        photos=[dict(name=p.name,size=p.stat().st_size) for p in photos])
        encoded = json.dumps(manifest).encode('utf-8')
        job = request('/reconstruction', encoded+b''.join(p.read_bytes() for p in photos),
                      {'X-Photo-Manifest-Bytes':str(len(encoded)), 'Content-Type':'application/octet-stream'})
        print(json.dumps(dict(uploaded=job['id'], photos=len(photos), motor='local_stub')),flush=True)
        job = wait_status('/reconstruction', ('running','uploading'))
        assert job['state']=='completed', job
        assert job['semantic_scene']['calibration']['state']=='ready'
        assert sent == [], 'Upload must never produce motor commands'
        request('/reconstruction/'+job['id']+'/activate', b'', {'X-Car-Scene':job['id']})
        status = request('/status')
        initial = status['navigation']['pose']

        def navigate(target):
            current = request('/status')
            return request('/navigate/'+target.replace('_','-'), b'',
                           {'X-Car-Navigate':target, 'X-Car-Scene':current['scene_id'],
                            'X-Car-Route-Revision':str(current['navigation']['revision'])})

        # A real timed executor writes to motor_stub; no car poster is installed.
        navigate('cup')
        outbound = wait_status('/status', ('running','stopping'))
        assert outbound['state']=='completed', outbound
        assert outbound['navigation']['source']=='cup'
        assert outbound['navigation']['after_contact']
        assert not outbound['navigation']['needs_scene_refresh']
        home = outbound['navigation']['home_route']
        assert home and home['live_ready']
        assert home['geometry']['start']==outbound['navigation']['pose']['start']
        assert home['geometry']['stop']==initial['start']
        start_index = len(sent)
        navigate('__home')
        returned = wait_status('/status', ('running','stopping'))
        assert returned['state']=='completed', returned
        assert returned['navigation']['source']=='start'
        assert returned['navigation']['pose']['start']==initial['start']
        assert returned['navigation']['pose']['front']==initial['front']
        assert not returned['navigation']['needs_scene_refresh']
        assert 'cup' in returned['navigation']['routes']
        assert any(cmd.startswith('drive ') and cmd.endswith('-20 -20') for cmd in sent[start_index:])
        record = dict(job=job['id'],photos=len(photos),points=job['points'],
                      recognition_source=job['semantic_scene']['diagnostics']['recognition_source'],
                      calibration=job['semantic_scene']['calibration']['state'],
                      home_distance_cm=home['distance_cm'],home_legs=home['legs'],
                      outbound_pose=outbound['navigation']['pose'],returned_pose=returned['navigation']['pose'],
                      state=returned['state'], motor_transport='local_stub', physical_commands_sent=False)
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps(record,ensure_ascii=False),flush=True)
    finally:
        server.shutdown();thread.join(3);server.server_close()
        gateway.close();jobs.close()


if __name__=='__main__':
    main()
