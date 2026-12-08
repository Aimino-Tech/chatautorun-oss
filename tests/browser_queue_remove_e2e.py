"""Chromium regression: remove survives route switch, reload and stale handoff."""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, launch, wait_panel, assert_equal
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*_):pass

def run():
 with tempfile.TemporaryDirectory(prefix='queue-remove-crosschat-') as tmp:
  d=pathlib.Path(tmp);cert=d/'cert.pem';key=d/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    context=launch(pw,str(d/'profile'))
    try:
     page=context.pages[0] if context.pages else context.new_page()
     errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
     page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
     page.evaluate('''() => {
       finishGeneration();
       const a=location.origin+location.pathname,b=location.origin+'/c/other',c=location.origin+'/c/independent';
       window.__routes={a,b,c};
       const entry=(id,prompt,routeKey)=>({id,prompt,routeKey,source:'repeat-ui',
         queuedAt:Date.now(),repeatRemaining:1,repeatTotal:1});
       const copied=entry('copied-guid','Remove carried-over prompt',a);
       sessionStorage.setItem('cgptLongChatLoader.nextPromptQueues.v2',JSON.stringify({schemaVersion:2,queues:{
         [a]:{routeKey:a,items:[copied,entry('keep','Keep original',a)]},
         [b]:{routeKey:b,items:[{...copied,routeKey:b}]},
         [c]:{routeKey:c,items:[entry('independent','Remove carried-over prompt',c)]}
       }}));
       sessionStorage.setItem('cgptLongChatLoader.recovery.v1',JSON.stringify({
         type:'max-length',phase:'handoff-confirm',oldRoute:a,targetRoute:b,savedItems:[copied]
       }));
     }''')
     page.reload(wait_until='domcontentloaded');wait_panel(page)
     page.locator('.cgpt-lb-next-prompt-remove').first.click()
     state=page.evaluate('''() => {
       const queues=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues;
       const {a,b,c}=window.__routes||{};
       const keys=Object.keys(queues);const src=keys.find(k=>k.endsWith('/c/test-queue'));
       const dst=keys.find(k=>k.endsWith('/c/other'));
       const independent=keys.find(k=>k.endsWith('/c/independent'));
       return {src:queues[src]?.items?.map(x=>x.id)||[],dst:queues[dst]?.items?.map(x=>x.id)||[],
         independent:queues[independent]?.items?.map(x=>x.id)||[],
         ledger:JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).removedItems||[],
         recovery:JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')).savedItems};
     }''')
     assert_equal(state['src'],['keep'],'source has only remaining message')
     assert_equal(state['dst'],[],'handoff copy removed from other chat')
     assert_equal(state['independent'],['independent'],'separate identical-text item untouched')
     assert_equal(len(state['ledger']),1,'deletion checkpoint saved')
     assert_equal(state['recovery'],[],'recovery checkpoint cannot re-add removed item')
     page.reload(wait_until='domcontentloaded');wait_panel(page)
     assert_equal(page.locator('.cgpt-lb-next-prompt-row').count(),1,'Remove survives reload')
     page.evaluate("history.pushState({},'','/c/other');dispatchEvent(new PopStateEvent('popstate'))")
     page.wait_for_timeout(300)
     assert_equal(page.locator('.cgpt-lb-next-prompt-row').count(),0,'removed handoff copy absent in other chat')
     page.evaluate("history.pushState({},'','/c/independent');dispatchEvent(new PopStateEvent('popstate'))")
     page.wait_for_timeout(300)
     assert_equal(page.locator('.cgpt-lb-next-prompt-row').count(),1,'independently queued duplicate remains')
     assert_equal(errors,[],'no unexpected page errors')
     print('BROWSER_QUEUE_REMOVE_READY',flush=True)
    finally:context.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
