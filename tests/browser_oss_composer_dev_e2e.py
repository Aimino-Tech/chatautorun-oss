import pathlib,ssl,subprocess,tempfile,threading,http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_panel,assert_packaged_version
def run():
 with tempfile.TemporaryDirectory() as tmp:
  root=pathlib.Path(tmp)
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(root/"key"),"-out",str(root/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(str(root/"cert"),str(root/"key"));server.socket=ctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    browser=launch(p,str(root/"profile"))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     page.on("pageerror",lambda e:print("PAGEERROR",e,flush=True))
     page.goto(HOST,wait_until="domcontentloaded")
     panel=wait_panel(page)
     assert_packaged_version(browser)
     logo=panel.locator(".tr-brand-logo")
     logo.wait_for()
     page.wait_for_function("()=>{const i=document.querySelector('.tr-brand-logo');return i?.complete && i.naturalWidth===48}")
     assert logo.evaluate("el=>el.src.endsWith('/icons/icon48.png')")
     assert panel.locator(".cgpt-lb-next-panel-title").evaluate("el=>getComputedStyle(el,'::before').content")== "none"
     print("PASS official extension logo loaded; legacy pseudo-icon removed",flush=True)
     composer=panel.locator("#cgpt-lb-new-message-editor")
     composer.locator("textarea").wait_for()
     assert composer.evaluate("""el=>{const r=el.shadowRoot;return r.querySelector('.timing-link').getBoundingClientRect().bottom<=r.querySelector('textarea').getBoundingClientRect().top}""")
     print("PASS timing above composer textarea",flush=True)
     composer.get_by_role("radio",name="After reply").check()
     composer.locator(".timing-link").click()
     wait=composer.get_by_role("spinbutton",name="Send after reply")
     wait.fill("21")
     wait.press("Enter")
     page.wait_for_function("""()=>document.querySelector('#cgpt-lb-new-message-editor')?.shadowRoot?.querySelector('.timing-link')?.textContent.includes('21 sec')""")
     recovery=composer.get_by_role("switch",name="Recover if stuck")
     if recovery.get_attribute("aria-checked")!="true": recovery.click()
     timeout=composer.get_by_role("spinbutton",name="Recover after")
     timeout.fill("42");timeout.press("Enter")
     page.wait_for_timeout(200)
     assert composer.get_by_role("spinbutton",name="Recover after").input_value()=="42"
     composer.get_by_role("switch",name="Recover if stuck").click()
     assert composer.get_by_role("spinbutton",name="Recover after").count()==0
     composer.get_by_role("switch",name="Recover if stuck").click()
     assert composer.get_by_role("spinbutton",name="Recover after").input_value()=="42"
     page.screenshot(path=".local/evidence/timing-after-reply.png")
     composer.get_by_role("radio",name="Timed").check()
     interval=composer.get_by_role("spinbutton",name="Send every")
     interval.fill("35");interval.press("Enter")
     page.wait_for_function("""()=>document.querySelector('#cgpt-lb-new-message-editor')?.shadowRoot?.querySelector('.timing-link')?.textContent.includes('35 min')""")
     assert composer.get_by_role("switch",name="Recover if stuck").count()==0
     page.screenshot(path=".local/evidence/timing-timed.png")
     composer.get_by_role("radio",name="After reply").check()
     assert composer.get_by_role("spinbutton",name="Send after reply").input_value()=="21"
     assert composer.get_by_role("spinbutton",name="Recover after").input_value()=="42"
     composer.locator(".timing-link").click()
     assert composer.get_by_role("spinbutton",name="Send after reply").count()==0
     assert panel.locator(".cgpt-lb-diagnostic-disclosure").is_hidden()
     print("PASS inline timing, recovery toggle, mode settings preserved and collapse",flush=True)
     composer.locator("textarea").fill("Synthetic DEV queue test")
     for mode in ["After reply","Timed","After reply","Timed"]:
      composer.get_by_role("radio",name=mode).check()
      composer.get_by_role("radio",name=mode).wait_for()
      page.wait_for_function("""mode=>{const r=document.querySelector('#cgpt-lb-new-message-editor')?.shadowRoot;return r?.querySelector('.mode[data-selected=true] span')?.textContent===mode}""",arg=mode)
      assert composer.locator("textarea").input_value()=="Synthetic DEV queue test"
      for w in [300,340,380]:
       panel.evaluate("(el,w)=>{el.style.setProperty('width',w+'px','important');el.style.setProperty('max-width',w+'px','important')}",w)
       result=composer.evaluate("""el=>{const c=el.shadowRoot.querySelector('.composer'),t=c.querySelector('.toolbar'),b=t.querySelector('.send'),m=t.querySelector('.modes');return {width:c.clientWidth,overflow:c.scrollWidth>c.clientWidth+1||t.scrollWidth>t.clientWidth+1,inside:b.getBoundingClientRect().right<=c.getBoundingClientRect().right,modeText:m.textContent.trim(),icons:m.querySelectorAll('svg').length,labels:m.querySelectorAll('span').length,order:Array.from(m.children).map(x=>x.querySelector('input').getAttribute('aria-label'))}}""")
       print("LAYOUT",mode,w,result,flush=True)
       assert not result["overflow"] and result["inside"] and result["modeText"]==mode and result["icons"]==2 and result["labels"]==1 and result["order"]==["After reply","Timed"]
      page.screenshot(path=".local/evidence/segmented-"+mode.replace(" ","-")+".png")
     composer.get_by_role("button",name="Add message to queue").click()
     page.wait_for_timeout(500)
     assert panel.locator(".cgpt-lb-next-prompt-row").count()==1
     assert composer.locator("textarea").input_value()==""
     page.screenshot(path=".local/evidence/oss-composer-queued.png")
     print("PASS queued and cleared",flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
