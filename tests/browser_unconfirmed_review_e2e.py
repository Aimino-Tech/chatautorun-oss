"""Regression: Plan B ambiguous native send -> explicit review -> Send now -> ACK.
Uses isolated Chromium and local TLS ChatGPT fixture. Never interacts with real ChatGPT.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading,time,sys
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,assert_equal,wait_v19_controller,assert_packaged_version,queue_v19_native

def queue(page):
 return page.evaluate('''() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.map(x=>({prompt:x.prompt,pending:x.sendPendingAt,bpending:x.planBPendingAt,manual:x.manualSendRequestedAt}))||[]''')

def worker_queue(worker):
 return worker.evaluate('''async route=>{const x=(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'];const r=x.routes[route];return {items:r.state.items.map(z=>({prompt:z.prompt,pending:z.sendPendingAt,bpending:z.planBPendingAt,manual:z.manualSendRequestedAt})),claims:r.claims}}''',HOST)

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  content=FIXTURE.read_bytes();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(content)));self.end_headers();self.wfile.write(content)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-review-recovery-') as td:
  root=pathlib.Path(td);crt=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(str(crt),str(key));server.socket=ctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'isolated-profile'))
    try:
     # This regression covers the *opt-in verified* receipt policy. The default
     # click-first policy intentionally advances on the native click, so it must
     # be covered by separate aggressive Plan B tests instead.
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     worker.evaluate('async()=>chrome.storage.local.set({queueDeliveryPolicy:"verified"})')
     page=browser.pages[0] if browser.pages else browser.new_page();page.goto(HOST,wait_until='domcontentloaded')
     wait_v19_controller(page);assert_packaged_version(browser)
     dialogs=[];errors=[]
     page.on("dialog",lambda d:(dialogs.append(d.message),d.dismiss()))
     page.on("pageerror",lambda e:errors.append(str(e)))
     page.locator("#tr-native-capture").wait_for()
     page.evaluate('finishGeneration()')
     timed='--timed-plan-b' in sys.argv
     page.locator("#tr-v19-settings-launcher").click()
     frame=page.frame_locator("#tr-v19-settings-panel iframe")
     frame.locator("#v19Mode").select_option("interval" if timed else "reply")
     frame.locator("#v19Unit").select_option("1")
     frame.locator("#v19Duration").fill("2" if timed else "180")
     frame.locator("#v19Apply").click()
     if timed:frame.locator(".tr-local-confirm-accept").click()
     frame.locator("#v19TimingHint").get_by_text("Applied",exact=False).wait_for()
     frame.locator("#prMinimize").click()
     page.evaluate('window.__ignoreNativeSend=true')
     queue_v19_native(page,'Previously ignored native send')
     root=page.locator("#tr-inline-composer-queue")
     if not root.locator(".tr-v19-row").count():root.locator(".tr-v19-expand").click()
     if not timed:root.locator(".tr-v19-send").first.click()
     page.wait_for_function('window.__nativeSubmitAttempts>=1',timeout=17000)
     assert_equal(page.evaluate('window.sentMessages'),[],'ignored native click did not send')
     review=root.locator(".tr-v19-remove").first
     page.wait_for_function("""()=>{const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname];return q?.items?.[0]?.sendPendingAt||q?.items?.[0]?.planBPendingAt}""",timeout=7000)
     print('AMBIGUOUS',queue(page),worker_queue(worker),flush=True)
     assert_equal(review.is_disabled(),True,'review disabled while native confirmation still in flight')
     page.wait_for_function("""()=>{const b=document.querySelector('#tr-inline-composer-queue .tr-v19-remove');return b&&!b.disabled}""",timeout=25000)
     if '--reload-before-review' in sys.argv:
      page.reload(wait_until='domcontentloaded');wait_v19_controller(page)
      assert_equal(page.evaluate('window.sentMessages.length'),0,'reload cannot treat uncertain click as a sent message')
      review.wait_for();assert_equal(review.is_enabled(),True,'reloaded ambiguous send shows enabled explicit review')
     if '--reset' in sys.argv:
      # Review must be accessible even while the message list is collapsed.
      if root.locator(".tr-v19-head-count").get_attribute("aria-expanded")=="true":
       root.locator(".tr-v19-head-count").click()
      reset=root.locator(".tr-v19-review-reset")
      assert_equal(reset.is_visible(),True,"reset visible in collapsed queue")
      reset.click();page.locator(".tr-local-confirm-cancel").click()
      assert_equal(len(queue(page)),1,"cancelled reset preserves item")
      reset.click();page.locator(".tr-local-confirm-accept").click()
      page.wait_for_function("""()=>{const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname];return q?.userPaused&&q.items.length===1&&!q.items[0].sendPendingAt&&!q.items[0].planBPendingAt}""",timeout=12000)
      assert_equal(queue(page)[0]["prompt"],"Previously ignored native send","reset preserves prompt")
      page.evaluate("window.__ignoreNativeSend=false")
      root.locator(".tr-v19-pause").click()
      if root.locator(".tr-v19-head-count").get_attribute("aria-expanded")!="true":
       root.locator(".tr-v19-head-count").click()
      root.locator(".tr-v19-send").first.click()
      page.wait_for_function("window.sentMessages.length===1",timeout=30000)
      assert_equal(page.evaluate("window.sentMessages[0]"),"Previously ignored native send","reset permits real native Send")
      print("BROWSER_UNCONFIRMED_RESET_E2E_PASS",flush=True)
      return
     review.click()
     page.locator('.tr-local-confirm-cancel').click()
     assert_equal(len(queue(page)),1,'cancel preserves uncertain item')
     review.click()
     page.locator('.tr-local-confirm-accept').click()
     assert_equal(dialogs,[],'no native browser confirmation')
     page.wait_for_function("""() => {
      const st=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
      return !st.queues?.[location.origin+location.pathname]?.items?.length;
     }""",timeout=10000)
     page.evaluate('window.__ignoreNativeSend=false')
     page.wait_for_timeout(1500)
     assert_equal(page.evaluate('window.sentMessages.length'),0,'discard never auto-resends')
     page.reload(wait_until='domcontentloaded');wait_v19_controller(page)
     assert_equal(page.evaluate('window.sentMessages.length'),0,'discarded item never reappears after reload')
     assert_equal(queue(page),[],'no durable item after reload')
     assert_equal(errors,[],'no uncaught page errors')
     print('BROWSER_UNCONFIRMED_REVIEW_E2E_PASS',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
