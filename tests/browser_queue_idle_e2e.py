"""Browser regression: fire the next queued prompt after generation and thinking end.

Loads the unpacked extension into an isolated Chromium profile and runs a local
HTTPS ChatGPT-shaped fixture. Never connects to an authenticated ChatGPT account.
"""
from __future__ import annotations
import http.server
import json
import pathlib
import ssl
import subprocess
import tempfile
import threading
import time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_panel, set_session, assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers();self.wfile.write(data)
    def log_message(self,*args):pass

def run():
    with tempfile.TemporaryDirectory(prefix='chatgpt-idle-queue-browser-') as tmp:
        root=pathlib.Path(tmp);cert=root/'cert.pem';key=root/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
                        '-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],
                       check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(root/'profile'))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
                    now=int(time.time()*1000)
                    queue={'schemaVersion':2,'queues':{HOST:{'routeKey':HOST,'items':[
                        {'id':'first','routeKey':HOST,'prompt':'First automatically','source':'repeat-ui',
                         'queuedAt':now-10000,'repeatRemaining':1,'repeatTotal':1},
                        {'id':'second','routeKey':HOST,'prompt':'Second automatically','source':'repeat-ui',
                         'queuedAt':now-10000,'repeatRemaining':1,'repeatTotal':1}
                    ]}}}
                    set_session(page,{MAIN:queue});page.reload(wait_until='domcontentloaded');wait_panel(page)
                    assert_equal(page.evaluate('window.sentMessages'),[], 'no send during active native response')
                    # Historical thinking and busy metadata must not keep blocking a
                    # queue once the current response is actually finished.
                    page.evaluate('''() => {
                      const history=document.querySelector('#conversation-turn-not-present') ||
                        document.querySelector('[data-testid="conversation-turn-a0"]');
                      const stale=document.createElement('span');
                      stale.setAttribute('role','status');
                      stale.setAttribute('data-testid','thinking-indicator');
                      stale.textContent='Thinking';history.append(stale);
                      const oldBusy=document.createElement('span');oldBusy.setAttribute('aria-busy','true');
                      history.append(oldBusy);
                      finishGeneration();
                      // A new completed final turn follows the earlier, now
                      // historical thinking/busy metadata.
                      const finalTurn=document.createElement('article');
                      finalTurn.setAttribute('data-testid','conversation-turn-a-current');
                      finalTurn.setAttribute('data-message-author-role','assistant');
                      finalTurn.textContent='Finished answer';
                      document.querySelector('#conversation').append(finalTurn);
                    }''')
                    page.wait_for_function('window.sentMessages.length===1',timeout=17000)
                    assert_equal(page.evaluate('window.sentMessages'),['First automatically'],
                                 'first prompt fires despite stale indicators')
                    # A genuinely active new thinking status must block the next send.
                    page.evaluate('''() => {
                      const article=document.createElement('article');
                      article.setAttribute('data-testid','conversation-turn-a-latest');
                      article.setAttribute('data-message-author-role','assistant');
                      const status=document.createElement('span');
                      status.id='new-thinking';status.setAttribute('role','status');
                      status.textContent='Thinking';article.append(status);
                      document.querySelector('#conversation').append(article);
                    }''')
                    # The automatic 10s cooldown is intentionally not bypassed.
                    page.wait_for_timeout(13000)
                    assert_equal(page.evaluate('window.sentMessages.length'),1,
                                 'second queued prompt never sends while thinking')
                    page.evaluate('''() => {
                      document.getElementById('new-thinking').remove();
                      const answer=document.createElement('div');answer.textContent='Answer complete';
                      document.querySelector('[data-testid="conversation-turn-a-latest"]').append(answer);
                    }''')
                    page.wait_for_function('window.sentMessages.length===2',timeout=16000)
                    assert_equal(page.evaluate('window.sentMessages'),
                                 ['First automatically','Second automatically'],
                                 'next queued prompt fires when new thinking ends')
                    page.wait_for_timeout(2300)
                    assert_equal(page.evaluate('window.sentMessages.length'),2,'no duplicate send')
                    print('BROWSER_QUEUE_IDLE_READY',flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()

if __name__=='__main__':run()
