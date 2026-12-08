"""Actual Chrome: queue a due prompt in chat A, move to tab B, ensure A sends unfocused."""
from __future__ import annotations
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE,PORT,HOST,launch,wait_panel,assert_equal
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-hidden-tab-e2e-') as work:
  path=pathlib.Path(work);cert=path/'cert.pem';key=path/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(path/'profile'))
    try:
     a=ctx.pages[0] if ctx.pages else ctx.new_page();a.goto(HOST,wait_until='domcontentloaded');wait_panel(a)
     a.evaluate('finishGeneration()')
     a.locator('.cgpt-lb-unit-seconds').click()
     a.locator('.cgpt-lb-planb-default-minutes').fill('4');a.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     a.locator('.cgpt-lb-new-message').click();a.locator('.cgpt-lb-loop-prompt').fill('Background unfocused unique prompt')
     a.locator('.cgpt-lb-loop-count').fill('1');a.locator('.cgpt-lb-loop-add').click()
     assert_equal(a.evaluate('document.visibilityState'),'visible','A initially focused')
     b=ctx.new_page();b.goto(HOST.replace('/c/test-queue','/c/other-background-focus'),wait_until='domcontentloaded');wait_panel(b);b.bring_to_front()
     b.wait_for_timeout(400)
     assert_equal(a.evaluate('document.visibilityState'),'hidden','A really unfocused')
     import time
     until=time.monotonic()+25
     while time.monotonic()<until and not a.evaluate("window.sentMessages.includes('Background unfocused unique prompt')"):
      b.wait_for_timeout(350)
     assert a.evaluate("window.sentMessages.includes('Background unfocused unique prompt')"), 'hidden A did not send before deadline'
     assert_equal(a.evaluate('window.sentMessages'),['Background unfocused unique prompt'],'native sender executed in hidden A')
     assert_equal(b.evaluate('window.sentMessages.length'),0,'B never receives A prompt')
     print('BACKGROUND_UNFOCUSED_E2E_READY',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
