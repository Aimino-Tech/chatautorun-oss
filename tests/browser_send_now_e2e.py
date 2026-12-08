"""Chromium regression for explicit Send now in long conversations.

Isolated local ChatGPT fixture; never signs in or contacts ChatGPT.
"""
import json
import pathlib
import ssl
import subprocess
import tempfile
import threading
import http.server
import time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import ROOT, FIXTURE, PORT, HOST, MAIN, launch, set_session, wait_panel, assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers();self.wfile.write(data)
    def log_message(self,*args): pass

def seed(prompt):
    return {MAIN:{'schemaVersion':2,'queues':{HOST:{'routeKey':HOST,'items':[
        {'id':'manual-long','routeKey':HOST,'prompt':prompt,
        'queuedAt':int(time.time()*1000)-90000,'repeatRemaining':1,'repeatTotal':1,
        'source':'repeat-ui'}]}}}}

def run():
    with tempfile.TemporaryDirectory(prefix='send-now-long-chromium-') as tmp:
        work=pathlib.Path(tmp); cert=work/'cert.pem';key=work/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(work/'profile'))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
                    set_session(page,seed('Manual long conversation send'))
                    page.evaluate("sessionStorage.setItem('cgptLongChatLoader.lastQueuedSendAttemptAt.v1',String(Date.now()-1000))")
                    page.reload(wait_until='domcontentloaded');wait_panel(page)
                    # More than 150 conversation turns, including stale visible thinking.
                    page.evaluate('''() => {
                       const root=document.querySelector('#conversation');
                       const old=root.querySelector('[data-testid="conversation-turn-a0"]');
                       const thinking=document.createElement('span');
                       thinking.setAttribute('role','status');thinking.textContent='Thinking';old.append(thinking);
                       for(let i=0;i<160;i++){
                         const node=document.createElement('article');
                         node.setAttribute('data-testid','conversation-turn-old-'+i);
                         node.setAttribute('data-message-author-role','user');
                         node.textContent='Historical prompt '+i;root.append(node);
                       }
                       finishGeneration();
                    }''')
                    assert_equal(page.evaluate('window.sentMessages.length'),0,'no automatic send during cooldown')
                    page.locator('.cgpt-lb-next-prompt-send').first.click()
                    page.wait_for_function("window.sentMessages.length===1",timeout=12000)
                    assert_equal(page.evaluate('window.sentMessages'),['Manual long conversation send'],'Send now works in 160+ turn chat')
                    page.wait_for_timeout(1600)
                    assert_equal(page.evaluate('window.sentMessages.length'),1,'no duplicate after manual click')
                    # A new queued item must not preempt an actively generating reply.
                    active=ctx.new_page();active.goto(HOST,wait_until='domcontentloaded');wait_panel(active)
                    set_session(active,seed('Wait until idle'))
                    active.reload(wait_until='domcontentloaded');wait_panel(active)
                    active.locator('.cgpt-lb-next-prompt-send').first.click()
                    assert_equal(active.evaluate('window.sentMessages.length'),0,'Send now waits during native generation')
                    assert_equal(active.evaluate('window.nativeStopCount'),0,'Send now never presses Stop')
                    active.evaluate('finishGeneration()')
                    active.wait_for_function("window.sentMessages.length===1",timeout=12000)
                    assert_equal(active.evaluate('window.sentMessages'),['Wait until idle'],'pending manual send resumes when idle')
                    print('BROWSER_SEND_NOW_READY',flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()

if __name__=='__main__':run()
