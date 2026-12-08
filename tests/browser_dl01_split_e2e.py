"""Current composer contract: temporarily hidden mode toolbar, independent Send later."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,os,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,configure_fixture_mode

def run():
    with tempfile.TemporaryDirectory(prefix="dl01-split-") as work:
        w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(w/"profile"))
                try:
                    page=ctx.pages[0];page.goto(HOST);assert_packaged_version(ctx)
                    page.evaluate("""()=>{const f=document.querySelector('#native-form');const row=document.createElement('div');row.id='left-actions';row.style.cssText='display:flex;align-items:center;gap:4px';for(const [id,label] of [['composer-plus-btn','Add files and more'],['composer-effort','Effort'],['composer-voice','Voice']]){const b=document.createElement('button');b.type='button';b.dataset.testid=id;b.setAttribute('aria-label',label);b.textContent=id==='composer-plus-btn'?'+':label;b.style.cssText='width:32px;height:32px';row.append(b)}f.insertBefore(row,document.querySelector('#send-button'));}""")
                    split=page.locator("#tr-native-split");goal=page.locator("#tr-mode-goal-trigger");boost=page.locator("#tr-mode-boost");sendlater=page.locator("#tr-native-capture");native=page.locator("#prompt-textarea")
                    page.wait_for_function("document.querySelector('#left-actions > #tr-native-split') && !document.querySelector('#tr-mode-boost').disabled")
                    # v1.9.0.111/.112 intentionally hide the Goal/Boost toolbar.
                    # Test the explicit current contract, not candidate-derived geometry.
                    # This does not certify the prior visible DL-01 split design.
                    def geom():
                        return sendlater.evaluate("""n=>{const r=n.getBoundingClientRect(),next=n.nextElementSibling?.getBoundingClientRect();return {width:r.width,height:r.height,gap:next?next.left-r.right:null}}""")
                    assert_equal(split.is_visible(),False,"mode toolbar remains intentionally hidden")
                    assert_equal(split.evaluate("n=>n.getBoundingClientRect().width"),0,"hidden toolbar consumes no layout space")
                    assert_equal(split.evaluate("n=>[...n.querySelectorAll('button')].map(b=>b.id)"),["tr-mode-goal-trigger","tr-mode-boost"],"hidden mode logic remains mounted")
                    assert_equal(sendlater.evaluate("n=>n.nextElementSibling.id"),"send-button","Send later directly before native Send")
                    initial=geom()
                    native.fill("Objective draft")
                    configure_fixture_mode(ctx,page,"goal")
                    assert_equal(native.inner_text(),"Objective draft","arming preserves exact draft")
                    assert_equal(page.evaluate("window.sentMessages"),[],"arming does not send")
                    worker=ctx.service_workers[0]
                    result=worker.evaluate("""async route=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===route);return chrome.tabs.sendMessage(tab.id,{type:'tr-v19-goal-control',route,action:'cancel'})}""",HOST)
                    assert result["ok"],result
                    page.wait_for_function("document.querySelector('#tr-mode-goal-trigger').getAttribute('aria-pressed')==='false'")
                    assert_equal(native.inner_text(),"Objective draft","disarming preserves exact draft")
                    native.fill("")
                    assert_equal(sendlater.is_disabled(),False,"Send later stays available even when empty")
                    worker=ctx.service_workers[0]
                    def state():
                        return worker.evaluate("""async route=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'].routes[route]""",HOST)
                    def wait_items(n):
                        for _ in range(60):
                            r=state()
                            if len(r["state"]["items"])==n:return r["state"]["items"]
                            page.wait_for_timeout(100)
                        raise AssertionError("queue length not confirmed")
                    native.fill("plain exact");sendlater.click();wait_items(1)
                    page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
                    configure_fixture_mode(ctx,page,"boost")
                    assert_equal(page.locator("#tr-boost-popover").count(),0,"direct click no popover")
                    assert_equal(native.inner_text().strip(),"","empty toggle no draft mutation")
                    for i in range(2):
                        native.fill("boosted exact "+str(i));page.wait_for_function("!document.querySelector('#tr-native-capture').disabled")
                        assert_equal(split.is_visible(),False,"mode toolbar remains hidden when capture is ready")
                        assert_equal(geom(),initial,"no geometry shift when ready")
                        sendlater.click();wait_items(i+2)
                        page.wait_for_function("!document.querySelector('#tr-native-capture').disabled")
                        assert_equal(boost.get_attribute("aria-pressed"),"true","Boost stays on")
                        assert_equal(native.inner_text().strip(),"","draft cleared on capture")
                    items=wait_items(3)
                    page.wait_for_function("document.querySelector('#tr-mode-boost').disabled")
                    assert_equal([i["prompt"].count("Focus on the result the user asked for") for i in items],[0,1,0],"only one full Boost protocol")
                    assert_equal("Follow the Boost protocol:" in items[2]["prompt"],True,"compact second Boost capture")
                    assert_equal(items[0]["prompt"],"plain exact","unwrapped text unchanged")
                    assert_equal(page.evaluate("window.sentMessages"),[],"busy capture never sends")
                    # A worker commit survived, but the page did not observe its acknowledgement.
                    # Retry the same journal ID instead of wrapping/enqueuing it a second time.
                    page.evaluate("""row=>sessionStorage.setItem('trV19.plainCapture.v1',JSON.stringify([row]))""",{"route":HOST,"raw":"plain exact","item":items[0],"version":0})
                    native.fill("plain exact")
                    sendlater.click()
                    page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
                    assert_equal(len(state()["state"]["items"]),3,"lost acknowledgement retry never duplicates after Boost changes")
                    assert_equal(page.evaluate("sessionStorage.getItem('trV19.plainCapture.v1')"),None,"acknowledged capture journal removed")
                    # Authoritative capacity rejection must keep the typed draft.
                    worker.evaluate("""async route=>{const key='cgptLongChatLoader.backgroundQueues.v1',db=(await chrome.storage.local.get(key))[key],r=db.routes[route];r.state.items=Array.from({length:100},(_,i)=>({...r.state.items[0],id:'capacity-'+i,prompt:'held '+i}));r.revision++;await chrome.storage.local.set({[key]:db})}""",HOST)
                    native.fill("must remain when full");sendlater.click()
                    page.wait_for_timeout(800)
                    assert_equal(native.inner_text(),"must remain when full","worker capacity rejection retains draft")
                    assert_equal(len(state()["state"]["items"]),100,"capacity cannot be bypassed")
                    native.fill("")

                    # Remount the left action row with native nodes retained and split deleted.
                    page.evaluate("document.querySelector('#tr-native-split').remove()")
                    split.wait_for(state="attached");page.wait_for_function("document.querySelectorAll('#tr-native-split').length===1")
                    assert_equal(geom(),initial,"visible capture geometry unchanged after remount")
                    assert_equal(sendlater.evaluate("n=>n.nextElementSibling.id"),"send-button","remount preserves Send later adjacency")
                    page.evaluate("""()=>{const send=document.querySelector('#send-button');const stop=document.createElement('button');stop.type='button';stop.id='native-stop';stop.dataset.testid='stop-button';stop.setAttribute('aria-label','Stop generating');send.replaceWith(stop)}""")
                    page.wait_for_function("document.querySelector('#tr-native-capture')?.nextElementSibling?.id==='native-stop'")
                    page.evaluate("""()=>{const stop=document.querySelector('#native-stop');const send=document.createElement('button');send.type='submit';send.id='send-button';send.dataset.testid='send-button';send.setAttribute('aria-label','Send prompt');stop.replaceWith(send)}""")
                    page.wait_for_function("document.querySelector('#tr-native-capture')?.nextElementSibling?.id==='send-button'")
                    for theme in ["light","dark"]:
                        page.emulate_media(color_scheme=theme)
                        page.set_viewport_size({"width":390,"height":700})
                        assert_equal(sendlater.evaluate("n=>{const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}"),True,theme+" narrow capture inside viewport")
                        assert_equal(split.is_visible(),False,theme+" hidden toolbar remains hidden")
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out:page.screenshot(path=str(pathlib.Path(out)/"dl01-dark-narrow.png"))
                    # Test actual Chromium tab zoom (not a screenshot scale).
                    page.set_viewport_size({"width":800,"height":1000})
                    worker.evaluate("""async route=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===route);await chrome.tabs.setZoom(tab.id,2)}""",HOST)
                    page.wait_for_timeout(300)
                    zoom=worker.evaluate("""async route=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===route);return chrome.tabs.getZoom(tab.id)}""",HOST)
                    assert_equal(zoom,2,"actual browser zoom 200 percent")
                    assert_equal(sendlater.evaluate("n=>{const r=n.getBoundingClientRect(),next=n.nextElementSibling.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.right<=next.left&&r.bottom<=innerHeight}"),True,"200 percent zoom capture stays within viewport and does not overlap native Send")
                    worker.evaluate("""async route=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===route);await chrome.tabs.setZoom(tab.id,1)}""",HOST)

                    assert_equal(page.evaluate("window.sentMessages.length"),0,"zero unintended sends")
                    print("DL01_SPLIT_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
