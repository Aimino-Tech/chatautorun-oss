"""Actual packaged UI compared to reference states; no provider login or live requests."""
import os,pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version
from browser_v19_compact_e2e import queue_clip

def undersized_target_collisions(root):
  return root.evaluate("""el=>{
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
    return bad;
  }""")

def run():
  out=pathlib.Path(os.environ["AIMINO_EVIDENCE_DIR"]);out.mkdir(parents=True,exist_ok=True)
  with tempfile.TemporaryDirectory(prefix="v19-reference-") as work:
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
          page.add_style_tag(path=str(pathlib.Path(__file__).parent/"fixtures/v19-host-visual.css"))
          native=page.locator("#prompt-textarea");root=page.locator("#tr-inline-composer-queue")
          for index,prompt in enumerate(["Review and fix remaining issues.","Run regression tests.","Verify the final result."],1):
            native.fill("/queue "+prompt);native.press("Enter")
            page.wait_for_function("(n)=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===n",arg=index)
            assert_equal(native.inner_text().strip(),"","reference prompt durably queued")
          root.locator(".tr-v19-expand").click()
          rows=root.locator(".tr-v19-row")
          assert_equal(rows.count(),3,"expanded reference shows three rows")
          assert_equal(root.evaluate("n=>n.nextElementSibling.id"),"native-form","queue stays immediately adjacent to native composer")
          assert_equal(page.locator("#tr-b2-modes").count(),0,"no empty mode toolbar above queue")
          for i,n in enumerate([5,3,1]):
            field=rows.nth(i).locator(".tr-v19-count")
            field.fill(str(n));field.press("Enter")
            native.focus()
          page.mouse.move(5,5);page.wait_for_timeout(150)
          assert_equal(root.locator(".tr-inline-summary").get_attribute("aria-label"),"Waiting for reply","healthy reference uses actual waiting state")
          assert_equal(root.locator(".tr-v19-count-label").all_inner_texts(),["5×","3×","1×"],"combined repeat values match reference")
          assert_equal(root.get_by_role("button",name="3 queued · 9 remaining sends · Collapse queue",exact=True).count(),1,"accessible headline announces item count and remaining sends")

          heights=[row.bounding_box()["height"] for row in rows.all()]
          print("REFERENCE_ROW_HEIGHTS",heights,flush=True)
          collisions=undersized_target_collisions(root)
          print("EXPANDED_TARGET_COLLISIONS",collisions,flush=True)
          assert_equal(collisions,[],"expanded targets meet size or spacing across rows")
          assert_equal(all(32<=h<=48 for h in heights),True,"expanded rows at most 48px for accessible stacked controls")
          assert_equal(root.locator(".tr-v19-stepper").first.bounding_box()["width"]<=60,True,"repeat controls grouped within 60px")
          assert_equal(root.evaluate("(q)=>q.scrollWidth<=q.clientWidth+1"),True,"no horizontal overflow")
          page.screenshot(path=str(out/"reference-expanded.png"),clip=queue_clip(page,root))
          root.screenshot(path=str(out/"gate-expanded-queue.png"),animations="disabled")
          # Actual keyboard navigation, without clicking or refocusing after a rerender.
          root.locator(".tr-v19-expand").focus()
          page.keyboard.press("Enter")
          assert_equal(root.locator(".tr-v19-row").count(),1,"keyboard collapse")
          assert_equal(page.evaluate("document.activeElement.className"),"tr-v19-expand","collapse retains keyboard focus")
          page.keyboard.press("Enter")
          assert_equal(root.locator(".tr-v19-row").count(),3,"keyboard re-expand")
          page.keyboard.press("Tab")
          assert_equal(page.evaluate("document.activeElement.className"),"tr-v19-pause","headline Tab reaches pause")
          page.keyboard.press("Space")
          assert_equal(root.locator(".tr-inline-summary").get_attribute("aria-label"),"Paused","keyboard pause")
          assert_equal(page.evaluate("document.activeElement.className"),"tr-v19-pause","pause retains keyboard focus")
          page.keyboard.press("Space")
          assert_equal(root.locator(".tr-inline-summary").get_attribute("aria-label"),"Waiting for reply","keyboard resume")
          first=rows.first
          first.locator(".tr-v19-count").fill("99");first.locator(".tr-v19-count").press("Enter")
          first.locator(".tr-v19-up").focus();page.keyboard.press("Enter")
          assert_equal(first.locator(".tr-v19-count").input_value(),"100","keyboard increment to boundary")
          assert_equal(first.locator(".tr-v19-up").is_disabled(),True,"upper bound disables increment")
          assert_equal(page.evaluate("document.activeElement.className"),"tr-v19-count","disabled boundary control moves focus to count")
          first.locator(".tr-v19-count").fill("5");first.locator(".tr-v19-count").press("Enter")
          native.focus()

          root.locator(".tr-v19-expand").click();native.focus();page.mouse.move(5,5)
          assert_equal(rows.count(),1,"collapsed reference shows first row")
          assert_equal(root.get_by_role("button",name="3 queued · 9 remaining sends · Expand queue",exact=True).count(),1,"collapsed accessible headline states count and action")
          assert_equal(undersized_target_collisions(root),[],"collapsed targets meet size or spacing")
          h=root.bounding_box()["height"];print("REFERENCE_COLLAPSED_HEIGHT",h,flush=True)
          assert_equal(48<=h<=54,True,"collapsed height within target")
          page.screenshot(path=str(out/"reference-collapsed.png"),clip=queue_clip(page,root))
          root.screenshot(path=str(out/"gate-collapsed-queue.png"),animations="disabled")
          root.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
          assert_equal(native.inner_text(),"Review and fix remaining issues.","native edit uses same queued prompt")
          assert_equal(page.locator("#tr-native-capture").is_visible(),False,"native edit hides Queue action")
          assert_equal(page.locator("#tr-mode-boost").is_visible(),False,"native edit hides composer modes")
          print("NATIVE_EDIT_HEIGHT",page.locator("#native-form").bounding_box()["height"],flush=True)
          assert_equal(page.locator("#native-form").bounding_box()["height"]<=125,True,"native edit fits compact reference envelope")
          page.mouse.move(5,5)
          page.screenshot(path=str(out/"reference-edit.png"),clip=queue_clip(page,root))
          page.locator("#native-form").screenshot(path=str(out/"gate-native-edit.png"),animations="disabled")
          page.locator(".tr-v19-edit-cancel").click()
          page.locator(".tr-v19-save").wait_for(state="detached")
          assert_equal(page.locator("#tr-native-capture").is_visible(),True,"Queue returns after edit")
          assert_equal(page.locator("#tr-mode-boost").is_visible(),True,"composer modes return after edit")
          # The same visual design must survive dark and narrow modes; never hide actions.
          page.emulate_media(color_scheme="dark")
          page.add_style_tag(content="html{color-scheme:dark}body{background:#202020;color:#ececec}#native-form{border-color:#555}")
          root.locator(".tr-v19-expand").click();native.focus();page.mouse.move(5,5)
          page.screenshot(path=str(out/"reference-dark.png"),clip=queue_clip(page,root))
          page.set_viewport_size({"width":390,"height":700})
          assert_equal(rows.count(),3,"narrow mode keeps all rows")
          assert_equal(root.evaluate("(q)=>q.scrollWidth<=q.clientWidth+1"),True,"narrow reference no overflow")
          assert_equal(undersized_target_collisions(root),[],"narrow targets meet size or spacing")
          for row in rows.all():
            for action in [".tr-v19-up",".tr-v19-down",".tr-v19-count",".tr-v19-edit",".tr-v19-send",".tr-v19-remove"]:
              assert_equal(row.locator(action).is_visible(),True,"narrow action visible "+action)
          page.screenshot(path=str(out/"reference-narrow-dark.png"))
          # Real Chromium tab zoom (not CSS scaling or a screenshot resize).
          worker=ctx.service_workers[0]
          page.set_viewport_size({"width":640,"height":800})
          def zoom(factor):
            return worker.evaluate("""async factor=>{
              const tab=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
              await chrome.tabs.setZoom(tab.id,factor);
              return chrome.tabs.getZoom(tab.id);
            }""",factor)
          page.bring_to_front()
          assert_equal(zoom(2),2,"actual Chrome zoom 200 percent")
          page.wait_for_function("window.innerWidth<=320")
          worker.evaluate("()=>chrome.storage.local.set({languageMode:'de'})")
          page.wait_for_function("document.querySelector('.tr-v19-send')?.textContent==='Stoppen & senden'")
          page.wait_for_timeout(300)
          assert_equal(root.get_by_role("button",name="3 geplant · 9 verbleibende Sendungen · Warteschlange einklappen",exact=True).count(),1,"German accessible headline is localized")
          assert_equal(root.evaluate("(q)=>q.scrollWidth<=q.clientWidth+1"),True,"German queue at 200 percent no horizontal overflow")
          assert_equal(undersized_target_collisions(root),[],"German zoom targets do not collide")
          for action in [".tr-v19-up",".tr-v19-down",".tr-v19-count",".tr-v19-edit",".tr-v19-send",".tr-v19-remove"]:
            target=rows.first.locator(action);target.scroll_into_view_if_needed()
            assert_equal(target.evaluate("(n)=>{const r=n.getBoundingClientRect(),q=n.closest('.tr-v19-list').getBoundingClientRect();return r.left>=q.left-1&&r.right<=q.right+1}"),True,"German zoom action fits "+action)
          page.screenshot(path=str(out/"reference-zoom-de.png"))
          assert_equal(zoom(1),1,"restore Chrome zoom")
          worker.evaluate("()=>chrome.storage.local.set({languageMode:'en'})")
          page.wait_for_function("document.querySelector('.tr-v19-send')?.textContent==='Stop & send'")
          page.set_viewport_size({"width":1280,"height":720})
          cdp=ctx.new_cdp_session(page)
          cdp.send("Emulation.setTouchEmulationEnabled",{"enabled":True,"maxTouchPoints":1})
          assert_equal(page.evaluate("matchMedia('(pointer:coarse)').matches"),True,"Chromium coarse pointer media active")
          root.locator(".tr-v19-expand").click()
          assert_equal(rows.count(),1,"coarse collapsed one row")
          for action in [".tr-v19-up",".tr-v19-down"]:
            assert_equal(rows.first.locator(action).bounding_box()["height"]>=24,True,"coarse arrow full target "+action)
          page.screenshot(path=str(out/"reference-coarse.png"),clip=queue_clip(page,root))
          root.locator(".tr-v19-expand").click()
          cdp.send("Emulation.setTouchEmulationEnabled",{"enabled":False})
          cdp.detach()

          # Verify the actual popup, including the reference's saved goal and editing state.
          page.emulate_media(color_scheme="light");page.set_viewport_size({"width":1280,"height":720})
          worker=ctx.service_workers[0];page.bring_to_front()
          try:worker.evaluate("async()=>{await chrome.action.openPopup()}")
          except Exception:pass
          popup=next((x for x in ctx.pages if x.url.startswith("chrome-extension://") and x.url.endswith("/popup.html")),None)
          if popup is None:
            try:popup=ctx.wait_for_event("page",timeout=3000)
            except Exception:
              popup=ctx.new_page();popup.goto("chrome-extension://"+worker.url.split("/")[2]+"/popup.html");page.bring_to_front();popup.reload()
          popup.locator("#v19GoalEnabled").wait_for()
          popup.locator("#v19GoalEnabled").check()
          goal=popup.locator("#v19GoalInput");goal.fill("Complete the implementation and verify all acceptance tests.")
          popup.locator("#v19GoalSave").click();popup.locator("#v19GoalSaved").wait_for()
          assert_equal(popup.locator("#v19GoalText").inner_text(),"Complete the implementation and verify all acceptance tests.","saved goal reference text")
          assert_equal(popup.locator(".main").bounding_box()["width"],356,"popup width 356px")
          assert_equal(popup.locator("#v19GoalPrepare").is_visible(),True,"compact popup retains Prepare action")
          assert_equal(popup.locator("#v19GoalAction").is_visible(),True,"compact popup retains action selector")
          print("POPUP_HEIGHT",popup.locator(".main").bounding_box()["height"],flush=True)
          assert_equal(popup.locator(".main").bounding_box()["height"]<=480,True,"saved Goal popup avoids extra action row")
          assert_equal(popup.locator(".v19-footer").bounding_box()["height"]<=80,True,"footer under 80px")
          popup.mouse.move(1,1);popup.locator(".main").screenshot(path=str(out/"reference-popup.png"))
          popup.locator(".main").screenshot(path=str(out/"gate-settings-popup.png"),animations="disabled")
          popup.locator("#v19GoalEdit").click();goal.wait_for()
          assert_equal(goal.input_value(),"Complete the implementation and verify all acceptance tests.","goal editor contains saved text")
          popup.locator(".main").screenshot(path=str(out/"reference-goal-edit.png"))
          # Delete the second row by keyboard; focus must advance to the following
          # row, not jump back to the head. At the last item return to composer.
          popup.close();page.bring_to_front()
          root.locator(".tr-v19-row").nth(1).locator(".tr-v19-remove").focus()
          page.keyboard.press("Enter")
          assert_equal(rows.count(),2,"keyboard delete middle row")
          assert_equal(page.evaluate("document.activeElement.closest('.tr-v19-row')?.querySelector('.tr-v19-preview')?.textContent"),"Verify the final result.","delete advances to next row")
          page.keyboard.press("Enter")
          assert_equal(rows.count(),1,"keyboard delete next row")
          assert_equal(root.get_by_role("button",name="1 queued · 5 remaining sends",exact=True).count(),1,"single item label contains no unavailable expand action")
          assert_equal(page.evaluate("document.activeElement.className"),"tr-v19-remove","delete at tail retains usable focus")
          page.keyboard.press("Enter")
          root.wait_for(state="detached")
          assert_equal(page.evaluate("document.activeElement.id"),"prompt-textarea","last delete returns focus to native composer")
          print("V19_REFERENCE_PASS",flush=True)
        finally:ctx.close()
    finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
