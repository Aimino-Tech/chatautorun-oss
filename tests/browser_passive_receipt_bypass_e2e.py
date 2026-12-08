"""Regression: first-party conversation GET must verify pending sends even with
chat API trim disabled, without an extension-originated network request.

Real isolated Chromium, local TLS ChatGPT fixture, no real account or tabs.
"""
from __future__ import annotations
import http.server, json, pathlib, ssl, subprocess, tempfile, threading, time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,wait_v19_controller,assert_equal

ITEM='receipt-bypass-case'
PROMPT='Already delivered and awaiting native GET acknowledgment'
KEY='cgptLongChatLoader.backgroundQueues.v1'
PROBE_KEY='cgptLongChatLoader.pendingReceiptMode.v1'
proof={'text':'unrelated content','created_ms':0}
calls={'get':0,'post':0}

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/backend-api/f/conversation/'):
   calls['get']+=1
   mapping={'receipt-node':{'message':{
     'id':'receipt-bypass-message-12345',
     'author':{'role':'user'},'create_time':proof['created_ms']/1000,
     'content':{'content_type':'text','parts':[proof['text']]}
   }}}
   # Large ChatGPT chats can have >250 newer user turns since an old
   # pending claim; its proof must still be eligible for reconciliation.
   for i in range(260):
    mapping[f'newer-{i}']={'message':{
      'id':f'other-message-{i}','author':{'role':'user'},
      'create_time':(proof['created_ms']+20_000+i*1000)/1000,
      'content':{'content_type':'text','parts':[f'Newer unrelated message {i}']}
    }}
   body=json.dumps({'mapping':mapping}).encode()
   self.send_response(200)
   self.send_header('Content-Type','application/json; charset=utf-8')
  else:
   body=FIXTURE.read_bytes()
   self.send_response(200)
   self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Cache-Control','no-store')
  self.send_header('Content-Length',str(len(body)))
  self.end_headers();self.wfile.write(body)
 def do_POST(self):
  calls['post']+=1
  self.send_response(503);self.end_headers()
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-passive-bypass-') as td:
  d=pathlib.Path(td);crt=d/'cert.pem';key=d/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
      '-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN=chatgpt.com'],
      stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
  srv=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(crt),str(key))
  srv.socket=tls.wrap_socket(srv.socket,server_side=True)
  threading.Thread(target=srv.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(d/'profile'))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
     worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=14000)
     now=int(time.time()*1000)
     pending=now-14000
     proof['created_ms']=pending+3000
     state={'routeKey':HOST,'modeConfigured':True,'planBEnabled':True,
       'planBTestMode':False,'planBDefaultMinutes':180,
       'items':[{'id':ITEM,'prompt':PROMPT,'routeKey':HOST,'source':'repeat-ui',
         'queuedAt':now-40000,'repeatRemaining':1,'repeatTotal':1,
         'planBEnabled':True,'planBMinutes':180,'planBNextAt':now+180_000,
         'sendPendingAt':pending,'planBPendingAt':pending,
         'sendPendingRoute':HOST,'sendBaselineSignatures':[]}]}
     worker.evaluate('''async ({route,state,key})=>{
       const db=(await chrome.storage.local.get(key))[key]||{routes:{}};
       db.routes[route]={state,revision:(db.routes[route]?.revision||0)+1,
         claims:{[state.items[0].id]:{itemId:state.items[0].id,tabId:999,
           claimedAt:state.items[0].sendPendingAt,token:'old-browser-claim'}}};
       await chrome.storage.local.set({[key]:db,apiTrimEnabled:false});
     }''',{'route':HOST,'state':state,'key':KEY})
     page.reload(wait_until='domcontentloaded');wait_v19_controller(page)
     page.wait_for_function('''() => {
       const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
       return q.queues?.[location.origin+location.pathname]?.items?.[0]?.sendPendingAt>0;
     }''',timeout=12000)
     # The receipt intent must be present BEFORE the next page-load GET,
     # when MAIN is injected at document_start and content comes later.
     page.wait_for_function('''key=>{
       const data=JSON.parse(sessionStorage.getItem(key)||'{}');
       return data.route===location.origin+location.pathname;
     }''',arg=PROBE_KEY,timeout=12000)
     page.reload(wait_until='domcontentloaded');wait_v19_controller(page)
     page.wait_for_function('''() => {
       const c=document.documentElement.getAttribute('data-cgpt-lb-settings');
       try{return JSON.parse(c).apiTrimEnabled===false;}catch{return false;}
     }''',timeout=10000)
     page.evaluate('finishGeneration()')
     # A wrong hash must NEVER falsely acknowledge delivery.
     page.evaluate("async()=>{const r=await fetch('/backend-api/f/conversation/test-queue');await r.json();}")
     page.wait_for_timeout(1500)
     old=worker.evaluate('''async ({route,key})=>{
       const x=(await chrome.storage.local.get(key))[key].routes[route];
       return {items:x.state.items.length,claims:Object.keys(x.claims||{}).length};
     }''',{'route':HOST,'key':KEY})
     assert_equal(old,{'items':1,'claims':1},'wrong provider hash preserves unconfirmed claim')
     proof['text']=PROMPT
     page.evaluate("async()=>{const r=await fetch('/backend-api/f/conversation/test-queue');await r.json();}")
     page.wait_for_function('''() => {
       const data=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
       return !data.queues?.[location.origin+location.pathname]?.items?.length;
     }''',timeout=17000)
     new=worker.evaluate('''async ({route,key})=>{
       const x=(await chrome.storage.local.get(key))[key].routes[route];
       return {items:x.state.items.length,claims:Object.keys(x.claims||{}).length};
     }''',{'route':HOST,'key':KEY})
     assert_equal(new,{'items':0,'claims':0},'correct native GET proves delivery in disabled-trim mode')
     assert_equal(calls['post'],0,'receipt recovery must not submit any ChatGPT POST')
     assert_equal(calls['get'],2,'all GETs are first-party page-initiated, not automatic extension fetches')
     assert_equal(page.evaluate('window.sentMessages.length'),0,'never resend pending item')
     print('BROWSER_NATIVE_RECEIPT_BYPASS_E2E_READY',flush=True)
    finally:ctx.close()
  finally:srv.shutdown();srv.server_close()

if __name__=='__main__':run()
