"""Chromium MV3 fault injection: dropped settings callback and dropped input retry.

Patches only a temporary copied extension loaded into an isolated browser profile.
The shipped content.js remains unmodified by this test.
"""
from __future__ import annotations
import http.server, pathlib, shutil, ssl, subprocess, tempfile, threading, time
import browser_queue_e2e as base
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, wait_panel, set_session, assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*_):pass

def run():
 with tempfile.TemporaryDirectory(prefix='worker-watchdog-fault-') as root:
  d=pathlib.Path(root);cert=d/'cert.pem';key=d/'key.pem'
  ext=d/'fault_extension'
  shutil.copytree(base.SOURCE_ROOT,ext,ignore=shutil.ignore_patterns('.git','dist','tests','node_modules','__pycache__'))
  p=ext/'content.js';source=p.read_text()
  old='''        chrome.storage.local.get(null, (value) => {
          if (chrome.runtime && chrome.runtime.lastError) finish(DEFAULT_SETTINGS);
'''
  new='''        // Test fault: MV3 settings storage callback never fires.
        ((keys, callback) => { document.documentElement.setAttribute('data-test-settings-callback-dropped', 'yes'); })(null, (value) => {
          if (chrome.runtime && chrome.runtime.lastError) finish(DEFAULT_SETTINGS);
'''
  assert source.count(old)==1, 'startup settings injection anchor changed'
  source=source.replace(old,new,1)
  old='''    const timerId = window.setTimeout(() => {
      firedSynchronously = true;
'''
  new='''    // Test fault: Chrome drops every short input-preparation callback.
    const timerId = reason === "composer-input" ? 990001 : window.setTimeout(() => {
      firedSynchronously = true;
'''
  assert source.count(old)==1, 'input retry fault injection anchor changed'
  source=source.replace(old,new,1)
  p.write_text(source)
  base.ROOT=ext
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=base.launch(pw,str(d/'profile'))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     page.goto(HOST,wait_until='domcontentloaded')
     now=int(time.time()*1000)
     queue={'schemaVersion':2,'queues':{HOST:{'routeKey':HOST,'modeConfigured':True,'planBEnabled':False,'queued':True,'items':[
      {'id':f'watchdog-{i}','prompt':f'Watchdog message {i}','routeKey':HOST,
       'queuedAt':now-1000,'source':'repeat-ui','repeatRemaining':1,'repeatTotal':1}
      for i in (1,2)]}}}
     # Seed the actual authoritative worker store. In v1.8.17 the local
     # session cache cannot override a previously hydrated empty queue.
     worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=12000)
     worker.evaluate("""async ({route,state})=>{
       const key='cgptLongChatLoader.backgroundQueues.v1';
       const db=(await chrome.storage.local.get(key))[key]||{routes:{}};
       db.routes[route]={state,revision:(db.routes[route]?.revision||0)+1,claims:{}};
       await chrome.storage.local.set({[key]:db});
     }""",{'route':HOST,'state':queue['queues'][HOST]})
     set_session(page,{MAIN:queue});page.reload(wait_until='domcontentloaded')
     page.wait_for_function("document.documentElement.getAttribute('data-test-settings-callback-dropped') === 'yes'",timeout=4500)
     wait_panel(page)
     page.evaluate('finishGeneration()')
     page.wait_for_function("window.sentMessages.includes('Watchdog message 1')",timeout=19000)
     page.wait_for_function("window.sentMessages.includes('Watchdog message 2')",timeout=19000)
     assert_equal(page.evaluate('window.sentMessages'),['Watchdog message 1','Watchdog message 2'],
       'both queued messages sent despite missing startup and input callbacks')
     page.wait_for_timeout(2100)
     assert_equal(page.evaluate('window.sentMessages.length'),2,'no duplicate after fault recovery')
     print('BROWSER_WORKER_WATCHDOG_READY',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
