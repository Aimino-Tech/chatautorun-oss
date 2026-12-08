"""Two same-route tabs: remote completion must not strand a stale queue edit.
Runs only against an isolated local TLS fixture, never the real ChatGPT site.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,wait_panel,assert_equal,assert_packaged_version,open_timing,open_diagnostics

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)))
  self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-two-tab-conflict-') as td:
  root=pathlib.Path(td);cert=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(str(cert),str(key));server.socket=ctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'profile'))
    try:
     a=browser.pages[0] if browser.pages else browser.new_page()
     a.goto(HOST,wait_until='domcontentloaded');ap=wait_panel(a);a.evaluate('finishGeneration()')
     assert_packaged_version(browser)
     open_timing(ap)
     ap.locator('.cgpt-lb-planb-default-minutes').fill('180')
     ap.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     ap.locator('.cgpt-lb-new-message').click()
     ap.locator('.cgpt-lb-loop-prompt').fill('Old item completed in another tab')
     ap.locator('.cgpt-lb-loop-add').click()
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     a.wait_for_timeout(1100)
     b=browser.new_page();b.goto(HOST,wait_until='domcontentloaded');bp=wait_panel(b)
     b.evaluate('finishGeneration()')
     open_timing(bp)
     b.wait_for_function('document.querySelectorAll(".cgpt-lb-next-prompt-row").length===1',timeout=9000)
     # Simulate a completed native send from tab A racing with tab B's stale
     # local settings write. Do not publish a cross-tab deletion marker here:
     # the race must be recovered by the MV3 queue coordinator itself.
     worker.evaluate('''async route=>{const key='cgptLongChatLoader.backgroundQueues.v1';const reg=(await chrome.storage.local.get(key))[key];const r=reg.routes[route];const id=r.state.items[0].id;r.state.items=[];r.state.queued=false;r.completedItemIds=[...(r.completedItemIds||[]),id];r.revision++;await chrome.storage.local.set({[key]:reg});}''',HOST)
     bp.locator('.cgpt-lb-planb-default-minutes').fill('17')
     bp.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     b.wait_for_function('''() => {const raw=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');return raw.queues?.[location.origin+location.pathname]?.items?.length===0 && Number(raw.queues?.[location.origin+location.pathname]?.planBDefaultMinutes)===17;}''',timeout=18000)
     assert_equal(bp.locator('.cgpt-lb-next-prompt-row').count(),0,'stale consumed item never resurrected')
     assert 'Abgleich läuft' not in bp.locator('.cgpt-lb-next-queue-status').inner_text() if bp.locator('.cgpt-lb-next-queue-status').count() else True
     print('CONFLICT RESOLVED',flush=True)
     bp.locator('.cgpt-lb-new-message').click()
     bp.locator('.cgpt-lb-loop-prompt').fill('New work after reconciliation')
     bp.locator('.cgpt-lb-loop-add').click()
     b.wait_for_timeout(1300)
     bp.locator('.cgpt-lb-next-prompt-send').first.click()
     b.wait_for_function('window.sentMessages.includes("New work after reconciliation")',timeout=16000)
     assert_equal(b.evaluate('window.sentMessages'),['New work after reconciliation'],'native Send now restored')
     # Top-level Plan B means all messages; a deliberate per-item opt-out
     # must be explained and can be reset by re-enabling global Plan B.
     bp.locator('.cgpt-lb-new-message').click()
     bp.locator('.cgpt-lb-loop-prompt').fill('Per-item Plan B toggle check')
     bp.locator('.cgpt-lb-loop-add').click()
     b.wait_for_timeout(600)
     bp.locator('.cgpt-lb-planb-item-toggle').first.uncheck()
     assert 'Pausiert' in bp.locator('.cgpt-lb-item-countdown').first.inner_text()
     bp.locator('.cgpt-lb-plana-toggle').check()
     bp.locator('.cgpt-lb-planb-toggle').check()
     assert_equal(bp.locator('.cgpt-lb-planb-item-toggle').first.is_checked(),True,
       'explicit global Plan B enables all queued messages again')
     print('TWO_TAB_CONFLICT_RECOVERY_PASS',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
