"""Read-only deck validation. Uses installed Chrome, websocket-client and PyMuPDF.
No board traffic: only this directory's file URLs and a temporary localhost server.
"""
import base64
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import tempfile
import threading
import time
from urllib.request import urlopen, build_opener, ProxyHandler

import websocket
import fitz
from PIL import Image, ImageOps, ImageDraw

HERE = Path(__file__).resolve().parent
DECK = HERE.parent
CHROME = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
REPORT = {'static': {}, 'browser': {}, 'screenshots': [], 'exceptions': []}


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass


class CDP:
    def __init__(self, url):
        self.ws = websocket.create_connection(url, timeout=15, suppress_origin=True)
        self.number = 0

    def call(self, method, **params):
        self.number += 1
        self.ws.send(json.dumps(dict(id=self.number, method=method, params=params)))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('method') == 'Runtime.exceptionThrown': REPORT['exceptions'].append(msg['params'])
            if msg.get('id') == self.number:
                assert 'error' not in msg, msg
                return msg['result']

    def js(self, expression):
        result = self.call('Runtime.evaluate', expression=expression, returnByValue=True, awaitPromise=True)
        assert 'exceptionDetails' not in result, result
        return result['result'].get('value')

    def key(self, key, code, vk):
        self.call('Input.dispatchKeyEvent', type='keyDown', key=key, code=code, windowsVirtualKeyCode=vk)
        self.call('Input.dispatchKeyEvent', type='keyUp', key=key, code=code, windowsVirtualKeyCode=vk)

    def wait(self, expression, seconds=8):
        until = time.monotonic()+seconds
        while time.monotonic()<until:
            if self.js(expression): return
            time.sleep(.05)
        raise AssertionError('Timed out: '+expression)


def static_checks():
    slides = json.loads((DECK/'slides.json').read_text(encoding='utf-8'))
    specs = json.loads((DECK/'diagrams-spec.json').read_text(encoding='utf-8'))
    assert len(slides) == 11
    counts=[]
    for i,s in enumerate(slides,1):
        assert len(s['title']) <= 18
        assert len(s['blocks']) <= 4
        count=len(''.join(s['blocks'])+s['fallback'])
        assert count<=120, (i,count)
        counts.append({'slide':i,'titleCharacters':len(s['title']),'bodyCharacters':count,'blocks':len(s['blocks'])})
        assert s['specRef'] in specs
        for path in s['sources']: assert (DECK.parent/path).exists(),path
    scene=json.loads((DECK.parent/'dashboard/demo/scene_push_blue_cup.json').read_text())
    assert specs['navigationDemo']['rawScene']==scene
    assert (DECK/'assets/cockpit.gif').read_bytes()==(DECK.parent/'docs/media/cockpit.gif').read_bytes()
    REPORT['static']={'slideCount':11,'counts':counts,'durationSeconds':sum(s['seconds'] for s in slides),
                      'sceneExactCopy':True,'gifExactCopy':True}


def browser_checks(cdp, http_url):
    cdp.call('Runtime.enable'); cdp.call('Page.enable')
    cdp.call('Emulation.setDeviceMetricsOverride',width=1920,height=1136,deviceScaleFactor=1,mobile=False)
    cdp.call('Page.navigate',url=(DECK/'index.html').as_uri()+'#slide-3')
    cdp.wait('window.BearPiPresentation?.getState().index === 3')
    assert cdp.js('Object.keys(window.PRESENTATION_DIAGRAMS).includes("systemArch")')
    cdp.js('window.observedEvents=[]; ["slidechange","slideleave","stepchange"].forEach(type=>window.addEventListener(type,e=>observedEvents.push({type,index:e.detail.index,hasSlide:!!e.detail.slideEl})))')
    cdp.key('ArrowRight','ArrowRight',39)
    assert cdp.js('BearPiPresentation.getState().step')==1
    cdp.key(' ','Space',32)
    assert cdp.js('BearPiPresentation.getState().step')==2
    cdp.key('ArrowLeft','ArrowLeft',37)
    assert cdp.js('BearPiPresentation.getState().step')==1
    cdp.key('n','KeyN',78)
    assert cdp.js('!document.getElementById("notes-panel").hidden && document.getElementById("notes-content").textContent.length > 100')
    cdp.key('n','KeyN',78)
    cdp.key('g','KeyG',71)
    assert cdp.js('document.getElementById("overview").open && document.querySelectorAll(".overview-card").length === 11')
    cdp.js('document.querySelectorAll(".overview-card")[8].click()')
    assert cdp.js('BearPiPresentation.getState().index')==9
    cdp.js('location.hash="slide-2"')
    cdp.wait('BearPiPresentation.getState().index === 2')
    cdp.js('BearPiPresentation.goTo(1,{reset:true});document.activeElement.blur()')
    for _ in range(5): cdp.key('ArrowRight','ArrowRight',39)
    assert cdp.js('BearPiPresentation.getState().index')==2
    cdp.key('ArrowLeft','ArrowLeft',37)
    assert cdp.js('BearPiPresentation.getState().index===1 && BearPiPresentation.getState().step===4')
    cdp.call('Page.bringToFront')
    cdp.key('f','KeyF',70)
    try:
        cdp.wait('!!document.fullscreenElement')
    except AssertionError:
        raise AssertionError(cdp.js('({status:document.getElementById("engine-status").textContent,focus:document.hasFocus(),active:document.activeElement.outerHTML})'))
    cdp.key('f','KeyF',70)
    cdp.wait('!document.fullscreenElement')
    assert cdp.js('observedEvents.some(e=>e.type==="slidechange" && e.hasSlide) && observedEvents.some(e=>e.type==="slideleave") && observedEvents.some(e=>e.type==="stepchange")')
    REPORT['browser']['fileMode']={'hash':True,'keyboardSteps':True,'pageTransitions':True,'notes':True,'thumbnails':True,'fullscreen':True,'lifecycleEvents':True}
    # Measure content as well as stage. Checking only scrollWidth can conceal clipping.
    sizes=[(1920,1136),(1366,768),(1024,768),(390,844),(844,390)]
    measurements=[]
    for width,height in sizes:
        cdp.call('Emulation.setDeviceMetricsOverride',width=width,height=height,deviceScaleFactor=1,mobile=False)
        cdp.js('window.dispatchEvent(new Event("resize"))')
        for page in range(1,12):
            cdp.js(f'BearPiPresentation.goTo({page},{{reveal:"all"}})')
            result=cdp.js('''(()=>{const s=document.querySelector('#stage > .slide:not([hidden])'), r=s.getBoundingClientRect(),v=document.getElementById('viewport').getBoundingClientRect();
              const bad=[...s.querySelectorAll('h1,.eyebrow,.key-points li,.visual-stage,.visual-stage img,.visual-stage p,.source-line')].filter(e=>{const a=e.getBoundingClientRect();return a.left<r.left-.5||a.top<r.top-.5||a.right>r.right+.5||a.bottom>r.bottom+.5||e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1}).map(e=>e.className||e.tagName);
              return {bad,stageFits:r.left>=v.left-1&&r.top>=v.top-1&&r.right<=v.right+1&&r.bottom<=v.bottom+1,aspect:r.width/r.height,documentFits:document.documentElement.scrollWidth<=innerWidth+1};})()''')
            assert not result['bad'] and result['stageFits'] and result['documentFits'], (width,height,page,result)
            assert abs(result['aspect']-16/9)<.001
            measurements.append(dict(width=width,height=height,slide=page,**result))
            if width==1920:
                path=HERE/f'slide-{page:02d}.png'
                snap=cdp.call('Page.captureScreenshot',format='png',clip=dict(x=0,y=0,width=1920,height=1080,scale=1))
                path.write_bytes(base64.b64decode(snap['data']))
                REPORT['screenshots'].append(path.name)
    REPORT['browser']['layout']=measurements
    cdp.call('Page.navigate',url=http_url+'/index.html#slide-5')
    cdp.wait('window.BearPiPresentation?.getState().index === 5 && document.querySelector("#slide-5 img").complete')
    assert cdp.js('document.querySelector("#slide-5 img").naturalWidth')==1055
    assert cdp.js('!!window.PRESENTATION_DIAGRAMS.navigationDemo')
    # Ensure HTTP loading also has no missing scripts/media/styles.
    resources=cdp.js('performance.getEntriesByType("resource").map(r=>({name:r.name,status:r.responseStatus}))')
    assert all(x['status']==200 for x in resources if not x['name'].endswith('favicon.ico')),resources
    REPORT['browser']['httpMode']={'loaded':True,'resources':resources}
    pdf=cdp.call('Page.printToPDF',printBackground=True,preferCSSPageSize=True)
    (HERE/'print-preview.pdf').write_bytes(base64.b64decode(pdf['data']))
    with fitz.open(HERE/'print-preview.pdf') as doc:
        assert len(doc)==11,len(doc)
        for p in doc: assert abs(p.rect.width/p.rect.height-16/9)<.001
        REPORT['browser']['print']={'pages':len(doc),'widthPoints':doc[0].rect.width,'heightPoints':doc[0].rect.height}
    assert not REPORT['exceptions'],REPORT['exceptions']


def main():
    static_checks()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=str(DECK)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with tempfile.TemporaryDirectory(prefix='bearpi-deck-') as profile:
            process=subprocess.Popen([str(CHROME),'--headless=new','--no-first-run','--no-default-browser-check',
                '--no-proxy-server','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',
                '--user-data-dir='+profile,'about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            cdp=None
            try:
                portfile=Path(profile)/'DevToolsActivePort'
                deadline=time.monotonic()+15
                while not portfile.exists():
                    if time.monotonic()>deadline: raise TimeoutError('Chrome startup')
                    time.sleep(.1)
                port=portfile.read_text().splitlines()[0]
                opener=build_opener(ProxyHandler({}))
                with opener.open(f'http://127.0.0.1:{port}/json/list') as response: pages=json.load(response)
                cdp=CDP(next(p['webSocketDebuggerUrl'] for p in pages if p['type']=='page'))
                browser_checks(cdp,f'http://127.0.0.1:{server.server_port}')
            finally:
                if cdp: cdp.ws.close()
                process.terminate();process.wait(10)
    finally:
        server.shutdown();server.server_close()
        (HERE/'presentation-report.json').write_text(json.dumps(REPORT,ensure_ascii=False,indent=2),encoding='utf-8')
    contact=Image.new('RGB',(1200,3*245),(232,235,238))
    draw=ImageDraw.Draw(contact)
    for i,path in enumerate(REPORT['screenshots']):
        thumb=Image.open(HERE/path).resize((384,216))
        x,y=8+(i%3)*400,8+(i//3)*245
        # Four rows are needed for eleven pages.
        if y+240>contact.height:
            extended=Image.new('RGB',(1200,4*245),(232,235,238));extended.paste(contact,(0,0));contact=extended;draw=ImageDraw.Draw(contact)
        contact.paste(thumb,(x,y));draw.text((x,y+220),f'Slide {i+1}',fill='black')
    contact.save(HERE/'contact-sheet.png')
    print('PASS: 11 slides; file + HTTP; keyboard/steps/notes/fullscreen/overview/hash/events; 55 layout cases; 11 print pages.')


if __name__=='__main__': main()

