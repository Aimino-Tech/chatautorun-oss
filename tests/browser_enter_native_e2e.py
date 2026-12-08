"""Isolated Chromium/MV3 regression: native Enter never becomes a queue shortcut."""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_panel, assert_equal
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes();self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def log_message(self,*_): pass

def run():
    with tempfile.TemporaryDirectory(prefix='native-enter-queue-') as root:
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
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
                    workers=ctx.service_workers or [ctx.wait_for_event('serviceworker',timeout=7000)]
                    extid=workers[0].url.split('/')[2]
                    popup=ctx.new_page();popup.goto('chrome-extension://'+extid+'/popup.html',wait_until='domcontentloaded')
                    popup.evaluate("async()=>chrome.storage.local.set({nextPromptQueueEnabled:true,nextPromptQueueShortcut:'Enter',nextPromptQueuePanelShortcut:'Enter'})")
                    popup.reload(wait_until='domcontentloaded')
                    assert_equal(popup.locator('#nextPromptQueueShortcut').input_value(), 'Tab',
                                 'legacy queue Enter shortcut displays safe Tab fallback')
                    assert_equal(popup.locator('#nextPromptQueuePanelShortcut').count(), 0,
                                 'panel shortcut setting removed')
                    page.reload(wait_until='domcontentloaded');wait_panel(page)
                    page.evaluate('''() => {
                        window.nativeEnterCalls=0;
                        document.getElementById('prompt-textarea').addEventListener('keydown',e=>{
                            if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!e.defaultPrevented){
                                window.nativeEnterCalls++;
                                document.getElementById('native-form').requestSubmit();
                            }
                        });
                    }''')
                    editor=page.locator('#prompt-textarea');editor.click()
                    editor.press_sequentially('Native prompt should send',delay=10);editor.press('Enter')
                    page.wait_for_function('window.sentMessages.length===1',timeout=9000)
                    assert_equal(page.evaluate('window.sentMessages'),['Native prompt should send'],'legacy Enter settings cannot intercept native send')
                    assert_equal(page.evaluate('window.nativeEnterCalls'),1,'ChatGPT native Enter handler receives event')
                    assert_equal(page.evaluate(f'sessionStorage.getItem({MAIN!r})'),None,'Enter never creates queue item')
                    page.evaluate('finishGeneration()')
                    editor.click();editor.press_sequentially('Queue with Tab',delay=10);editor.press('Tab')
                    page.wait_for_function('''() => {
                        const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'null');
                        return state?.queues?.[location.origin+location.pathname]?.items?.some(i=>i.prompt==='Queue with Tab');
                    }''',timeout=9000)
                    assert_equal(page.evaluate('window.sentMessages.length'),1,'Tab queues instead of sending')
                    assert_equal(editor.inner_text(),'','Tab clears editor after durable queue save')
                    print('BROWSER_ENTER_NATIVE_READY',flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
