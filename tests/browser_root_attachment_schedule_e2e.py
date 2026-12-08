"""Root attachment first-message schedule: isolated MV3 Chromium, TLS fixture only."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,hashlib,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,wait_v19_controller
from browser_image_queue_e2e import FIXTURE,PNG

def run():
 with tempfile.TemporaryDirectory(prefix='sb11-root-attachment-') as tmp:
  w=pathlib.Path(tmp);cert=w/'cert.pem';key=w/'key.pem';img=w/'root-test.png';img.write_bytes(PNG)
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler);tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/'profile'))
    try:
     cases=[('Inspect this image','send'),('','send'),('Cancel this image','cancel'),('Before edit','edit'),('Manual send','manual')]
     selected=__import__('sys').argv[1:]
     if selected:cases=[(t,a) for t,a in cases if a in selected];assert cases
     for text,action in cases:
      page=ctx.new_page();page.goto(HOST);assert_packaged_version(ctx);wait_v19_controller(page)
      page.locator('#native-new-chat').click();page.wait_for_function("location.pathname==='/' && !document.querySelector('#conversation article')");page.wait_for_timeout(2200)
      page.evaluate(FIXTURE);editor=page.locator('#prompt-textarea');capture=page.locator('#tr-native-capture');capture.wait_for()
      page.locator('#upload-image-input').set_input_files(str(img));editor.fill(text)
      page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=5000)
      capture.click();page.locator('#tr-root-scheduled').wait_for(timeout=5000)
      assert_equal(page.evaluate('window.fixtureImages.length'),0,'schedule does not immediately send')
      if action=='cancel':
       page.locator('#tr-root-scheduled button').click();assert_equal(editor.inner_text(),text,'cancel keeps text');assert_equal(page.evaluate('fixtureNativeFiles()'),['root-test.png'],'cancel keeps file');page.wait_for_timeout(11000);assert_equal(page.evaluate('fixtureImages.length'),0,'cancel never sends')
      elif action=='edit':
       editor.fill('Changed draft');page.wait_for_timeout(11000)
       assert_equal(page.evaluate('fixtureImages.length'),0,'changed draft is not sent');assert_equal(editor.inner_text(),'Changed draft','changed text preserved');assert_equal(page.evaluate('fixtureNativeFiles()'),['root-test.png'],'changed draft file preserved')
      elif action=='manual':
       page.locator('#send-button').click();page.wait_for_function('fixtureImages.length===1 && fixtureImages[0].hashes?.length===1',timeout=10000)
       page.wait_for_timeout(11000);assert_equal(page.evaluate('fixtureImages.length'),1,'manual send cancels scheduled duplicate')
      else:
       page.wait_for_function('fixtureImages.length===1 && fixtureImages[0].hashes?.length===1',timeout=40000)
       assert_equal(page.evaluate('fixtureImages[0].text'),text,'exact root prompt');assert_equal(page.evaluate('fixtureImages[0].hashes'),[hashlib.sha256(PNG).hexdigest()],'exact original bytes');page.wait_for_timeout(3500);assert_equal(page.evaluate('fixtureImages.length'),1,'no duplicate')
      page.close()
     print('ROOT_ATTACHMENT_SCHEDULE_ALL_PASS' if not selected else 'ROOT_ATTACHMENT_SELECTED_PASS '+','.join(selected),flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
