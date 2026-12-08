"""Chromium regression: a sidebar chat title with 'rate limit' does not stall the queue."""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading, time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_v19_controller, set_session, assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  html=FIXTURE.read_text()
  assert '</body>' in html
  html=html.replace('</body>', '<aside id="chat-history"><nav><a href="#">How to fix API rate limit errors</a></nav></aside></body>')
  data=html.encode()
  self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*_):pass

def run():
 with tempfile.TemporaryDirectory(prefix='sidebar-rate-limit-') as root:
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
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
     now=int(time.time()*1000)
     queue={'schemaVersion':2,'queues':{HOST:{'routeKey':HOST,'items':[
       {'id':'sidebar-stall','prompt':'Send after ten seconds','routeKey':HOST,'source':'repeat-ui',
        'queuedAt':now-1000,'repeatRemaining':1,'repeatTotal':1}]}}}
     set_session(page,{MAIN:queue});page.reload(wait_until='domcontentloaded');wait_v19_controller(page)
     assert 'rate limit' in page.locator('#chat-history').inner_text().lower()
     page.evaluate('finishGeneration()')
     page.wait_for_function("window.sentMessages.includes('Send after ten seconds')",timeout=17500)
     assert_equal(page.evaluate('window.sentMessages'),['Send after ten seconds'],
       'sidebar title cannot falsely block queued message')
     page.wait_for_timeout(1900)
     assert_equal(page.evaluate('window.sentMessages.length'),1,'no duplicate')
     print('BROWSER_SIDEBAR_RATE_LIMIT_READY',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
