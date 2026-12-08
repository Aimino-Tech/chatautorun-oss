"""Real Chromium MV3, adversarial native handler; no live ChatGPT traffic."""
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, wait_v19_controller, assert_equal, assert_packaged_version, get_queue

def run():
    with tempfile.TemporaryDirectory(prefix="sb11-codex-") as td:
        d=pathlib.Path(td)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(d/"key"),"-out",str(d/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(d/"cert"),str(d/"key"));server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(d/"profile"))
                try:
                    def setup(name, idle=False):
                        page=ctx.new_page();page.goto(HOST.rsplit("/",1)[0]+"/codex-"+name,wait_until="domcontentloaded");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();assert_packaged_version(ctx)
                        if idle: page.evaluate("finishGeneration()")
                        page.evaluate("""() => {
                          window.nativeEnterCalls=0;
                          document.querySelector('#prompt-textarea').addEventListener('keydown', e=>{
                            if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!e.defaultPrevented){
                              window.nativeEnterCalls++;
                              document.querySelector('#native-form').requestSubmit();
                            }
                          });
                        }""")
                        return page,page.locator("#prompt-textarea")
                    def queued(page, expected):
                        page.wait_for_function("""expected => {
                          const s=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                          return s.queues?.[location.origin+location.pathname]?.items?.some(i=>i.prompt===expected);
                        }""",arg=expected,timeout=5000)
                        assert_equal(page.evaluate("window.sentMessages"),[],"no premature native send")
                        assert_equal(page.evaluate("window.nativeEnterCalls"),0,"host Enter blocked")
                    page,native=setup("paste")
                    native.fill("/queue follow up immediately")
                    native.press("Enter");queued(page,"follow up immediately");page.close()
                    page,native=setup("exact")
                    native.click();native.press_sequentially("/queue",delay=0);page.keyboard.press("Enter")
                    native.fill("/queue explicit followup");native.press("Enter");queued(page,"explicit followup");page.close()
                    page,native=setup("shortcut")
                    page.locator("#send-button").evaluate("(b)=>{b.style.backgroundColor='rgb(38, 106, 194)';b.style.color='white'}")
                    capture=page.locator("#tr-native-capture")
                    assert_equal(capture.get_attribute("aria-keyshortcuts"),"Alt+Q","shortcut exposed accessibly")
                    assert "Alt+Q" in capture.get_attribute("aria-description"),"tooltip includes shortcut"
                    def ready(expected):
                        page.wait_for_function("""expected=>{const b=document.querySelector('#tr-native-capture'),s=getComputedStyle(b);return b.dataset.ready===String(expected)&&(s.backgroundColor===getComputedStyle(document.querySelector('#send-button')).backgroundColor)===expected&&(!expected||s.color==='rgb(255, 255, 255)')}""",arg=expected,timeout=5000)
                    ready(False)
                    native.fill("   ");ready(False)
                    native.fill("Queue without slash or mouse");ready(True)
                    native.fill("");ready(False)
                    native.fill("Queue without slash or mouse");ready(True)
                    for bg,fg in (("rgb(38, 106, 194)","rgb(255, 255, 255)"),("rgb(25, 115, 77)","rgb(255, 255, 255)"),("rgb(235, 235, 235)","rgb(20, 20, 20)")):
                        page.locator("#send-button").evaluate("(b,c)=>{b.style.backgroundColor=c[0];b.style.color=c[1]}",[bg,fg])
                        native.fill("Queue without slash or mouse ")
                        page.wait_for_function("""()=>{const a=getComputedStyle(document.querySelector('#tr-native-capture')),b=getComputedStyle(document.querySelector('#send-button'));return a.backgroundColor===b.backgroundColor&&a.color===b.color}""",timeout=5000)
                    native.fill("Queue without slash or mouse")
                    native.press("Alt+q")
                    queued(page,"Queue without slash or mouse")
                    page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
                    assert_equal(len(get_queue(page)["queues"][page.url]["items"]),1,"shortcut stages exactly one item")
                    ready(False)
                    native.press("Alt+q")
                    page.wait_for_timeout(300)
                    assert_equal(len(get_queue(page)["queues"][page.url]["items"]),1,"empty shortcut never adds work")
                    page.close()
                    page,native=setup("busy-native")
                    native.fill("Native while busy, no opt-in");native.press("Enter")
                    assert_equal(page.evaluate("window.sentMessages"),["Native while busy, no opt-in"],"busy Enter default is native")
                    assert_equal(page.evaluate("window.nativeEnterCalls"),1,"provider handles ordinary Enter")
                    assert_equal((get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[]),[],"no unexpected queue");page.close()
                    worker=ctx.service_workers[0]
                    worker.evaluate("async()=>chrome.storage.local.set({queueBusyEnter:true})")
                    page,native=setup("auto")
                    native.click();native.press_sequentially("automatic followup",delay=0);native.press("Enter")
                    queued(page,"automatic followup");assert_equal(native.inner_text().strip(),"","native draft cleared");page.close()
                    page,native=setup("sticky")
                    native.fill("draft while busy");page.evaluate("finishGeneration()");native.press("Enter")
                    assert_equal(page.evaluate("window.sentMessages"),["draft while busy"],"busy opt-in does not steal Enter after provider becomes idle")
                    assert_equal((get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[]),[],"no stale automatic capture");page.close()
                    page,native=setup("idle",idle=True)
                    native.fill("ordinary idle prompt");native.press("Enter")
                    assert_equal(page.evaluate("window.sentMessages"),["ordinary idle prompt"],"idle Enter remains native");page.close()
                    page,native=setup("mobile")
                    page.set_viewport_size({"width":390,"height":844})
                    native.fill("/queue mobile followup")
                    native.press("Enter");queued(page,"mobile followup");page.close()
                    print("CODEX_QUEUE_INPUT_BROWSER_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
