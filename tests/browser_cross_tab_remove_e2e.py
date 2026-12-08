"""Verify copied queue deletion reaches another independent Chromium tab.

Deletion markers contain only hashed identities, never prompt contents.
The current MV3 worker durably stores queues, so test the markers separately.
"""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_v19_controller, set_session, assert_equal, assert_packaged_version, queue_v19_native, get_queue

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes();self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def log_message(self,*_):pass

def run():
    with tempfile.TemporaryDirectory(prefix='queue-cross-tab-delete-') as root:
        d=pathlib.Path(root);cert=d/'cert.pem';key=d/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(d/'profile'))
                try:
                    a=ctx.pages[0] if ctx.pages else ctx.new_page()
                    a.goto(HOST);wait_v19_controller(a);assert_packaged_version(ctx)
                    prompt='Carried over sensitive draft'
                    queue_v19_native(a,prompt)
                    def expand(page):
                        page.locator('.tr-v19-head-count').wait_for()
                        if page.locator('.tr-v19-expand').get_attribute('aria-expanded')!='true':
                            page.locator('.tr-v19-expand').click()
                    expand(a)
                    original=get_queue(a)['queues'][HOST]['items'][0]
                    marker=original['id']
                    route_b=HOST.rsplit('/c/',1)[0]+'/c/other'
                    def seed_page(route,items):
                        # Inject a historical copied session snapshot before extension boot.
                        page=ctx.new_page()
                        import json
                        snapshot={'schemaVersion':2,'queues':{route:{'routeKey':route,'items':items,'modeConfigured':True,'userPaused':True}}}
                        page.add_init_script(script="if(!sessionStorage.getItem('test-seed-once')){sessionStorage.setItem('test-seed-once','1');sessionStorage.setItem("+json.dumps(MAIN)+","+json.dumps(json.dumps(snapshot))+");}")
                        page.goto(route);wait_v19_controller(page)
                        return page
                    carried={**original,'routeKey':route_b}
                    unrelated={**carried,'id':'independent-id','prompt':'Unrelated queue'}
                    b=seed_page(route_b,[carried,unrelated]);expand(b)
                    assert_equal(a.locator('.tr-v19-remove').count(),1,'source tab has copied item')
                    assert_equal(b.locator('.tr-v19-remove').count(),2,'destination tab has carried-over and separate items')
                    a.locator('.tr-v19-remove').click()
                    b.wait_for_function("""() => {
                        const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                        const own=q[location.origin+location.pathname]?.items||[];
                        return own.length===1 && own[0].id==='independent-id';
                    }""",timeout=12000)
                    assert_equal(b.locator('.tr-v19-remove').count(),1,'destination visible queue updates after deletion')
                    b.reload(wait_until='domcontentloaded');wait_v19_controller(b);expand(b)
                    assert_equal(b.locator('.tr-v19-remove').count(),1,'deletion persists across second tab reload')
                    assert_equal(b.locator('.tr-v19-preview').inner_text(),'Unrelated queue','unrelated prompt remains')
                    worker=ctx.service_workers[0]
                    metadata=worker.evaluate('async()=>chrome.storage.local.get(null)')
                    keys=[k for k in metadata if k.startswith('cgptLongChatLoader.deletedQueueItem.')]
                    assert keys,'shared deletion marker stored for new tabs'
                    assert prompt not in str({k:metadata[k] for k in keys}),'marker contains no message text'
                    for route in [HOST,HOST.rsplit('/c/',1)[0]+'/c/late-copy']:
                        late=seed_page(route,[{**original,'routeKey':route}])
                        late.wait_for_function("""() => {
                            const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'null');
                            return !q?.queues?.[location.origin+location.pathname]?.items?.length;
                        }""",timeout=12000)
                        assert_equal(late.locator('.tr-v19-remove').count(),0,'new tab does not resurrect removed prompt')
                        late.wait_for_timeout(1500)
                        assert_equal(late.evaluate('window.sentMessages.length'),0,'deleted message never auto-sent in late-opening tab')
                    registry=worker.evaluate("""async()=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'].routes""")
                    assert not any(i['id']==marker for route in [HOST,route_b] for i in registry.get(route,{}).get('state',{}).get('items',[])), 'durable worker must not retain removed item'
                    print('BROWSER_CROSS_TAB_REMOVE_PASS',flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
