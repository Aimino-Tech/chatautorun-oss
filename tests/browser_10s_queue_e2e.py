"""Real Chromium/MV3 regression for a 10-second queued-send minimum gap.

Uses an isolated local HTTPS fixture, never an authenticated ChatGPT account.
"""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading, time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_panel, set_session, assert_equal
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes();self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers();self.wfile.write(data)
    def log_message(self,*_):pass

def run():
    with tempfile.TemporaryDirectory(prefix='ten-second-queue-') as root:
        d=pathlib.Path(root);cert=d/'cert.pem';key=d/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
                        '-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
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
                    now=int(time.time()*1000)
                    queue={'schemaVersion':2,'queues':{HOST:{'routeKey':HOST,'items':[
                        {'id':f'msg{i}','routeKey':HOST,'prompt':f'Automated follow-up {i}',
                         'source':'repeat-ui','queuedAt':now-1000,'repeatRemaining':1,'repeatTotal':1}
                        for i in (1,2)]}}}
                    set_session(page,{MAIN:queue});page.reload(wait_until='domcontentloaded');wait_panel(page)
                    page.evaluate('''() => {
                      finishGeneration();
                      window.__sendTimes=[];
                      document.querySelector('#native-form').addEventListener('submit',()=>{
                        const text=document.querySelector('#prompt-textarea').textContent.trim();
                        if(text.startsWith('Automated follow-up'))window.__sendTimes.push(Date.now());
                      },true);
                    }''')
                    page.wait_for_function('window.sentMessages.length===1',timeout=16000)
                    assert_equal(page.evaluate('window.sentMessages'),['Automated follow-up 1'],
                                 'first queued prompt sends after stable idle')
                    page.wait_for_timeout(9200)
                    assert_equal(page.evaluate('window.sentMessages.length'),1,
                                 'second queued prompt cannot send before ten seconds')
                    page.wait_for_function('window.sentMessages.length===2',timeout=7200)
                    assert_equal(page.evaluate('window.sentMessages'),
                                 ['Automated follow-up 1','Automated follow-up 2'],
                                 'second queued prompt fires without manual intervention')
                    gap=page.evaluate('window.__sendTimes[1]-window.__sendTimes[0]')
                    assert gap>=10000, f'interval shorter than ten seconds: {gap}ms'
                    assert gap<=15000, f'worker still stalled after ten seconds: {gap}ms'
                    print('PASS 10-second gap measured',gap,'ms',flush=True)
                    page.wait_for_timeout(2000)
                    assert_equal(page.evaluate('window.sentMessages.length'),2,'no duplicate sends')
                    print('BROWSER_10S_QUEUE_READY',flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
