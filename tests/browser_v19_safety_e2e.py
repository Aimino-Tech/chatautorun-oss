"""Exact-package regression for editing and disable during native send preparation."""
import os,pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,get_queue,assert_equal,assert_packaged_version

def run():
  failures=[]
  with tempfile.TemporaryDirectory(prefix="v19-safety-") as work:
    w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
    subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
    tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
      with sync_playwright() as p:
        ctx=launch(p,str(w/"profile"))
        try:
          page=ctx.pages[0];page.goto(HOST);page.locator("#tr-native-capture").wait_for()
          assert_packaged_version(ctx)
          worker=ctx.service_workers[0];native=page.locator("#prompt-textarea");root=page.locator("#tr-inline-composer-queue")
          def enabled(on):
            worker.evaluate("(on)=>chrome.storage.local.set({nextPromptQueueEnabled:on})",on)
            if not on:page.wait_for_function("!document.querySelector('#tr-native-capture') || document.querySelector('#tr-native-capture').disabled")
          def items():return get_queue(page)["queues"][HOST]["items"]
          native.fill("/queue safety follow-up");native.press("Enter")
          root.locator(".tr-v19-row").wait_for()
          root.locator(".tr-v19-pause").click()
          native.fill("personal original draft")
          root.locator(".tr-v19-edit").click()
          page.locator(".tr-v19-edit-header").wait_for(timeout=10000)
          native.fill("uncommitted edit")
          enabled(False)
          page.locator(".tr-v19-edit-cancel").click()
          page.wait_for_timeout(500)
          try:
            assert_equal(native.inner_text(),"personal original draft","Cancel restores original draft even when automation disabled")
            assert_equal(page.locator(".tr-v19-edit-header").count(),0,"Cancel removes edit UI while disabled")
            assert_equal(items()[0]["prompt"],"safety follow-up","Cancel leaves queued content unchanged")
          except AssertionError as e:
            print("FAIL",e,flush=True);failures.append(str(e))
          assert_equal(page.evaluate("window.sentMessages"),[],"disable/edit never sends")
          # Reset this test-only state by re-enabling, then finish a remaining edit.
          enabled(True)
          page.wait_for_timeout(650)
          if page.locator(".tr-v19-edit-cancel").count():page.locator(".tr-v19-edit-cancel").click()
          page.locator(".tr-v19-edit-header").wait_for(state="detached",timeout=5000)
          native.fill("")
          # Keep native Send absent while the manual Stop path is preparing.
          page.evaluate("document.getElementById('send-button').disabled=true")
          root.locator(".tr-v19-pause").click()
          root.locator(".tr-v19-send").click()
          page.wait_for_function("window.testEvents.includes('stop')")
          enabled(False)
          page.wait_for_timeout(500)
          page.evaluate("document.getElementById('send-button').disabled=false")
          page.wait_for_timeout(1200)
          try:
            assert_equal(page.evaluate("window.sentMessages"),[],"disable before native Send prevents late click")
            assert_equal(items()[0]["prompt"],"safety follow-up","disabled pending send remains queued")
          except (AssertionError,IndexError) as e:
            print("FAIL",e,flush=True);failures.append(str(e))
          out=os.environ.get("AIMINO_EVIDENCE_DIR")
          if out:page.screenshot(path=str(pathlib.Path(out)/"v19-disabled-safety.png"))
        finally:ctx.close()
    finally:server.shutdown();server.server_close()
  if failures:raise AssertionError("; ".join(failures))
  print("V19_SAFETY_PASS",flush=True)
if __name__=="__main__":run()
