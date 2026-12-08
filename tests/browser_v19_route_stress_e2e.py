"""Isolated exact MV3 ZIP stress: 240 rendered turns, code, SPA switches and remounts."""
import http.server, os, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,get_queue

def run():
    with tempfile.TemporaryDirectory(prefix="v19-route-stress-") as tmp:
        w=pathlib.Path(tmp);cert=w/"cert.pem";key=w/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(w/"profile"))
                try:
                    page=ctx.pages[0];page.goto(HOST);assert_packaged_version(ctx)
                    page.locator("#tr-native-capture").wait_for()
                    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                    page.evaluate("""()=>{const main=document.querySelector('main'),frag=document.createDocumentFragment();
                      for(let i=0;i<240;i++){const n=document.createElement('article');n.dataset.messageAuthorRole=i%2?'assistant':'user';n.dataset.testid='conversation-turn-stress-'+i;n.dataset.messageId='stress-'+i;
                       const x=document.createElement(i%7===0?'pre':'div');x.textContent=('synthetic code block '+i+' function a(){return 42;}\\n').repeat(i%7===0?600:10);n.append(x);frag.append(n);}
                      main.prepend(frag); }""")
                    page.wait_for_function("Number(document.documentElement.getAttribute('data-cgpt-lb-window-total'))>=240",timeout=15000)
                    assert int(page.locator("html").get_attribute("data-cgpt-lb-window-hidden") or "0")>=200
                    native=page.locator("#prompt-textarea")
                    native.fill("/queue stress source item")
                    native.press("Enter")
                    root=page.locator("#tr-inline-composer-queue");root.wait_for()
                    root.locator(".tr-v19-pause").click()
                    page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].userPaused")
                    source=get_queue(page)["queues"][HOST]
                    for i in range(12):
                        # A provider streaming frame and repeated composer/action remount.
                        page.evaluate("""i=>{const a=document.querySelector('#assistant-output');if(a)a.textContent='streaming '+i+' '+('x'.repeat(4096));
                          const f=document.querySelector('#native-form'),e=f.querySelector('#prompt-textarea');
                          const copy=e.cloneNode(true);e.replaceWith(copy);
                          const b=f.querySelector('#tr-native-capture');if(b)b.remove();
                        }""",i)
                        page.locator("#tr-native-capture").wait_for()
                        assert_equal(page.locator("#tr-native-capture").count(),1,"capture singleton after remount")
                        page.locator("#tr-v19-settings-launcher").click()
                        panel=page.locator("#tr-v19-settings-panel");panel.wait_for()
                        page.frame_locator("#tr-v19-settings-panel iframe").locator("#prMinimize").click();panel.wait_for(state="detached")
                    # Rapid A-B-A transitions with replacement of old transcript identities.
                    for i in range(20):
                        dest=HOST.rsplit("/",1)[0]+"/stress-"+str(i)
                        page.evaluate("""url=>{history.pushState({},'',url); const t=document.querySelector('main');
                          for(const n of t.querySelectorAll('article'))n.remove();
                          const n=document.createElement('article');n.dataset.messageAuthorRole='user';n.dataset.messageId=url;n.textContent='synthetic destination';t.prepend(n);
                        }""",dest)
                    page.goto(HOST);page.locator("#tr-native-capture").wait_for()
                    root.wait_for()
                    actual=get_queue(page)["queues"][HOST]
                    assert_equal([x["id"] for x in actual["items"]],[x["id"] for x in source["items"]],"source queue identity preserved after 20 SPA routes")
                    assert_equal(actual["userPaused"],True,"pause survived navigation and reload")
                    assert_equal(page.evaluate("window.sentMessages"),[],"no unintended native sends")
                    assert_equal(page.locator("#tr-native-capture").count(),1,"one native Queue")
                    assert_equal(page.locator("#tr-v19-settings-launcher").count(),1,"one settings launcher")
                    assert_equal(errors,[],"no uncaught page errors")
                    print("240 historical turns, 35 large code blocks, 12 streaming/remount/panel cycles, 20 rapid routes; zero sends",flush=True)
                    print("V19_ROUTE_STRESS_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
