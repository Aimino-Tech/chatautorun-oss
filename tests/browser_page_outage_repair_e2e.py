"""Real Chromium MV3 outage regression with local TLS ChatGPT fixture.

The only domain mapped to a local server is chatgpt.com. No real account
messages, permissions, or navigation to the user's open Chrome tabs.

Proves: actual HTTP 503 document -> autonomous same-tab page recovery ->
single native user message -> durable queue drained; other chat untouched.
"""
from __future__ import annotations

import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
import time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, HOST, PORT, launch, wait_v19_controller, assert_equal

STATE = 'cgptLongChatLoader.backgroundQueues.v1'
REPAIR = 'cgptLongChatLoader.queuePageRepair.v1'
SWEEP = 'cgptLongChatLoader.queueRecoverySweep.v2'
OTHER = HOST.replace('/c/test-queue', '/c/unrelated-chat')
healthy = True
requests = []

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        requests.append((self.path, healthy))
        if healthy:
            body = FIXTURE.read_bytes()
            self.send_response(200)
        else:
            body = b'<!doctype html><html><body><h1>503 Service Unavailable</h1></body></html>'
            self.send_response(503)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *_): pass

def run():
    global healthy
    with tempfile.TemporaryDirectory(prefix='aimino-outage-e2e-') as root:
        d=pathlib.Path(root)
        crt=d/'cert.pem';key=d/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
            '-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN=chatgpt.com'],
            check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(crt),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(d/'profile'))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.goto(HOST,wait_until='domcontentloaded')
                    wait_v19_controller(page)
                    worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=15000)
                    unrelated=ctx.new_page()
                    unrelated.goto(OTHER,wait_until='domcontentloaded')
                    wait_v19_controller(unrelated)
                    unrelated.evaluate('window.__unrelatedSentinel=33')
                    unrelated.locator('#prompt-textarea').fill('Unrelated personal draft; preserve')
                    print('PASS live 200 fixture initialized in correct and unrelated conversation',flush=True)

                    healthy=False
                    response=page.reload(wait_until='domcontentloaded')
                    assert_equal(response.status,503,'actual 503 returned by local ChatGPT fixture')
                    assert_equal(page.locator('#prompt-textarea').count(),0,'ChatGPT composer unavailable after 503')
                    now=int(time.time()*1000)
                    worker.evaluate('''async ({route,key,repair,sweep,now}) => {
                        const item={
                            id:'outage-recovery-test',routeKey:route,
                            prompt:'Recovered automatically after 503',
                            source:'repeat-ui',queuedAt:now-20000,
                            repeatRemaining:1,repeatTotal:1,
                            planBEnabled:true,planBMinutes:1,planBNextAt:now-2000,
                            sendPendingAt:0,planBPendingAt:0
                        };
                        const db=(await chrome.storage.local.get(key))[key]||{routes:{}};
                        db.routes[route]={state:{
                            routeKey:route,modeConfigured:true,planBEnabled:true,
                            planBTestMode:true,planBDefaultMinutes:1,items:[item]
                        },claims:{},revision:1};
                        await chrome.storage.local.set({
                            [key]:db,
                            [repair]:{[route]:{since:now-25000,lastReloadAt:0}}
                        });
                        // Explicit one-shot alarm drives the real MV3 listener.
                        await chrome.alarms.create(sweep,{when:Date.now()+1000});
                    }''',{'route':HOST,'key':STATE,'repair':REPAIR,'sweep':SWEEP,'now':now})
                    healthy=True
                    # Native send can occur only after the extension recovers
                    # the already-open broken page via chrome.tabs.reload.
                    page.wait_for_function(
                        "window.sentMessages && window.sentMessages.includes('Recovered automatically after 503')",
                        polling=250,timeout=60000)
                    assert_equal(page.evaluate('window.sentMessages'),['Recovered automatically after 503'],
                                 'single native send after automatic recovery from genuine HTTP 503')
                    assert_equal(unrelated.evaluate('window.__unrelatedSentinel'),33,
                                 'unrelated chat not reloaded or switched')
                    assert_equal(unrelated.locator('#prompt-textarea').inner_text(),
                                 'Unrelated personal draft; preserve','unrelated draft survives recovery')
                    assert_equal(unrelated.evaluate('window.sentMessages.length'),0,
                                 'never send queued prompt into another conversation')
                    page.wait_for_function('''async () => {
                      const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                      return !q.queues?.[location.origin+location.pathname]?.items?.length;
                    }''',timeout=15000)
                    page.wait_for_timeout(2200)
                    assert_equal(page.evaluate('window.sentMessages.length'),1,
                                 'no repeat after receipt and countdown expiry')
                    assert len([r for r in requests if r[0].startswith('/c/test-queue') and r[1]])>=2, \
                        'worker really reloaded the broken page (not a fake callback)'
                    print('BROWSER_PAGE_OUTAGE_RECOVERY_READY',flush=True)
                finally:
                    ctx.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__=='__main__':run()
