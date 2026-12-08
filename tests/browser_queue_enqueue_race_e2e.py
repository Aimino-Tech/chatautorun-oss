"""Real Chromium fixture: adding queue entries in two same-route tabs must never be lost."""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE,HOST,PORT,launch,wait_v19_controller,queue_v19_native,assert_equal,MAIN

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  content=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(content)));self.end_headers();self.wfile.write(content)
 def log_message(self,*args):pass

def add(page,text):
  queue_v19_native(page,text)
  return "captured"

def queue(page):
  return page.evaluate('''() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.map(item=>item.prompt)||[]''')

def run():
 with tempfile.TemporaryDirectory(prefix='queue-enqueue-race-') as temp:
  root=pathlib.Path(temp);crt=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  sslctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);sslctx.load_cert_chain(str(crt),str(key));server.socket=sslctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(root/'profile'))
    try:
     a=ctx.pages[0] if ctx.pages else ctx.new_page();a.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(a)
     b=ctx.new_page();b.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(b)
     # Fixture starts with an active generation; do not authorize dispatch.
     print('STATUS initial',queue(a),queue(b),flush=True)
     print('A add',add(a,'Enqueue from tab A'),flush=True)
     print('IMMEDIATELY A',queue(a),'B',queue(b),flush=True)
     b.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===1",timeout=10000)
     assert_equal(queue(b),['Enqueue from tab A'],'peer receives first addition without reload')
     a.wait_for_timeout(1600)
     print('AFTER A 1600 A',queue(a),'B',queue(b),flush=True)
     print('B add',add(b,'Enqueue from tab B'),flush=True)
     print('IMMEDIATELY B A',queue(a),'B',queue(b),flush=True)
     a.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===2",timeout=10000)
     assert_equal(queue(a),['Enqueue from tab A','Enqueue from tab B'],'peer receives second addition without reload')
     b.wait_for_timeout(2600)
     print('AFTER B 2600 A',queue(a),'B',queue(b),flush=True)
     print('A add 2',add(a,'Second enqueue from tab A'),flush=True)
     print('A add 3 immediately',add(a,'Third enqueue from tab A'),flush=True)
     b.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===4",timeout=10000)
     assert_equal(queue(b),['Enqueue from tab A','Enqueue from tab B','Second enqueue from tab A','Third enqueue from tab A'],'peer displays all additions without reload')
     a.wait_for_timeout(2800)
     worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=10000)
     canonical=worker.evaluate('''async (route) => {const registry=(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'];return registry.routes[route].state.items.map(item=>item.prompt);}''',HOST)
     print('RESULT A',queue(a),'B',queue(b),'WORKER',canonical,flush=True)
     assert_equal(a.evaluate('window.sentMessages.length'),0,'queueing must not cause auto-send')
     expected={'Enqueue from tab A','Enqueue from tab B','Second enqueue from tab A','Third enqueue from tab A'}
     assert_equal(set(canonical),expected,'all queued messages retained by worker')
     a.reload(wait_until='domcontentloaded');wait_v19_controller(a)
     assert_equal(set(queue(a)),expected,'all queued messages survive reload')
     cold_route=HOST.replace('/c/test-queue','/c/just-opened')
     cold=ctx.new_page();cold.goto(cold_route,wait_until='domcontentloaded')
     wait_v19_controller(cold)
     add(cold,'Add immediately after opening chat')
     cold.wait_for_timeout(1200)
     cold_worker=worker.evaluate('''async (route) => {const data=(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'];return data.routes[route].state.items.map(x=>x.prompt)}''',cold_route)
     assert_equal(cold_worker,['Add immediately after opening chat'],'new conversation Add survives worker initialization')
     cold.reload(wait_until='domcontentloaded');wait_v19_controller(cold)
     assert_equal(queue(cold),['Add immediately after opening chat'],'immediate Add survives cold-page reload')
     print('BROWSER_QUEUE_ENQUEUE_RACE_E2E_READY',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
