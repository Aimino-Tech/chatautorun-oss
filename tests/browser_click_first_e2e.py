"""Click-first: unconfirmed native sends never deadlock manual or timed repeats.
Isolated Chromium + TLS fixture only. No actual ChatGPT account or requests.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,FIXTURE,launch,wait_panel,assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-click-first-') as td:
  root=pathlib.Path(td);cert=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  sslctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);sslctx.load_cert_chain(str(cert),str(key));server.socket=sslctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'profile'))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     page.goto(HOST,wait_until='domcontentloaded');panel=wait_panel(page)
     page.evaluate('finishGeneration()')
     panel.locator('.cgpt-lb-planb-default-minutes').fill('30')
     panel.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     page.evaluate('window.__ignoreNativeSend=true')
     panel.locator('.cgpt-lb-new-message').click();panel.locator('.cgpt-lb-loop-prompt').fill('Repeat despite missing receipt')
     panel.locator('.cgpt-lb-loop-count').fill('3');panel.locator('.cgpt-lb-loop-add').click()
     for attempt in range(1,4):
      panel.locator('.cgpt-lb-next-prompt-send').first.click()
      page.wait_for_function('(count)=>window.__nativeSubmitAttempts>=count',arg=attempt,timeout=15000)
      page.wait_for_function('''(count)=>{const x=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');const items=x.queues?.[location.origin+location.pathname]?.items||[];return count===3 ? items.length===0 : items[0]?.repeatRemaining===3-count && !items[0]?.sendPendingAt;}''',arg=attempt,timeout=15000)
      assert_equal(page.evaluate('window.sentMessages'),[],f'ignored send attempt {attempt} not provider ACK')
      print('CLICK_ATTEMPT',attempt,'native clicks observed; no receipt',flush=True)
     # A genuinely due Plan B must also attempt native click without any receipt.
     page.evaluate('window.__ignoreNativeSend=false')
     panel.locator('.cgpt-lb-unit-seconds').click()
     panel.locator('.cgpt-lb-planb-default-minutes').fill('2')
     panel.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     panel.locator('.cgpt-lb-new-message').click();panel.locator('.cgpt-lb-loop-prompt').fill('Timed delivery despite prior ambiguous')
     panel.locator('.cgpt-lb-loop-count').fill('1');panel.locator('.cgpt-lb-loop-add').click()
     page.wait_for_function('window.sentMessages.includes("Timed delivery despite prior ambiguous")',timeout=27000)
     print('BROWSER_CLICK_FIRST_E2E_PASS',page.evaluate('window.__nativeSubmitAttempts'),flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
