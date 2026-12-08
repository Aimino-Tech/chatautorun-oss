"""Verify successful queued submission consumes handoff copies across tabs.

No prompt contents may be written to Chrome's shared extension storage.
"""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_panel, set_session, assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes();self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def log_message(self,*_):pass

def run():
    with tempfile.TemporaryDirectory(prefix='queue-confirmed-consumed-') as root:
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
                    b=ctx.new_page()
                    for page in (a,b):
                        page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
                        page.evaluate('finishGeneration()')
                    route_a=HOST
                    route_b=HOST.rsplit('/c/',1)[0]+'/c/other'
                    marker='message-carried-between-tabs-20261029'
                    item=lambda route,id,prompt:{'id':id,'prompt':prompt,'routeKey':route,'source':'repeat-ui','queuedAt':1725000123456,'repeatRemaining':1,'repeatTotal':1}
                    set_session(a,{MAIN:{'schemaVersion':2,'queues':{route_a:{'routeKey':route_a,'items':[item(route_a,marker,'Carried over sensitive draft')]}}}})
                    set_session(b,{MAIN:{'schemaVersion':2,'queues':{route_b:{'routeKey':route_b,'items':[item(route_b,marker,'Carried over sensitive draft'),item(route_b,'independent-id','Unrelated queue')]}}}})
                    b.evaluate("history.pushState({},'','/c/other')")
                    a.reload(wait_until='domcontentloaded');b.reload(wait_until='domcontentloaded')
                    wait_panel(a);wait_panel(b)
                    a.evaluate('finishGeneration()')
                    b.evaluate('finishGeneration()')
                    assert_equal(a.locator('.cgpt-lb-loop-count').input_value(),'1',
                                 'new queued messages default to one delivery')
                    assert_equal(a.locator('.cgpt-lb-next-prompt-remove').count(),1,'source tab has copied item')
                    assert_equal(b.locator('.cgpt-lb-next-prompt-remove').count(),2,'destination tab has carried-over and separate items')
                    a.locator('.cgpt-lb-next-prompt-send').first.click()
                    a.wait_for_function("window.sentMessages.includes('Carried over sensitive draft')",timeout=13000)
                    a.wait_for_function("""() => {
                        const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                        return !(q[location.origin+location.pathname]?.items||[]).length;
                    }""",timeout=9000)
                    assert_equal(a.evaluate("window.sentMessages.filter(x=>x==='Carried over sensitive draft').length"),1,
                                 'source one-shot message fired exactly once')
                    b.wait_for_function('''() => {
                        const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                        const own=q[location.origin+location.pathname]?.items||[];
                        return own.length===1 && own[0].id==='independent-id';
                    }''',timeout=7000)
                    assert_equal(b.locator('.cgpt-lb-next-prompt-remove').count(),1,'destination copy removed after actual confirmed send')
                    b.reload(wait_until='domcontentloaded');wait_panel(b)
                    assert_equal(b.locator('.cgpt-lb-next-prompt-remove').count(),1,'confirmed-delivery consumption persists after reload')
                    assert_equal(b.evaluate('''() => {
                        const queues=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues;
                        return queues[location.origin+location.pathname].items[0].prompt;
                    }'''),'Unrelated queue','unrelated prompt remains')
                    workers=ctx.service_workers or [ctx.wait_for_event('serviceworker',timeout=8000)]
                    popup=ctx.new_page();popup.goto('chrome-extension://'+workers[0].url.split('/')[2]+'/popup.html',wait_until='domcontentloaded')
                    metadata=popup.evaluate('''async()=>chrome.storage.local.get(null)''')
                    keys=[k for k in metadata if k.startswith('cgptLongChatLoader.deletedQueueItem.')]
                    assert keys,'shared delivery receipt is stored for new tabs'
                    assert 'Carried over sensitive draft' not in str({k:metadata[k] for k in keys}), 'shared marker must never store message text'
                    # Even a newly opened tab with an old saved copy must consult
                    # the shared deletion ledger before its worker starts.
                    late=ctx.new_page();late.goto(HOST,wait_until='domcontentloaded');wait_panel(late)
                    set_session(late,{MAIN:{'schemaVersion':2,'queues':{route_a:{'routeKey':route_a,
                        'items':[item(route_a,marker,'Carried over sensitive draft')]}}}})
                    late.reload(wait_until='domcontentloaded');wait_panel(late)
                    late.wait_for_function('''() => {
                        const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'null');
                        return !q?.queues?.[location.origin+location.pathname]?.items?.length;
                    }''',timeout=6500)
                    assert_equal(late.locator('.cgpt-lb-next-prompt-remove').count(),0,
                                 'new tab does not resurrect a confirmed sent prompt')
                    assert_equal(late.evaluate('window.sentMessages.length'),0,
                                 'consumed message never auto-sent in late-opening tab')
                    print('BROWSER_QUEUE_CONSUMED_READY',flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
