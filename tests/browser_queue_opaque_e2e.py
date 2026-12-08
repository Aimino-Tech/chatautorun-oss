"""Exercise the packaged queue against scrolling text behind the composer."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,os
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_v19_controller,assert_equal,assert_packaged_version
from browser_image_queue_e2e import FIXTURE,make_png,wait_clean,wait_items
def run():
 with tempfile.TemporaryDirectory(prefix="queue-opaque-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];page.goto(HOST);wait_v19_controller(page);assert_packaged_version(ctx)
     page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
     page.add_style_tag(content="body{margin:0;font:16px system-ui} #thread-bottom{display:flex;flex-direction:column;gap:8px;position:fixed;bottom:12px;left:50%;transform:translateX(-50%);width:min(720px,95vw);z-index:10} #native-form{background:Canvas;color:CanvasText;border:1px solid #aaa;border-radius:26px;padding:16px;display:flex;gap:8px} #prompt-textarea{flex:1;min-height:26px} #conversation{min-height:200vh;padding:24px} nav{display:none}")
     page.evaluate("""()=>{const back=document.createElement('div');back.id='scrolling-response';Object.assign(back.style,{position:'fixed',inset:'0',zIndex:'0',pointerEvents:'none',font:'bold 22px/1.7 monospace',color:'#a90000',background:'#ff00ff',overflow:'hidden'});back.textContent=('RESPONSE TEXT BEHIND THE QUEUE • ').repeat(180);document.body.prepend(back)}""")
     editor=page.locator("#prompt-textarea")
     (w/"screenshot.png").write_bytes(make_png((255,0,0)))
     page.locator("#upload-image-input").set_input_files(str(w/"screenshot.png"));editor.fill("Analyze the attached screenshot in detail.");editor.press("Enter");wait_items(page,1);wait_clean(page)
     editor.fill("/queue Design a project management application");editor.press("Enter");wait_items(page,2);wait_clean(page)
     queue=page.locator("#tr-inline-composer-queue")
     assert_equal(queue.locator(".tr-v19-attachment-name").all_text_contents(),["screenshot.png"],"image row still has its filename")
     assert_equal(queue.locator(".tr-v19-row").nth(0).locator(".tr-v19-attachment-name").all_text_contents(),["screenshot.png"],"filename belongs to first row")
     assert_equal(queue.locator(".tr-v19-row").nth(1).locator(".tr-v19-attachment-name").count(),0,"text row has no attachment chip")
     assert_equal(queue.locator(".tr-v19-head-icon svg").count(),1,"reference header queue icon")
     assert_equal(queue.locator(".tr-v19-head-count").inner_text(),"2 queued","separate bold count")
     assert_equal(queue.locator(".tr-v19-image-row .tr-v19-edit").is_enabled(),True,"image prompt is editable without replacing attachments")
     # Preserve an unrelated native draft and attached image reference on edit.
     editor.fill("Unrelated native draft")
     queue.locator(".tr-v19-image-row .tr-v19-edit").click()
     page.locator(".tr-v19-save").wait_for()
     assert_equal(editor.inner_text(),"Analyze the attached screenshot in detail.","native editor loads original image prompt")
     editor.fill("Updated screenshot analysis")
     page.locator(".tr-v19-save").click()
     try:page.wait_for_function("!document.querySelector('.tr-v19-save')",timeout=10000)
     except Exception:
      print("EDIT_DIAGNOSTIC",page.evaluate("""()=>({notice:document.querySelector('.tr-inline-notice')?.textContent,editor:document.querySelector('#prompt-textarea')?.innerText,queue:JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]})"""),flush=True)
      raise
     assert_equal(editor.inner_text(),"Unrelated native draft","restore unrelated native draft after image prompt edit")
     assert_equal(queue.locator(".tr-v19-image-row .tr-v19-attachment-name").all_text_contents(),["screenshot.png"],"image filename preserved after edit")
     assert_equal(queue.locator(".tr-v19-image-row .tr-v19-preview").inner_text(),"Updated screenshot analysis","image prompt edit persisted")
     editor.fill("")

     # A screenshot pixel in the top padding must be exactly the queue surface,
     # even while a high-contrast response is painted behind it.
     from PIL import Image
     import io
     out=pathlib.Path(os.environ.get("AIMINO_EVIDENCE_DIR","/tmp"));out.mkdir(parents=True,exist_ok=True)
     for theme,expected,ink in [("light",(243,243,243),"rgb(32, 32, 32)"),("dark",(33,33,33),"rgb(243, 243, 243)")]:
      page.emulate_media(color_scheme="dark" if theme=="light" else "light")
      page.evaluate("(theme)=>{document.documentElement.className=theme;document.documentElement.style.colorScheme=theme}",theme)
      for width in [960,390]:
       page.set_viewport_size({"width":width,"height":650});page.wait_for_timeout(400)
       styles=queue.evaluate("e=>({background:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color,opacity:getComputedStyle(e).opacity,zIndex:getComputedStyle(e).zIndex,position:getComputedStyle(e).position})")
       assert_equal(styles["background"],"rgb("+", ".join(map(str,expected))+")",f"{theme} {width}px solid background")
       assert_equal(styles["color"],ink,f"{theme} {width}px readable foreground")
       assert_equal(styles["opacity"],"1",f"{theme} {width}px fully opaque")
       rect=queue.bounding_box()
       form=page.locator("#native-form").bounding_box()
       assert abs(form["y"]-(rect["y"]+rect["height"]))<=1.5,(rect,form,"queue must touch native form")
       assert_equal(queue.locator(".tr-v19-preview").first.evaluate("e=>getComputedStyle(e).whiteSpace"),"nowrap","image prompt is one line")
       if width==960:
        for selector in [".tr-v19-stepper",".tr-v19-edit",".tr-v19-send",".tr-v19-remove"]:
         boxes=[row.locator(selector).bounding_box() for row in queue.locator(".tr-v19-row").all()]
         assert abs(boxes[0]["x"]-boxes[1]["x"])<=1,(selector,boxes)
        assert_equal(round(queue.locator(".tr-v19-stepper").first.bounding_box()["width"]),76,"repeat control width")
        assert_equal(round(queue.locator(".tr-v19-stepper").first.bounding_box()["height"]),38,"repeat control height")
       image=Image.open(io.BytesIO(page.screenshot())).convert("RGB")
       pixel=image.getpixel((int(rect["x"]+rect["width"]/2),int(rect["y"]+3)))
       assert_equal(pixel,expected,f"{theme} {width}px rendered pixel occludes response")
       assert 0<=rect["x"] and rect["x"]+rect["width"]<=width+1,rect
       assert_equal(queue.evaluate("e=>e.nextElementSibling.id"),"native-form","queue remains immediately above composer")
       page.screenshot(path=str(out/f"queue-opaque-{theme}-{width}.png"))
     print("OPAQUE_QUEUE_BROWSER_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
