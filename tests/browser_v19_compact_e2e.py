"""BEH-01 native capture, isolated real Chromium against existing TLS fixture."""
import os
import pathlib
import tempfile
import ssl
import http.server
import subprocess
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, get_queue, assert_equal, wait_panel

def queue_clip(page,root):
    a=root.bounding_box();b=page.locator("#native-form").bounding_box()
    return {"x":max(0,min(a["x"],b["x"])-2),"y":max(0,a["y"]-2),"width":max(a["width"],b["width"])+4,"height":b["y"]+b["height"]-a["y"]+4}

def run():
    with tempfile.TemporaryDirectory(prefix="v19-native-capture-") as work:
        cert=pathlib.Path(work)/"cert.pem"; key=pathlib.Path(work)/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(pathlib.Path(work)/"profile"))
                try:
                    page=ctx.pages[0];page.goto(HOST,wait_until="domcontentloaded");page.locator("#tr-native-capture").wait_for(timeout=15000)
                    assert_equal(page.locator("#tr-inline-composer-queue").count(),0,"empty queue absent")
                    assert_equal(page.locator("#cgpt-lb-next-prompt-panel-v152,#cgpt-lb-next-prompt-toggle-v152").count(),0,"legacy queue surfaces absent")
                    if os.environ.get("AIMINO_V19_VISUAL_FIXTURE")=="1":
                        page.add_style_tag(path=str(pathlib.Path(__file__).parent/"fixtures/v19-host-visual.css"))
                    native=page.locator("#prompt-textarea")
                    def items():
                        q=get_queue(page) or {}
                        return q.get("queues",{}).get(HOST,{}).get("items",[])
                    # Ensure busy fixture and pause through inherited UI to isolate capture.
                    page.locator("#stop").wait_for(state="visible")
                    native.fill("/queue");native.press("Enter");page.wait_for_timeout(350)
                    assert_equal(len(items()),0,"bare /queue never enqueues")
                    assert_equal(native.inner_text(),"/queue","bare command draft retained")
                    assert_equal(page.evaluate("window.sentMessages"),[],"bare command never submits")
                    native.fill("/queue first native follow-up");native.press("Enter")
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===1")
                    assert_equal(items()[0]["prompt"],"first native follow-up","slash payload queued")
                    assert_equal(native.inner_text().strip(),"","durably staged draft cleared")
                    native.fill("second native follow-up")
                    page.locator("#tr-native-capture").click()
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===2")
                    assert_equal([i["prompt"] for i in items()],["first native follow-up","second native follow-up"],"explicit queue preserves FIFO")
                    assert_equal(native.inner_text().strip(),"","explicit draft cleared")
                    assert_equal(page.evaluate("window.sentMessages"),[],"capture did not submit")
                    assert_equal(get_queue(page)["queues"][HOST]["planBEnabled"],False,"new native queue defaults to after reply")
                    # Opt-in is explicit and persisted through the real popup.
                    worker=ctx.service_workers[0]
                    extid=worker.url.split("/")[2]
                    popup=ctx.new_page();popup.goto("chrome-extension://"+extid+"/popup.html")
                    popup.locator("details.advanced > summary").click()
                    toggle=popup.locator("#queueBusyEnter");toggle.wait_for()
                    assert_equal(toggle.is_checked(),False,"busy Enter default off")
                    toggle.check()
                    popup.wait_for_function("() => new Promise(resolve=>chrome.storage.local.get('queueBusyEnter',v=>resolve(v.queueBusyEnter===true)))")
                    popup.close();page.bring_to_front();page.wait_for_timeout(350)
                    native.fill("third native follow-up");native.press("Enter")
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===3")
                    assert_equal(items()[2]["prompt"],"third native follow-up","explicit busy Enter opt-in captures")
                    assert_equal(page.evaluate("window.sentMessages"),[],"busy Enter did not submit")

                    root=page.locator("#tr-inline-composer-queue")
                    root.wait_for()
                    assert_equal(root.locator(".tr-v19-row").count(),3,"successful capture reveals queued entries")
                    root.locator(".tr-v19-expand").click()
                    assert_equal(root.locator(".tr-v19-row").count(),0,"collapsed hides all entries")
                    assert_equal(root.locator("textarea").count(),0,"no second editor")
                    assert_equal(root.evaluate("(el)=>el.nextElementSibling.id"),"native-form","queue immediately before native composer")
                    # A realistic host can center a narrower form inside a wider parent.
                    # Measure the actual form, not the mock composition column.
                    geometry = page.add_style_tag(content="#native-form{box-sizing:border-box;width:76%;margin-inline:auto}")
                    page.wait_for_timeout(800)
                    def aligned():
                        q=root.bounding_box(); f=page.locator("#native-form").bounding_box()
                        print("ALIGNMENT",q["x"],q["width"],f["x"],f["width"],flush=True)
                        return abs(q["width"]-f["width"])<=1 and abs(q["x"]-f["x"])<=1
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out: page.screenshot(path=str(pathlib.Path(out)/"v19-width-probe.png"))
                    assert_equal(aligned(),True,"queue matches narrower centered native form")
                    page.evaluate("document.querySelector('#native-form').style.width='86%'")
                    page.wait_for_timeout(800)
                    assert_equal(aligned(),True,"queue tracks native form resize")
                    page.evaluate("document.querySelector('#native-form').style.removeProperty('width')")
                    geometry.evaluate("(el)=>el.remove()")
                    page.wait_for_timeout(350)
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out:
                        pathlib.Path(out).mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(pathlib.Path(out)/"v19-waiting.png"),clip=queue_clip(page,root))
                        root.locator(".tr-v19-expand").click()
                        page.screenshot(path=str(pathlib.Path(out)/"v19-expanded-waiting.png"),clip=queue_clip(page,root))
                        root.locator(".tr-v19-expand").click()
                    root.locator(".tr-v19-pause").click()
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].userPaused")
                    root.locator(".tr-v19-expand").click()
                    assert_equal(root.locator(".tr-v19-row").count(),3,"expand shows three")
                    root.locator(".tr-v19-up").first.click()
                    assert_equal(items()[0]["repeatRemaining"],2,"repeat increment")
                    count=root.locator(".tr-v19-count").first
                    count.fill("51");count.press("Enter")
                    assert_equal(count.get_attribute("aria-invalid"),"true","out of range rejected")
                    assert_equal(items()[0]["repeatRemaining"],2,"invalid repeat not persisted")
                    # A focused invalid count must never freeze safety controls or headline.
                    worker.evaluate("async()=>chrome.storage.local.set({nextPromptQueueEnabled:false})")
                    page.wait_for_function("() => document.querySelector('.tr-inline-summary')?.dataset.state==='disabled'",timeout=3500)
                    assert_equal(root.locator(".tr-v19-pause").is_disabled(),True,"disable reflected while invalid count focused")
                    assert_equal(count.input_value(),"51","invalid count survives safety state rerender")
                    assert_equal(count.get_attribute("aria-invalid"),"true","invalid state retained after rerender")
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out: page.screenshot(path=str(pathlib.Path(out)/"v19-disabled-invalid-repeat.png"),clip=queue_clip(page,root))
                    worker.evaluate("async()=>chrome.storage.local.set({nextPromptQueueEnabled:true})")
                    page.wait_for_function("() => document.querySelector('.tr-inline-summary')?.dataset.state==='paused'",timeout=3500)
                    assert_equal(root.locator(".tr-v19-pause").is_enabled(),True,"enable reflected while invalid count focused")
                    assert_equal(count.input_value(),"51","invalid count survives re-enable")
                    count.press("Escape")
                    root.locator(".tr-v19-grip").first.drag_to(root.locator(".tr-v19-row").last,target_position={"x":10,"y":28})
                    assert_equal([i["prompt"] for i in items()],["second native follow-up","third native follow-up","first native follow-up"],"drag head to tail inserts")
                    root.locator(".tr-v19-grip").last.drag_to(root.locator(".tr-v19-row").first,target_position={"x":10,"y":3})
                    assert_equal([i["prompt"] for i in items()],["first native follow-up","second native follow-up","third native follow-up"],"drag tail to head inserts")
                    root.locator(".tr-v19-grip").first.press("Alt+ArrowDown")
                    assert_equal([i["prompt"] for i in items()],["second native follow-up","first native follow-up","third native follow-up"],"keyboard reorder")
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out:
                        pathlib.Path(out).mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(pathlib.Path(out)/"v19-expanded.png"),clip=queue_clip(page,root))
                    root.locator(".tr-v19-expand").click()
                    native.fill("personal original draft")
                    root.locator(".tr-v19-expand").click()
                    root.locator(".tr-v19-edit").first.click()
                    page.locator(".tr-v19-edit-actions").wait_for(timeout=8000)
                    assert_equal(native.inner_text(),"second native follow-up","queued text loads into native composer")
                    assert_equal(page.locator(".tr-v19-edit-header").is_visible(),True,"edit label and Cancel above native draft")
                    assert_equal(page.locator("#send-button").is_visible(),False,"native Send hidden only during edit")
                    assert_equal(page.locator(".tr-v19-save").is_visible(),True,"Save footer visible")
                    if out:page.screenshot(path=str(pathlib.Path(out)/"v19-edit.png"),clip=queue_clip(page,root))
                    native.fill("changed second follow-up")
                    page.locator(".tr-v19-save").click()
                    page.locator(".tr-v19-edit-actions").wait_for(state="detached",timeout=8000)
                    assert_equal(native.inner_text(),"personal original draft","exact original draft restored")
                    assert_equal(page.locator("#send-button").is_visible(),True,"native Send restored after edit")
                    assert_equal(items()[0]["prompt"],"changed second follow-up","edit persisted in original item")
                    root.locator(".tr-v19-edit").first.click()
                    page.locator(".tr-v19-edit-actions").wait_for(timeout=8000)
                    native.fill("discard this edit")
                    native.press("Escape")
                    page.locator(".tr-v19-edit-actions").wait_for(state="detached",timeout=8000)
                    assert_equal(native.inner_text(),"personal original draft","cancel restores original draft")
                    assert_equal(items()[0]["prompt"],"changed second follow-up","cancel leaves queue unchanged")
                    assert_equal(page.evaluate("window.sentMessages"),[],"editing never submits native message")
                    root.locator(".tr-v19-edit").first.click()
                    page.locator(".tr-v19-edit-actions").wait_for(timeout=8000)
                    native.fill("interrupted edit draft")
                    page.reload()
                    if os.environ.get("AIMINO_V19_VISUAL_FIXTURE")=="1":
                        page.add_style_tag(path=str(pathlib.Path(__file__).parent/"fixtures/v19-host-visual.css"))
                    root.get_by_role("button",name="Restore original draft",exact=True).wait_for(timeout=10000)
                    root.get_by_role("button",name="Restore original draft",exact=True).click()
                    assert_equal(native.inner_text(),"personal original draft","reload recovers original draft")
                    assert_equal(items()[0]["prompt"],"changed second follow-up","reload does not commit interrupted edit")
                    assert_equal(get_queue(page)["queues"][HOST]["userPaused"],True,"reload recovery stays paused")
                    # Reload resets collapse state; reopen for the narrow viewport test.
                    root.locator(".tr-v19-expand").click()
                    page.set_viewport_size({"width":390,"height":700})
                    assert_equal(root.locator(".tr-v19-row").count(),3,"390px retains every expanded row")
                    assert_equal(root.evaluate("(el)=>el.scrollWidth<=el.clientWidth+1"),True,"390px queue does not overflow horizontally")
                    if out:page.screenshot(path=str(pathlib.Path(out)/"v19-narrow.png"))
                    page.set_viewport_size({"width":1280,"height":720})
                    native.fill("")
                    root.locator(".tr-v19-expand").click()
                    assert_equal(root.locator(".tr-v19-row").count(),0,"collapse hides all rows")
                    # BEH-02: 24px targets OR the WCAG 2.5.8 spacing exception.
                    # Test the actual geometry of every visible button/input,
                    # not merely the CSS rules or the visual icon dimensions.
                    geometry=root.evaluate("""el=>{
                      const targets=[...el.querySelectorAll('button,input')].filter(n=>n.getClientRects().length).map(n=>{
                        const r=n.getBoundingClientRect();return {name:n.className,x:r.x,y:r.y,w:r.width,h:r.height};
                      });
                      const bad=[];
                      for(const a of targets){
                        if(a.w>=24&&a.h>=24)continue;
                        const x=a.x+a.w/2,y=a.y+a.h/2;
                        for(const b of targets){
                          if(a===b)continue;
                          const dx=Math.max(b.x-x,0,x-b.x-b.w),dy=Math.max(b.y-y,0,y-b.y-b.h);
                          if(Math.hypot(dx,dy)<11.95)bad.push([a.name,b.name,'target']);
                          if((b.w<24||b.h<24)&&Math.hypot(x-b.x-b.w/2,y-b.y-b.h/2)<23.95)bad.push([a.name,b.name,'circle']);
                        }
                      }
                      return {targets,bad,height:el.getBoundingClientRect().height};
                    }""")
                    print("COLLAPSED_GEOMETRY",geometry,flush=True)
                    assert_equal(geometry["bad"],[],"compact targets meet size or spacing exception")
                    assert_equal(24<=geometry["height"]<=54,True,"desktop single-header collapsed height is compact")
                    print("COLLAPSED_HEIGHT",geometry["height"],flush=True)
                    if out:page.screenshot(path=str(pathlib.Path(out)/"v19-collapsed.png"),clip=queue_clip(page,root))
                    root.locator(".tr-v19-expand").click()
                    root.locator(".tr-v19-remove").first.click()
                    assert_equal(len(items()),2,"delete one")
                    root.locator(".tr-v19-remove").first.click()
                    root.locator(".tr-v19-remove").first.click()
                    root.wait_for(state="detached")
                    assert_equal(len(items()),0,"last deletion hides queue")
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out:
                        pathlib.Path(out).mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(pathlib.Path(out)/"v19-empty.png"))
                    print("V19_COMPACT_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
