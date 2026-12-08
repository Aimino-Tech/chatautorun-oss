"""Browser E2E: a pending queue item is reconciled only from an existing GET receipt."""
from __future__ import annotations
import http.server, threading, ssl, subprocess, tempfile, pathlib, json, time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT, HOST, FIXTURE, MAIN, launch, wait_v19_controller, set_session, assert_equal

NOW=int(time.time()*1000)
PENDING_AT=NOW-12_000
PROMPT="Old acknowledged message"
ITEM_ID="old-api-claim"
STORE_KEY="cgptLongChatLoader.backgroundQueues.v1"
INTENT_KEY="cgptLongChatLoader.pendingReceiptMode.v1"

class Handler(http.server.BaseHTTPRequestHandler):
 valid=False
 def do_GET(self):
  if self.path.startswith('/backend-api/'):
   message= PROMPT if type(self).valid else "Different user message"
   body=json.dumps({
    "conversation_id":"test-queue",
    "mapping":{"m1":{"message":{
     "id":"provider-proof-unique-001","author":{"role":"user"},
     "create_time":(PENDING_AT+5_000)/1000,
     "content":{"content_type":"text","parts":[message]}
    }}}
   }).encode()
   self.send_response(200);self.send_header("Content-Type","application/json")
  else:
   body=FIXTURE.read_bytes();self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8")
  self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
 def log_message(self,*_):pass

def run():
 with tempfile.TemporaryDirectory(prefix="oss-provider-receipt-") as tmp:
  root=pathlib.Path(tmp);cert=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(root/'profile'))
    try:
     page=ctx.pages[0];errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
     worker=ctx.service_workers[0]
     item={"id":ITEM_ID,"routeKey":HOST,"prompt":PROMPT,"source":"repeat-ui",
      "queuedAt":PENDING_AT-1000,"repeatRemaining":1,"repeatTotal":1,
      "sendPendingAt":PENDING_AT,"sendPendingRoute":HOST,"sendBaselineSignatures":[],
      "manualReviewRequired":False,"attachments":[]}
     state={"routeKey":HOST,"items":[item],"queued":True,"userPaused":False,
      "modeConfigured":True,"planAWaitSeconds":3}
     session={"schemaVersion":2,"queues":{HOST:state}}
     intent={"route":HOST,"at":NOW,"pendingAt":[PENDING_AT]}
     set_session(page,{MAIN:session,INTENT_KEY:intent})
     worker.evaluate("""async ({key,route,state,itemId,pendingAt})=>{
       const tab=(await chrome.tabs.query({url:route}))[0];
       const registry={routes:{[route]:{state,revision:72,claims:{
        [itemId]:{itemId,tabId:tab.id,token:'receipt-proof-token',claimedAt:pendingAt}
       }}}};
       await chrome.storage.local.set({[key]:registry});
     }""",{"key":STORE_KEY,"route":HOST,"state":state,"itemId":ITEM_ID,"pendingAt":PENDING_AT})
     page.reload(wait_until='domcontentloaded');wait_v19_controller(page)
     page.evaluate("fetch('/backend-api/f/conversation/test-queue').then(r=>r.json())")
     page.wait_for_function("!!document.documentElement.getAttribute('data-cgpt-lb-native-user-receipts')",timeout=12000)
     worker_state=lambda:worker.evaluate("""async ({key,route})=>{
       const x=(await chrome.storage.local.get(key))[key];const r=x.routes[route];
       return {items:r.state.items.length,claims:Object.keys(r.claims||{}).length};
     }""",{"key":STORE_KEY,"route":HOST})
     page.wait_for_timeout(1200)
     assert_equal(worker_state(),{"items":1,"claims":1},"unrelated GET hash cannot acknowledge a pending send")
     Handler.valid=True
     page.evaluate("fetch('/backend-api/f/conversation/test-queue').then(r=>r.json())")
     page.wait_for_function("""()=>{try{return JSON.parse(document.documentElement.getAttribute('data-cgpt-lb-native-user-receipts')||'{}').messages?.some(x=>x.id==='provider-proof-unique-001')}catch{return false}}""",timeout=12000)
     end=time.monotonic()+12
     result=worker_state()
     while time.monotonic()<end and result!={"items":0,"claims":0}:
      page.wait_for_timeout(200);result=worker_state()
     assert_equal(result,{"items":0,"claims":0},"exact GET hash receipt reconciles the old claim")
     assert_equal(page.evaluate("window.sentMessages.length"),0,"receipt recovery never resends")
     assert_equal(page.evaluate("Boolean(document.documentElement.getAttribute('data-cgpt-lb-root-route-receipt'))"),False,"GET receipt is separate from root route proof")
     assert_equal(errors,[],"no browser errors")
     print("BROWSER_PROVIDER_GET_RECEIPT_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
