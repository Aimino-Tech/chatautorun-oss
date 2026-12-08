"""Compact queue UX: two scheduled messages fit one screen; settings still work."""
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,assert_equal,assert_packaged_version,wait_v19_controller,queue_v19_native,get_queue

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-compact-queue-') as td:
  root=pathlib.Path(td);cert=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'profile'))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     page.set_viewport_size({'width':1100,'height':800})
     page.goto(HOST,wait_until='domcontentloaded');assert_packaged_version(browser);wait_v19_controller(page)
     queue=page.locator('#tr-inline-composer-queue')
     assert_equal(queue.count(),0,'empty queue invisible')
     for i in range(2):queue_v19_native(page,'Compact message '+str(i+1))
     queue.locator('.tr-v19-pause').click()
     if not queue.locator('.tr-v19-row').count():queue.locator('.tr-v19-expand').click()
     assert_equal(queue.locator('.tr-v19-row').count(),2,'both captured messages visible after expand')
     field=queue.locator('.tr-v19-count').nth(1)
     field.fill('10');field.press('Enter')
     def state():return get_queue(page)['queues'][HOST]
     page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[1].repeatRemaining===10")
     assert_equal(field.input_value(),'10','repeat 10 remains editable')
     assert_equal(queue.locator('textarea').count(),0,'no second editor')
     metrics=queue.evaluate("""el=>{const r=el.getBoundingClientRect(),f=document.querySelector('#native-form').getBoundingClientRect(),list=el.querySelector('.tr-v19-list');return {width:r.width,height:r.height,formWidth:f.width,left:r.left,formLeft:f.left,overflow:list.scrollWidth>list.clientWidth+2,rows:[...list.querySelectorAll('.tr-v19-row')].map(x=>x.getBoundingClientRect().height)}}""")
     print('COMPACT_METRICS',metrics,flush=True)
     assert abs(metrics['width']-metrics['formWidth'])<=2 and abs(metrics['left']-metrics['formLeft'])<=2,metrics
     assert metrics['height']<=310 and not metrics['overflow'],metrics
     assert all(32<=h<=120 for h in metrics['rows']),metrics
     assert_equal(queue.count(),1,'single queue')
     queue.locator('.tr-v19-expand').click()
     assert_equal(queue.locator('.tr-v19-row').count(),0,'collapse hides list')
     assert_equal(len(state()['items']),2,'collapse preserves both messages')
     queue.locator('.tr-v19-expand').click()
     assert_equal(queue.locator('.tr-v19-row').count(),2,'expand restores list')
     queue.locator('.tr-v19-clear').click()
     page.locator('.tr-local-confirm-cancel').click()
     assert_equal(len(state()['items']),2,'cancel clear preserves queue')
     queue.locator('.tr-v19-clear').click()
     page.locator('.tr-local-confirm-accept').click()
     queue.wait_for(state='detached',timeout=10000)
     assert_equal(len(state()['items']),0,'confirmed clear removes all')
     assert_equal(page.evaluate('window.sentMessages'),[],'queue management never sends')
     print('BROWSER_COMPACT_QUEUE_PASS',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
