"""Real Chromium regression: new Add followed immediately by Send now."""
from __future__ import annotations
import http.server,pathlib,ssl,subprocess,tempfile,threading,json
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,wait_panel,assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=FIXTURE.read_bytes();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
 def log_message(self,*args):pass

def snapshot(page,worker):
 route=HOST
 local=page.evaluate('''() => ({status:document.querySelector('.cgpt-lb-next-queue-status')?.textContent,
  queue:JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.map(x=>({prompt:x.prompt,manual:x.manualSendRequestedAt,pending:x.sendPendingAt})),
  pendingAdds:sessionStorage.getItem('cgptLongChatLoader.pendingQueueAdds.v1'),sent:window.sentMessages})''')
 mv3=worker.evaluate('''async (route) => {const x=(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'];return x.routes?.[route]?.state.items.map(v=>({prompt:v.prompt,manual:v.manualSendRequestedAt,pending:v.sendPendingAt}))}''',route)
 return {'tab':local,'worker':mv3}

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-send-now-immediate-') as td:
  root=pathlib.Path(td);crt=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(str(crt),str(key));server.socket=ctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'profile'))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page();page.goto(HOST,wait_until='domcontentloaded');panel=wait_panel(page)
     page.evaluate('finishGeneration()')
     panel.locator('.cgpt-lb-planb-default-minutes').fill('180');panel.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     panel.locator('.cgpt-lb-new-message').click();panel.locator('.cgpt-lb-loop-prompt').fill('First scheduled item')
     panel.locator('.cgpt-lb-loop-add').click()
     panel.locator('.cgpt-lb-new-message').click();panel.locator('.cgpt-lb-loop-prompt').fill('Send second queued item now')
     panel.locator('.cgpt-lb-loop-add').click()
     page.wait_for_timeout(1500)
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     worker.evaluate('''async route => {const key='cgptLongChatLoader.backgroundQueues.v1';const record=(await chrome.storage.local.get(key))[key];record.routes[route].revision+=1;record.routes[route].state.planBTestMode=true;await chrome.storage.local.set({[key]:record});}''', HOST)
     panel.locator('.cgpt-lb-next-prompt-send').nth(1).click()
     panel.locator('.cgpt-lb-next-prompt-send').first.click() # same physical request before native ACK
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     print('AFTER_CLICK',snapshot(page,worker),flush=True)
     page.wait_for_timeout(6200)
     print('AFTER_6200',snapshot(page,worker),flush=True)
     assert_equal(page.evaluate('window.sentMessages'),['Send second queued item now'], 'immediate Send now must actually dispatch')
     page.wait_for_timeout(1800)
     assert_equal(len(page.evaluate('window.sentMessages')),1,'never duplicate send')
     print('BROWSER_SEND_NOW_STALE_REORDER_E2E_READY',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
