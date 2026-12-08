"""SCN08/09/53: stale inline control after same-ID handoff-like SPA switch.

Inject a destination snapshot sharing the source item ID. This is a fault
injection test of UI route binding, NOT a test of the actual handoff protocol.
"""
import os,pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,get_queue,assert_equal,assert_packaged_version

def run():
  with tempfile.TemporaryDirectory(prefix="v19-stale-route-") as work:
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
          root=page.locator("#tr-inline-composer-queue");native=page.locator("#prompt-textarea")
          native.fill("/queue shared item");native.press("Enter");root.locator(".tr-v19-row").wait_for()
          root.locator(".tr-v19-pause").click()
          page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].userPaused")
          worker=ctx.service_workers[0];key="cgptLongChatLoader.backgroundQueues.v1"
          state=lambda route:get_queue(page)["queues"][route]
          source=state(HOST);item=source["items"][0]
          dest=HOST.rsplit("/",1)[0]+"/handoff-stale-control"
          # Snapshot both storage boundaries so the new route genuinely hydrates.
          page.evaluate("""({source,dest})=>{
            window.__staleUp=document.querySelector('.tr-v19-up');
            window.__staleRemove=document.querySelector('.tr-v19-remove');
            const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2'));
            const next=structuredClone(source);next.routeKey=dest;next.items.forEach(i=>i.routeKey=dest);
            q.queues[dest]=next;sessionStorage.setItem('cgptLongChatLoader.nextPromptQueues.v2',JSON.stringify(q));
          }""",{"source":source,"dest":dest})
          worker.evaluate("""async ({key,source,dest})=>{
            const reg=(await chrome.storage.local.get(key))[key];
            const next=structuredClone(source);next.routeKey=dest;next.items.forEach(i=>i.routeKey=dest);
            reg.routes[dest]={state:next,revision:1,claims:{}};
            await chrome.storage.local.set({[key]:reg});
          }""",{"key":key,"source":source,"dest":dest})
          page.evaluate("""dest=>{
            history.pushState({},'',dest);
            for (const n of document.querySelectorAll('[data-message-id]')) n.remove();
            const t=document.createElement('article');t.dataset.messageAuthorRole='user';t.dataset.messageId='destination-user';t.textContent='Destination';document.querySelector('main').append(t);
          }""",dest)
          page.wait_for_function("() => document.querySelector('.tr-v19-up') && document.querySelector('.tr-v19-up')!==window.__staleUp",timeout=12000)
          page.wait_for_timeout(1200)
          assert_equal(state(dest)["items"][0]["id"],item["id"],"destination contains same logical item ID")
          assert_equal(page.evaluate("window.__staleUp.isConnected"),False,"source row is detached")
          page.evaluate("window.__staleUp.click()")
          page.wait_for_timeout(450)
          assert_equal(state(dest)["items"][0]["repeatRemaining"],item["repeatRemaining"],"stale source repeat must not mutate destination")
          page.evaluate("window.__staleRemove.click()")
          page.wait_for_timeout(450)
          assert_equal(state(HOST)["items"][0]["id"],item["id"],"stale source delete preserves source")
          assert_equal(state(dest)["items"][0]["id"],item["id"],"stale source delete preserves destination")
          assert_equal(page.evaluate("window.sentMessages"),[],"stale actions never submit")
          assert_equal(root.count(),1,"one inline queue after route switch")
          # Positive control: current attached button must remain functional.
          root.locator(".tr-v19-up").click()
          assert_equal(state(dest)["items"][0]["repeatRemaining"],item["repeatRemaining"]+1,"current destination control remains functional")
          out=os.environ.get("AIMINO_EVIDENCE_DIR")
          if out:page.screenshot(path=str(pathlib.Path(out)/"v19-stale-route.png"))
          print("V19_STALE_ROUTE_PASS",flush=True)
        finally:ctx.close()
    finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
