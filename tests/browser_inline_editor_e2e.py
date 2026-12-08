"""Direct inline editing of long queued prompts in an isolated Chrome fixture.

Never interacts with the user's active ChatGPT account or sends real messages.
"""
import os
import pathlib
import ssl
import subprocess
import tempfile
import threading
import http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, wait_v19_controller, assert_equal, get_queue

EVIDENCE_DIR=pathlib.Path(os.environ.get('AIMINO_EVIDENCE_DIR','/tmp/turnrelay-inline-qa'))

def run():
 with tempfile.TemporaryDirectory(prefix='turnrelay-editable-') as td:
  root=pathlib.Path(td)
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(root/'key.pem'),'-out',str(root/'cert.pem'),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
  tls.load_cert_chain(str(root/'cert.pem'),str(root/'key.pem'))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(root/'profile'))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     page.set_viewport_size({'width':1280,'height':860})
     page.goto(HOST,wait_until='domcontentloaded')
     wait_v19_controller(page)
     original=('We need a product specification with falsifiable acceptance criteria.\n'
               'Evaluate buyer problems, operations, risk and release quality.\n'
               'Refine the concept before jumping into implementation.\n\n')*28
     page.add_style_tag(content="#prompt-textarea{white-space:pre-wrap;overflow-wrap:anywhere}")
     native=page.locator("#prompt-textarea")
     native.evaluate("(n,text)=>{n.textContent=text;n.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))}",original.strip())
     assert_equal(native.inner_text(),original.strip(),"fixture exact multiline text")
     page.locator("#tr-native-capture").click()
     panel=page.locator("#tr-inline-composer-queue")
     panel.locator(".tr-v19-row").wait_for()
     panel.locator(".tr-v19-pause").click()
     count=panel.locator(".tr-v19-count")
     count.fill("24");count.press("Enter")
     def stored():
      return get_queue(page)["queues"][HOST]["items"][0]
     page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===24")
     assert_equal(stored()["prompt"],original.strip(),"full long prompt preserved")
     native.fill("Personal draft")
     panel.locator(".tr-v19-edit").click()
     page.locator(".tr-v19-edit-header").wait_for()
     assert_equal(native.inner_text(),original.strip(),"native editor shows full queued prompt")
     revised=original.strip()+" FINAL CHECK"
     native.evaluate("(n,text)=>{n.textContent=text;n.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}))}",revised)
     assert_equal(stored()["prompt"],original.strip(),"unsaved edit not applied")
     page.set_viewport_size({"width":390,"height":740})
     assert native.is_visible()
     assert_equal(native.inner_text(),revised,"narrow editor preserves long text")
     page.locator(".tr-v19-save").click()
     page.locator(".tr-v19-edit-header").wait_for(state="detached")
     assert_equal(native.inner_text(),"Personal draft","save restores personal draft")
     assert_equal(stored()["prompt"],revised,"explicit save commits edited prompt")
     assert_equal(stored()["repeatRemaining"],24,"repeat count preserved")
     page.reload(wait_until="domcontentloaded");wait_v19_controller(page)
     page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===1")
     if not panel.locator(".tr-v19-row").count():panel.locator(".tr-v19-head-count").click()
     panel.locator(".tr-v19-row").wait_for()
     assert_equal(stored()["prompt"],revised,"reloaded queue retains long edit")
     assert_equal(page.evaluate("window.sentMessages"),[],"edit and reload never send")
     EVIDENCE_DIR.mkdir(parents=True,exist_ok=True)
     page.screenshot(path=str(EVIDENCE_DIR/"inline-edit-long-prompt-mobile.png"))
     print('INLINE_EDITOR_LONG_PROMPT_E2E_PASS',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()

if __name__=='__main__':run()
