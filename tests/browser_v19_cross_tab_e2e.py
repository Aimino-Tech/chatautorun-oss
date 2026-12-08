"""Reproduce concurrent same-ID Stop & send across two native browser tabs."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,os
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,get_queue,assert_equal,assert_packaged_version
def run(edit_case=False,fault_case=False,route_case=False,race_case=False,claim_case=False,flight_case=False,changed_draft=False,claim_first=False,receipt_case=False,simultaneous=False,repeat_click=False,grant_loss=False,abandoned=False,drop_cancel=False,rich_draft=False):
  with tempfile.TemporaryDirectory(prefix="v19-two-tab-") as work:
    w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
    subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
    tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
      with sync_playwright() as p:
        ctx=launch(p,str(w/"profile"))
        try:
          a=ctx.pages[0];a.goto(HOST);a.locator("#tr-native-capture").wait_for()
          assert_packaged_version(ctx)
          a.locator("#prompt-textarea").fill("/queue single durable item");a.locator("#prompt-textarea").press("Enter")
          a.locator(".tr-v19-head-count").wait_for()
          a.locator(".tr-v19-expand").click()
          a.locator(".tr-v19-row").wait_for()
          worker=ctx.service_workers[0]
          key="cgptLongChatLoader.backgroundQueues.v1"
          b=ctx.new_page();b.goto(HOST);b.locator(".tr-v19-head-count").wait_for(timeout=15000)
          b.locator(".tr-v19-expand").click()
          b.locator(".tr-v19-row").wait_for(timeout=15000)
          state=lambda page:get_queue(page)["queues"][HOST]["items"][0]
          assert_equal(state(a)["id"],state(b)["id"],"same durable item visible in two tabs")
          assert_equal(state(a)["repeatRemaining"],1,"single authorized remaining send")
          if rich_draft:
            native=a.locator("#prompt-textarea")
            journal="cgptLongChatLoader.v19NativeEdit.v1"
            for kind in ["rich","attachment","uploading"]:
              native.fill("private draft")
              a.evaluate("""kind=>{
                const e=document.querySelector('#prompt-textarea');
                e.closest('form').querySelectorAll('[data-test-rich-refusal]').forEach(n=>n.remove());
                if(kind==='rich')e.innerHTML='<strong>private draft</strong> <a href="#example">link</a>';
                else {
                  const chip=document.createElement('span');
                  chip.dataset.testRichRefusal='true';
                  chip.dataset.testid=kind==='attachment'?'attachment-preview':'uploading-file';
                  chip.textContent='fixture.pdf';e.closest('form').append(chip);
                }
              }""",kind)
              prior=native.inner_html()
              before=get_queue(a)["queues"][HOST]
              a.locator(".tr-v19-edit").click()
              a.wait_for_timeout(400)
              assert_equal(a.locator(".tr-v19-save").count(),0,kind+" draft edit refused")
              assert_equal(native.inner_html(),prior,kind+" draft markup unchanged")
              assert_equal(a.evaluate("k=>sessionStorage.getItem(k)",journal),None,kind+" no edit journal written")
              assert_equal(get_queue(a)["queues"][HOST],before,kind+" local queue unchanged")
              if kind!="rich":assert_equal(a.locator("[data-test-rich-refusal]").count(),1,kind+" chip retained")
              assert_equal(a.evaluate("window.__nativeSubmitAttempts"),0,kind+" no native click")
            a.evaluate("document.querySelectorAll('[data-test-rich-refusal]').forEach(n=>n.remove())")
            a.evaluate("""()=>{const e=document.querySelector('#prompt-textarea');e.replaceChildren(document.createTextNode('ordinary private draft'));e.dispatchEvent(new InputEvent('input',{bubbles:true}));}""")
            assert_equal(native.inner_html(),"ordinary private draft","fixture plain draft has no retained rich markup")
            a.locator(".tr-v19-edit").click()
            a.locator(".tr-v19-save").wait_for(timeout=10000)
            a.locator(".tr-v19-edit-cancel").click()
            a.locator(".tr-v19-save").wait_for(state="detached",timeout=10000)
            assert_equal(native.inner_text(),"ordinary private draft","plain text editing still available")
            assert_equal(state(a)["prompt"],"single durable item","queue prompt preserved")
            print("V19_RICH_EDIT_REFUSAL_PASS",flush=True)
            return
          if grant_loss or abandoned or drop_cancel:
            # Drop the grant response in the actual extension isolated world,
            # after the real worker has persisted it. No mock worker or network.
            a.bring_to_front()
            worker.evaluate("""async dropCancel=>{const tab=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
              await chrome.scripting.executeScript({target:{tabId:tab.id},args:[dropCancel],func:(dropCancel)=>{
                const original=chrome.runtime.sendMessage.bind(chrome.runtime);
                let dropped=false;
                chrome.runtime.sendMessage=(msg,callback,...rest)=>{
                  if(dropCancel&&msg?.type==='cgpt-bg-release'){
                    document.documentElement.setAttribute('data-test-cancel-dropped','true');return;
                  }
                  if(!dropped&&msg?.type==='cgpt-bg-claim' &&msg.directClick&&typeof callback==='function'){
                    dropped=true;return original(msg,response=>{
                      document.documentElement.setAttribute('data-test-grant-dropped',String(response?.ok===true));
                    },...rest);
                  }
                  return original(msg,callback,...rest);
                };
              }});}""",drop_cancel)
            a.locator(".tr-v19-send").click()
            a.wait_for_function("document.documentElement.getAttribute('data-test-grant-dropped')==='true'",timeout=10000)
            def registry():
              return worker.evaluate("async({key,route})=>{const r=(await chrome.storage.local.get(key))[key].routes[route];return {count:r.state.items[0]?.repeatRemaining||0,claims:Object.keys(r.claims||{}).length}}",{"key":key,"route":HOST})
            assert_equal(registry(),{"count":1,"claims":1},"worker persisted grant but response lost")
            assert_equal(a.evaluate("window.__nativeSubmitAttempts"),0,"no click without grant response")
            if abandoned or drop_cancel:
              if abandoned:
                a.close()
              else:
                a.wait_for_function("document.documentElement.getAttribute('data-test-cancel-dropped')==='true'",timeout=10000)
                assert_equal(a.evaluate("window.__nativeSubmitAttempts"),0,"lost cancellation never sends")
              b.reload()
              b.locator(".tr-v19-review").wait_for(timeout=15000)
              assert_equal(registry(),{"count":1,"claims":1},"uncertain claim survives tab closure or lost release")
              assert_equal(b.locator(".tr-v19-send").is_disabled(),True,"uncertain claim blocks peer Send")
              b.wait_for_timeout(16000)
              assert_equal(b.evaluate("window.__nativeSubmitAttempts"),0,"no timeout-induced native replay")
              assert_equal(registry(),{"count":1,"claims":1},"review required even after timeout")
              b.screenshot(path=str(pathlib.Path(os.environ["AIMINO_EVIDENCE_DIR"])/("abandoned-review.png" if abandoned else "lost-cancel-review.png")))
              b.locator(".tr-v19-review").click()
              b.locator(".tr-local-confirm-accept").click()
              for _ in range(80):
                if registry()["claims"]==0:break
                b.wait_for_timeout(100)
              assert_equal(registry(),{"count":1,"claims":0},"explicit review clears uncertainty without counting send")
              assert_equal(b.evaluate("window.__nativeSubmitAttempts"),0,"review itself never sends")
              b.locator(".tr-v19-send").click()
              b.wait_for_function("window.__nativeSubmitAttempts===1",timeout=10000)
              for _ in range(60):
                if registry()["count"]==0:break
                b.wait_for_timeout(100)
              assert_equal(registry(),{"count":0,"claims":0},"new explicit send consumes once")
              print("V19_ABANDONED_OR_LOST_CANCEL_PASS",flush=True)
              return
            for _ in range(100):
              if registry()["claims"]==0:break
              a.wait_for_timeout(100)
            assert_equal(registry(),{"count":1,"claims":0},"cancelled attempt releases only its own claim")
            assert_equal(a.evaluate("window.__nativeSubmitAttempts"),0,"timeout neither clicks nor consumes repeat")
            a.locator(".tr-v19-send").click()
            a.wait_for_function("window.__nativeSubmitAttempts===1",timeout=10000)
            for _ in range(60):
              if registry()["count"]==0:break
              a.wait_for_timeout(100)
            assert_equal(registry(),{"count":0,"claims":0},"new explicit attempt completes once")
            assert_equal(a.evaluate("window.sentMessages"),["single durable item"],"one native user message after explicit retry")
            print("V19_LOST_GRANT_PASS",flush=True)
            return
          if repeat_click:
            count=a.locator(".tr-v19-count")
            count.focus();count.fill("3");count.press("Enter");count.blur()
            a.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===3""")
            def durable():
              return worker.evaluate("async({key,route})=>(await chrome.storage.local.get(key))[key].routes[route].state.items[0]?.repeatRemaining||0",{"key":key,"route":HOST})
            for _ in range(40):
              if durable()==3:break
              a.wait_for_timeout(100)
            assert_equal(durable(),3,"three durable repetitions authorized")
            a.evaluate("window.__ignoreNativeSend=true")
            for attempt in range(1,4):
              a.locator(".tr-v19-send").click()
              a.wait_for_function("(n)=>window.__nativeSubmitAttempts===n",arg=attempt,timeout=10000)
              for _ in range(60):
                if durable()==3-attempt:break
                a.wait_for_timeout(100)
              assert_equal(durable(),3-attempt,"attempt accounting durable after click "+str(attempt))
              assert_equal(a.evaluate("window.sentMessages"),[],"provider ignored click; no acceptance claim")
            assert_equal(a.evaluate("window.__nativeSubmitAttempts"),3,"exactly three native attempts")
            print("V19_DIRECT_REPEAT_PASS",flush=True)
            return
          if flight_case:
            # The peer has prepared a native draft and clicked Stop, but the
            # provider has not yet exposed a usable Send control.
            b.evaluate("document.getElementById('send-button').disabled=true")
            b.locator(".tr-v19-send").click()
            b.wait_for_function("window.testEvents.includes('stop')")
            assert_equal(b.locator("#prompt-textarea").inner_text(),"single durable item","peer prepared queued draft before Send")
            if changed_draft:
              b.locator("#prompt-textarea").fill("new personal peer draft")
            a.locator("#prompt-textarea").fill("owner private draft")
            a.locator(".tr-v19-edit").click()
            a.locator(".tr-v19-save").wait_for(timeout=10000)
            b.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].userPaused""")
            b.evaluate("document.getElementById('send-button').disabled=false")
            b.wait_for_timeout(1500)
            assert_equal(b.evaluate("window.sentMessages"),[],"edit pause cancels peer native retry before Send")
            assert_equal(b.locator("#prompt-textarea").inner_text().strip(),"new personal peer draft" if changed_draft else "","only extension-owned pending draft cleared")
            assert_equal(state(b)["repeatRemaining"],1,"cancelled flight leaves repeat intact")
            a.locator("#prompt-textarea").fill("edited after cancelled flight")
            a.locator(".tr-v19-save").click()
            a.locator(".tr-v19-save").wait_for(state="detached",timeout=10000)
            assert_equal(a.locator("#prompt-textarea").inner_text(),"owner private draft","owner original draft preserved")
            b.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].prompt==='edited after cancelled flight'""")
            assert_equal(b.evaluate("window.sentMessages"),[],"cancelled flight not replayed when edit released")
            print("V19_EDIT_FLIGHT_PASS",flush=True)
            return
          if claim_case or claim_first or receipt_case:
            # Isolated browser fixture: send deliberately delayed worker
            # messages from the peer's real extension isolated world.
            def request(page,kind,extra):
              page.bring_to_front()
              return worker.evaluate("""async ({kind,extra,route})=>{
                const tab=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
                const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},
                  func:async msg=>await chrome.runtime.sendMessage(msg),
                  args:[{type:kind,route,...extra}]});
                return r.result;
              }""",{"kind":kind,"extra":extra,"route":HOST})
            item=state(b)
            prior=worker.evaluate("async ({key,route})=>(await chrome.storage.local.get(key))[key].routes[route].revision",{"key":key,"route":HOST})
            a.locator("#prompt-textarea").fill("owner private draft")
            b.locator("#prompt-textarea").fill("peer private draft")
            if claim_first:
              claimed=request(b,"cgpt-bg-claim",{"itemId":item["id"],"revision":prior,"expectedPrompt":item["prompt"],"expectedRemaining":1,"baselineSignatures":[]})
              assert_equal(claimed["ok"],True,"peer acquires authoritative send claim first")
              a.evaluate("document.querySelector('.tr-v19-edit').click()")
              a.wait_for_timeout(1800)
              assert_equal(a.locator(".tr-v19-save").count(),0,"edit cannot acquire while peer claim exists")
              assert_equal(a.locator("#prompt-textarea").inner_text(),"owner private draft","rejected editor leaves original draft intact")
              after=request(b,"cgpt-bg-hydrate",{"state":get_queue(b)["queues"][HOST]})
              assert_equal(after["pending"],True,"existing claim remains protected")
              assert_equal(after["revision"],claimed["revision"],"rejected edit leaves claim revision intact")
              assert_equal(after["state"]["items"][0]["repeatRemaining"],1,"claim rejection preserves count")
              assert_equal(a.evaluate("window.sentMessages")+b.evaluate("window.sentMessages"),[],"no native send in protocol test")
              print("V19_CLAIM_FIRST_PASS",flush=True)
              return
            a.locator(".tr-v19-edit").click()
            a.locator(".tr-v19-save").wait_for(timeout=10000)
            before=request(b,"cgpt-bg-hydrate",{"state":get_queue(b)["queues"][HOST]})
            assert_equal(before["state"]["userPaused"],True,"authoritative edit pause acquired")
            if receipt_case:
              receipt={"attemptId":"click-late-receipt-test","itemId":item["id"],"expectedPrompt":item["prompt"]}
              first=request(b,"cgpt-bg-click-first-commit",receipt)
              assert_equal(first["ok"],True,"previously initiated click can reconcile")
              assert_equal(first["state"]["items"],[],"final repeat consumed exactly once")
              assert_equal(first["state"]["reason"],before["state"]["reason"],"last-item receipt preserves edit owner")
              replay=request(b,"cgpt-bg-click-first-commit",receipt)
              assert_equal(replay.get("alreadyApplied"),True,"lost acknowledgment replay idempotent")
              assert_equal(replay["revision"],first["revision"],"duplicate receipt does not change revision")
              # Cancel remains valid even though the original item no longer exists.
              a.locator(".tr-v19-edit-cancel").click()
              a.locator(".tr-v19-save").wait_for(state="detached",timeout=10000)
              assert_equal(a.locator("#prompt-textarea").inner_text(),"owner private draft","cancel restores original draft after late receipt")
              after=request(b,"cgpt-bg-hydrate",{"state":get_queue(b)["queues"][HOST]})
              assert_equal(after["state"]["items"],[],"cancel cannot resurrect consumed item")
              assert_equal(after["state"]["userPaused"],False,"owner releases pause after cancellation")
              assert_equal(a.evaluate("window.sentMessages")+b.evaluate("window.sentMessages"),[],"protocol injection never submits natively")
              print("V19_LATE_RECEIPT_PASS",flush=True)
              return
            blocked=request(b,"cgpt-bg-claim",{"itemId":item["id"],"revision":prior,"expectedPrompt":item["prompt"],"expectedRemaining":1,"baselineSignatures":[]})
            assert_equal(blocked.get("error"),"edit-in-progress","stale peer claim rejected by actual worker")
            blocked=request(b,"cgpt-bg-request-send-now",{"itemId":item["id"],"requestId":"send-now-stale-edit-test"})
            assert_equal(blocked.get("error"),"edit-in-progress","stale peer manual request rejected by actual worker")
            after=request(b,"cgpt-bg-hydrate",{"state":get_queue(b)["queues"][HOST]})
            assert_equal(after["revision"],before["revision"],"rejected requests leave revision unchanged")
            assert_equal(after["state"]["reason"],before["state"]["reason"],"edit ownership preserved")
            assert_equal(after["pending"],False,"no claim created")
            assert_equal(b.locator("#prompt-textarea").inner_text(),"peer private draft","peer draft untouched")
            a.locator("#prompt-textarea").fill("updated after stale request")
            a.locator(".tr-v19-save").click()
            a.locator(".tr-v19-save").wait_for(state="detached",timeout=10000)
            assert_equal(a.locator("#prompt-textarea").inner_text(),"owner private draft","owner draft restored")
            b.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].prompt==='updated after stale request'""")
            assert_equal(state(b)["repeatRemaining"],1,"remaining repeat preserved")
            assert_equal(a.evaluate("window.sentMessages")+b.evaluate("window.sentMessages"),[],"no native send during stale requests")
            print("V19_EDIT_CLAIM_PASS",flush=True)
            return
          if race_case:
            # Two browser contexts already share the same authoritative queue.
            # Schedule both UI activations at a common wall-clock instant.
            for page,label in [(a,"a"),(b,"b")]:
              page.locator("#prompt-textarea").fill("private draft "+label)
            import time
            when=int(time.time()*1000)+1200
            for page in [a,b]:
              page.evaluate("""when=>{const button=document.querySelector('.tr-v19-edit');
                setTimeout(()=>button.click(),Math.max(0,when-Date.now()));}""",when)
            a.wait_for_timeout(3500)
            counts=[page.locator(".tr-v19-save").count() for page in [a,b]]
            print("SIMULTANEOUS_EDIT_COUNTS",counts,flush=True)
            print("SIMULTANEOUS_DRAFTS",[page.locator("#prompt-textarea").inner_text() for page in [a,b]],flush=True)
            assert_equal(sum(counts),1,"only one concurrent edit owner")
            owner,peer=(a,b) if counts[0] else (b,a)
            owner_label,peer_label=("a","b") if counts[0] else ("b","a")
            assert_equal(peer.locator("#prompt-textarea").inner_text(),"private draft "+peer_label,"losing tab draft unchanged")
            assert_equal(peer.evaluate("window.sentMessages"),[],"losing tab never dispatches")
            owner.locator("#prompt-textarea").fill("race winner prompt")
            owner.locator(".tr-v19-save").click()
            owner.locator(".tr-v19-save").wait_for(state="detached",timeout=10000)
            assert_equal(owner.locator("#prompt-textarea").inner_text(),"private draft "+owner_label,"winning tab original draft restored")
            peer.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].prompt==='race winner prompt'""")
            assert_equal(state(peer)["repeatRemaining"],1,"same remaining repeat after concurrent edit")
            print("V19_EDIT_RACE_PASS",flush=True)
            return
          if fault_case:
            native=a.locator("#prompt-textarea")
            native.fill("original private draft")
            a.locator(".tr-v19-edit").click()
            a.locator(".tr-v19-save").wait_for(timeout=10000)
            native.fill("revised queued follow-up")
            # Provider refuses the restoration transaction; ProseMirror must
            # never be overwritten by a direct textContent fallback.
            a.evaluate("""()=>{const e=document.querySelector('#prompt-textarea');
              e.classList.add('ProseMirror');
              window.restoreAttempts=0;
              window.__restoreFault=()=>{if(e.textContent==='original private draft'){
                window.restoreAttempts++;e.textContent='revised queued follow-up';
              }};e.addEventListener('input',window.__restoreFault);
            }""")
            a.locator(".tr-v19-save").click()
            a.wait_for_function("window.restoreAttempts>0")
            a.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].prompt==='revised queued follow-up'""")
            assert_equal(get_queue(a)["queues"][HOST]["userPaused"],True,"failed restoration keeps owner paused")
            assert_equal(a.evaluate("window.sentMessages"),[],"failed restoration never sends")
            assert_equal(a.evaluate("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')).draft"),"original private draft","journal preserves original draft")
            a.get_by_role("button",name="Restore original draft",exact=True).wait_for(timeout=5000)
            if route_case:
              # Remove provider fault on route change, retain local journal.
              dest=HOST.rsplit("/",1)[0]+"/recovery-unrelated"
              a.evaluate("""dest=>{
                window.__staleRestore=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Restore original draft');
                history.pushState({},'',dest);
                const e=document.querySelector('#prompt-textarea');e.textContent='unrelated destination draft';
              }""",dest)
              a.get_by_role("button",name="Restore original draft",exact=True).wait_for(state="detached",timeout=10000)
              a.evaluate("""()=>{const root=document.querySelector('#conversation');root.replaceChildren();const t=document.createElement('article');t.dataset.messageAuthorRole='user';t.dataset.messageId='unrelated-route-turn';t.textContent='Unrelated route';root.append(t);}""")
              a.wait_for_timeout(1200)
              a.evaluate("window.__staleRestore.click()")
              assert_equal(native.inner_text(),"unrelated destination draft","stale restore cannot inject original into another route")
              assert_equal(a.evaluate("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')).route"),HOST,"journal stays bound to source")
              a.evaluate("""route=>{history.pushState({},'',route);const e=document.querySelector('#prompt-textarea');e.textContent='';}""",HOST)
              a.get_by_role("button",name="Restore original draft",exact=True).wait_for(timeout=10000)
              a.evaluate("""()=>{const root=document.querySelector('#conversation');root.replaceChildren();const t=document.createElement('article');t.dataset.messageAuthorRole='user';t.dataset.messageId='source-route-turn';t.textContent='Original source route';root.append(t);}""")
              # Remove the injected refusal without changing composer identity.
              a.evaluate("""()=>{const e=document.querySelector('#prompt-textarea');e.removeEventListener('input',window.__restoreFault);e.classList.remove('ProseMirror');}""")
              a.wait_for_timeout(1500)
            else:
              a.reload()
            a.get_by_role("button",name="Restore original draft",exact=True).wait_for(timeout=10000)
            a.get_by_role("button",name="Restore original draft",exact=True).click()
            try:
              a.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=7000)
            except Exception:
              print("RECOVERY_DIAG",a.evaluate("""()=>({draft:document.querySelector('#prompt-textarea').textContent,notice:document.querySelector('.tr-inline-notice')?.textContent,root:document.querySelector('#tr-inline-composer-queue')?.innerText,journal:!!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')})"""),flush=True)
              raise
            assert_equal(native.inner_text(),"original private draft","explicit recovery restores draft after return" if route_case else "explicit recovery restores draft after reload")
            assert_equal(state(a)["prompt"],"revised queued follow-up","successful edit preserved without replay")
            assert_equal(state(a)["repeatRemaining"],1,"repeat count preserved")
            assert_equal(get_queue(a)["queues"][HOST]["userPaused"],True,"recovery requires explicit resume")
            assert_equal(a.evaluate("window.sentMessages"),[],"recovery never sends")
            print("V19_EDIT_FAULT_PASS",flush=True)
            return
          if edit_case:
            native=a.locator("#prompt-textarea")
            native.fill("original private draft")
            a.locator(".tr-v19-edit").click()
            a.locator(".tr-v19-save").wait_for(timeout=10000)
            b.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.userPaused===true""")
            assert_equal(b.locator(".tr-v19-send").is_disabled(),True,"remote tab dispatch disabled by authoritative edit pause")
            assert_equal(b.locator(".tr-v19-pause").is_disabled(),True,"peer cannot resume owner edit")
            assert_equal(b.locator(".tr-v19-edit").is_disabled(),True,"peer cannot start competing edit")
            native.fill("revised queued follow-up")
            b.evaluate("finishGeneration()")
            b.wait_for_timeout(18500)
            assert_equal(b.evaluate("window.sentMessages"),[],"remote tab cannot dispatch during edit")
            a.locator(".tr-v19-save").click()
            a.locator(".tr-v19-edit-header").wait_for(state="detached",timeout=10000)
            assert_equal(native.inner_text(),"original private draft","native original draft restored")
            b.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.[0]?.prompt==='revised queued follow-up'""")
            assert_equal(state(a)["id"],state(b)["id"],"both tabs retain same item identity after edit")
            assert_equal(state(b)["repeatRemaining"],1,"remote repeat count preserved")
            assert_equal(a.evaluate("window.sentMessages"),[],"editing never submits in owner tab")
            def diag():
              for label,page in [("owner",a),("peer",b)]:
                q=get_queue(page)["queues"].get(HOST,{})
                print("EDIT_STATE",label,{k:q.get(k) for k in ["userPaused","reason","modeConfigured"]},len(q.get("items",[])),page.evaluate("window.sentMessages"),flush=True)
              print("EDIT_REGISTRY",worker.evaluate("async({key,route})=>{const r=(await chrome.storage.local.get(key))[key].routes[route];return {revision:r.revision,paused:r.state.userPaused,reason:r.state.reason,items:r.state.items.length}}",{"key":key,"route":HOST}),flush=True)
            diag()
            try:
              b.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.userPaused===false""",timeout=5000)
            except Exception:
              diag();raise
            assert_equal(b.locator(".tr-v19-pause").is_enabled(),True,"peer controls released after edit completion")
            out=os.environ.get("AIMINO_EVIDENCE_DIR")
            if out:
              a.screenshot(path=str(pathlib.Path(out)/"edit-owner-restored.png"))
              b.screenshot(path=str(pathlib.Path(out)/"edit-peer-synced.png"))
            print("V19_CROSS_TAB_EDIT_PASS",flush=True)
            return
          # Simulate the real provider temporarily lacking a native Send button.
          for page in [a,b]:page.evaluate("document.getElementById('send-button').disabled=true")
          a.locator(".tr-v19-send").click()
          a.wait_for_function("window.testEvents.includes('stop')")
          b.locator(".tr-v19-send").click()
          b.wait_for_function("window.testEvents.includes('stop')")
          if simultaneous:
            import time
            when=int(time.time()*1000)+1000
            for page in [a,b]:
              page.evaluate("""when=>setTimeout(()=>{document.getElementById('send-button').disabled=false;},Math.max(0,when-Date.now()))""",when)
            a.wait_for_timeout(3000)
          else:
            for page in [a,b]:page.evaluate("document.getElementById('send-button').disabled=false")
            a.wait_for_timeout(1600)
          turns=[page.evaluate("window.sentMessages") for page in [a,b]]
          print("NATIVE_USER_TURNS",turns,flush=True)
          print("REGISTRY",worker.evaluate("async({key,route})=>{const s=(await chrome.storage.local.get(key))[key];return {remaining:s.routes[route].state.items.length,completed:s.routes[route].completedItemIds?.length}}",{"key":key,"route":HOST}),flush=True)
          out=os.environ.get("AIMINO_EVIDENCE_DIR")
          if out:
            for label,page in [("a",a),("b",b)]:page.screenshot(path=str(pathlib.Path(out)/("v19-cross-tab-"+label+".png")))
          assert_equal(sum(map(len,turns)),1,"two tab clicks on same one-shot item cannot duplicate native submission")
          print("V19_CROSS_TAB_ONCE_PASS",flush=True)
        finally:ctx.close()
    finally:server.shutdown();server.server_close()
if __name__=="__main__":
    import sys
    run("--edit" in sys.argv,"--fault" in sys.argv or "--fault-route" in sys.argv,"--fault-route" in sys.argv,"--race" in sys.argv,"--claim" in sys.argv,"--flight" in sys.argv or "--flight-draft" in sys.argv,"--flight-draft" in sys.argv,"--claim-first" in sys.argv,"--receipt" in sys.argv,"--simultaneous" in sys.argv,"--repeat-click" in sys.argv,"--grant-loss" in sys.argv,"--abandoned" in sys.argv,"--drop-cancel" in sys.argv,"--rich-draft" in sys.argv)
