"""P0: installed extension controls in idle/busy composer and tab body."""
import os,pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,get_queue
def run():
    with tempfile.TemporaryDirectory(prefix="v19-inpage-") as work:
        w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(w/"profile"))
                try:
                    page=ctx.pages[0];page.goto(HOST)
                    assert_packaged_version(ctx)
                    page.add_style_tag(path=str(pathlib.Path(__file__).parent/"fixtures/v19-host-visual.css"))
                    launch_btn=page.locator("#tr-v19-settings-launcher");capture=page.locator("#tr-native-capture")
                    launch_btn.wait_for();capture.wait_for()
                    assert_equal(launch_btn.locator("svg path").get_attribute("d"),capture.locator("svg path").get_attribute("d"),"in-page launcher uses approved paper-plane clock glyph")
                    assert_equal(launch_btn.locator("svg rect").count(),0,"no blue brand tile in page")
                    assert_equal(launch_btn.locator("svg").evaluate("n=>getComputedStyle(n).width"),"26px","in-page glyph size")

                    assert_equal(capture.evaluate("n=>!!n.closest('form')"),True,"Queue is inside native form")
                    assert_equal(capture.is_disabled(),False,"Send later remains accessible when empty")
                    page.evaluate("()=>{document.getElementById('stop').remove();document.getElementById('generation').remove();}")
                    page.wait_for_timeout(1200)
                    assert_equal(capture.is_visible(),True,"idle Queue remains visible")
                    launch_btn.click()
                    frame=page.frame_locator("#tr-v19-settings-panel iframe")
                    frame.locator("#v19Mode").wait_for(state="attached",timeout=10000)
                    assert_equal(frame.locator("#v19Mode").is_visible(),True,"reference timing visible by default")
                    frame.locator("details.advanced > summary").click()
                    frame.locator("#v19Mode").wait_for(timeout=10000)
                    frame.locator("#v19Duration").fill("45")
                    frame.locator("#v19Apply").click()
                    frame.locator("#v19TimingHint").get_by_text("Applied",exact=False).wait_for(timeout=10000)
                    assert_equal(get_queue(page)["queues"][HOST]["planAWaitSeconds"],45,"embedded popup writes owning chat")
                    frame.locator("details.advanced > summary").click()
                    assert_equal(frame.locator("#v19Duration").is_visible(),True,"timing remains visible when Advanced closes")
                    assert_equal(page.locator("#tr-v19-settings-panel").evaluate("n=>n.parentElement===document.body"),True,"settings panel in page body")
                    out=pathlib.Path(os.environ.get("AIMINO_EVIDENCE_DIR",work));out.mkdir(parents=True,exist_ok=True)
                    page.screenshot(path=str(out/"inpage-settings-light.png"))
                    page.emulate_media(color_scheme="dark");page.set_viewport_size({"width":390,"height":700})
                    page.screenshot(path=str(out/"inpage-settings-narrow-dark.png"))
                    assert_equal(page.locator("#tr-v19-settings-panel").evaluate("n=>{let r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}"),True,"narrow settings fits viewport")
                    frame.locator("#prMinimize").click()
                    page.locator("#tr-v19-settings-panel").wait_for(state="detached",timeout=3000)
                    assert_equal(page.locator("#tr-v19-settings-panel").count(),0,"close removes iframe")
                    native=page.locator("#prompt-textarea");native.fill("Explicit idle queued prompt");capture.click()
                    page.wait_for_function("()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===1")
                    assert_equal(get_queue(page)["queues"][HOST]["items"][0]["prompt"],"Explicit idle queued prompt","idle capture preserves prompt")
                    assert_equal(page.evaluate("window.sentMessages"),[],"explicit capture does not immediately submit")
                    assert_equal(native.inner_text().strip(),"","durable capture clears draft")
                    page.locator(".tr-v19-pause").click()
                    page.set_viewport_size({"width":1280,"height":720})
                    page.screenshot(path=str(out/"inpage-queue-dark.png"))
                    page.evaluate("()=>{const old=document.getElementById('prompt-textarea');old.replaceWith(old.cloneNode(true));}")
                    native.fill("New editor prompt");capture.click()
                    page.wait_for_function("()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===2")
                    assert_equal(capture.count(),1,"one capture control after editor remount")
                    launch_btn.click();page.evaluate("history.pushState({},'', '/c/inpage-destination')")
                    page.locator("#tr-v19-settings-panel").wait_for(state="detached",timeout=10000)
                    assert_equal(launch_btn.count(),1,"one launcher after route change")
                    page.reload();launch_btn.wait_for();capture.wait_for()
                    assert_equal(launch_btn.count(),1,"one launcher after refresh")
                    assert_equal(capture.count(),1,"one Queue after refresh")
                    assert_equal((get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[]),[],"destination queue isolated")
                    # Real Nov 27 ChatGPT layout: outer form is not the visible pill.
                    # The action cluster is nested inside the responsive composer footer.
                    page.evaluate("""()=>{const f=document.querySelector('#native-form'),editor=f.querySelector('#prompt-textarea'),send=f.querySelector('#send-button');
                      const footer=document.createElement('div');footer.className='ComposerLayoutFooter-test';
                      footer.style.cssText='display:flex;align-items:center;gap:8px;flex:1 1 100%;min-width:0;border:1px solid #ddd;border-radius:24px;padding:8px;';
                      editor.style.cssText='flex:1;min-width:0;';editor.className='ProseMirror';
                      const end=document.createElement('div');end.className='justify-self-end';
                      const group=document.createElement('div');group.className='flex items-center';group.style.cssText='display:flex;align-items:center;gap:4px';
                      group.append(send);end.append(group);footer.append(editor,end);f.append(footer);f.style.border='0';
                    }""")
                    page.wait_for_function("document.querySelector('#tr-native-capture')?.parentElement?.classList.contains('items-center')")
                    assert_equal(capture.evaluate("n=>!!n.closest('.ComposerLayoutFooter-test')"),True,"Queue inside visible nested composer pill")
                    assert_equal(capture.evaluate("n=>{const a=n.getBoundingClientRect(),b=n.closest('.ComposerLayoutFooter-test').getBoundingClientRect();return a.top>=b.top&&a.bottom<=b.bottom&&a.left>=b.left&&a.right<=b.right}"),True,"Queue geometrically contained inside visible pill")
                    page.screenshot(path=str(out/"nested-composer-queue.png"))
                    native.fill("Nested composer follow-up");capture.click()
                    page.wait_for_function("()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===1")
                    assert_equal(get_queue(page)["queues"][page.url]["items"][0]["prompt"],"Nested composer follow-up","nested Queue preserves message")
                    page.evaluate("()=>{const g=document.querySelector('.ComposerLayoutFooter-test .items-center');g.replaceWith(g.cloneNode(true));}")
                    page.wait_for_function("document.querySelectorAll('#tr-native-capture').length===1&&document.querySelector('#tr-native-capture').closest('.ComposerLayoutFooter-test')")
                    assert_equal(capture.count(),1,"one Queue after nested action remount")
                    print("V19_INPAGE_CONTROLS_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
