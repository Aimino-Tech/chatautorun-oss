"""Actual packaged MV3 extension, isolated native composer; not live provider QA."""
import os,pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_v19_controller,assert_packaged_version,assert_equal
from browser_image_queue_e2e import state,wait_items,wait_clean
from browser_queue_e2e import configure_fixture_mode
DRAFT="Perform another comprehensive iteration of the technical review.\n\nEvaluate whether the previous recommendations introduce new risks.\n\nDo not repeat previous findings."
def exercise(ctx,mode):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/readiness-"+mode);wait_v19_controller(page);assert_packaged_version(ctx)
 editor=page.locator("#prompt-textarea")
 page.locator("#tr-native-capture").wait_for()
 configure_fixture_mode(ctx,page,mode)
 page.evaluate("""()=>{const form=document.querySelector('#native-form');for(const id of ['composer-attachment-button','composer-voice-mode-button']){const b=document.createElement('button');b.type='button';b.dataset.testid=id;b.setAttribute('aria-label',id);form.append(b);}
 const overlay=document.createElement('grammarly-extension');overlay.setAttribute('contenteditable','false');const img=document.createElement('img');img.alt='Writing assistant';overlay.append(img);form.append(overlay);
 }""")
 editor.fill(DRAFT)
 expected=editor.inner_text()
 assert_equal(" ".join(expected.split())," ".join(DRAFT.split()),"fixture native multiline text")
 page.locator("#tr-native-capture").click()
 try:wait_items(page,1)
 except Exception:
  print("READINESS_FAIL",mode,page.locator(".tr-inline-notice").all_text_contents(),editor.inner_text(),flush=True);raise
 wait_clean(page)
 item=state(page)[0]
 assert_equal(item["captureMeta"]["originalPrompt"],expected,mode+" multiline text preserved")
 assert_equal(page.evaluate("window.sentMessages"),[],mode+" capture never submits while busy")
 page.reload();wait_v19_controller(page);wait_items(page,1)
 assert_equal(state(page)[0]["captureMeta"]["originalPrompt"],expected,mode+" survives reload")
 page.close()
def run():
 with tempfile.TemporaryDirectory(prefix="sb11-mode-ready-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     for mode in ("goal","boost"):exercise(ctx,mode)
     print("MODE_COMPOSER_READINESS_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
