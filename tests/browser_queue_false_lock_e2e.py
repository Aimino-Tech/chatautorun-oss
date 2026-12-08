"""End-to-end regression: stale MV3 revision is not an unrelated-tab send lock.

Headless Chromium / local TLS ChatGPT fixture only; never touches user's Chrome.
"""
from __future__ import annotations
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,wait_panel,assert_equal,assert_packaged_version,open_timing,open_diagnostics

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(body)))
  self.end_headers();self.wfile.write(body)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-false-lock-') as temp:
  tmp=pathlib.Path(temp);cert=tmp/'cert.pem';key=tmp/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
    '-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],
    check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(tmp/'isolated-profile'))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     page.goto(HOST,wait_until='domcontentloaded');panel=wait_panel(page)
     assert_packaged_version(browser)
     open_timing(panel)
     page.evaluate('finishGeneration()')
     panel.locator('.cgpt-lb-planb-default-minutes').fill('180')
     panel.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     panel.locator('.cgpt-lb-new-message').click()
     panel.locator('.cgpt-lb-loop-prompt').fill('Send despite a benign background revision change')
     panel.locator('.cgpt-lb-loop-add').click()
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     keyname='cgptLongChatLoader.backgroundQueues.v1'
     page.wait_for_function("""() => {
       const raw=sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2');
       return JSON.parse(raw||'{}').queues?.[location.origin+location.pathname]?.items?.length===1;
     }""")
     # Ensure the queued message has been committed to MV3 storage.
     page.wait_for_timeout(450)
     before=worker.evaluate("""async ({key,route}) => {
       const reg=(await chrome.storage.local.get(key))[key];
       return reg.routes[route].revision;
     }""",{'key':keyname,'route':HOST})
     # Simulate another tab benignly changing *only* a top-level setting.
     worker.evaluate("""async ({key,route}) => {
       const reg=(await chrome.storage.local.get(key))[key];
       reg.routes[route].state.planBTestMode=true;
       reg.routes[route].revision+=1;
       await chrome.storage.local.set({[key]:reg});
     }""",{'key':keyname,'route':HOST})
     # The visible tab still has the old revision when it changes the
     # per-message minutes. A snapshot-only implementation deadlocks here.
     interval=panel.locator('.cgpt-lb-planb-item-minutes').first
     interval.fill('17');interval.press('Tab')
     page.wait_for_function("""() => {
       const el=document.querySelector('.cgpt-lb-planb-item-minutes');
       return el && el.value==='17';
     }""")
     # Wait until worker receives the rebased update.
     page.wait_for_function("""() =>
       !document.querySelector('.cgpt-lb-next-queue-status')?.textContent.includes('Synchronisierung fehlgeschlagen')
     """)
     # Enqueue and hydration are asynchronous. Wait for the actual worker
     # state instead of asserting on a snapshot taken mid-sync.
     for _ in range(40):
      worker_state=worker.evaluate("""async ({key,route}) => {
        const reg=(await chrome.storage.local.get(key))[key];
        return reg.routes[route].state;
      }""",{'key':keyname,'route':HOST})
      if worker_state['items'][0]['planBMinutes']==17:break
      page.wait_for_timeout(250)
     assert_equal(worker_state['planBTestMode'],True,'concurrent timer-mode change preserved')
     assert_equal(worker_state['items'][0]['planBMinutes'],17,'edited timer accepted despite stale revision')
     assert_equal(len(browser.pages),1,'no duplicate Chrome tabs created')
     panel.locator('.cgpt-lb-next-prompt-send').first.click()
     page.wait_for_function('window.sentMessages.length===1',timeout=17000)
     assert_equal(page.evaluate('window.sentMessages'),
       ['Send despite a benign background revision change'],
       'Send now actually dispatches through native ChatGPT UI')
     page.wait_for_timeout(1700)
     assert_equal(page.evaluate('window.sentMessages.length'),1,'no duplicate send')
     status=panel.locator('.cgpt-lb-next-queue-status')
     if status.count():
      assert 'Queue in anderem Tab gesperrt' not in status.inner_text(), 'false other-tab lock must disappear'
     print('BROWSER_QUEUE_FALSE_LOCK_E2E_READY',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
