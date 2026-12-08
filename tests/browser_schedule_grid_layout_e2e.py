"""Regression for grid-based native composer with single-control footer wrappers.
Synthetic structural reproduction, not a capture of the reporter's browser."""
import pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_packaged_version,assert_equal,wait_v19_controller
from browser_skill_mentions_e2e import NATIVE,PRIVATE_PATH,wait_count,items
LAYOUT="""()=>{const f=document.querySelector('#native-form'),e=document.querySelector('#prompt-textarea'),send=document.querySelector('#send-button');
const g=document.createElement('div');g.id='native-grid';g.style.cssText='display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px;width:100%;align-items:center';
const plus=document.createElement('button');plus.type='button';plus.dataset.testid='composer-plus-btn';plus.textContent='+';
const left=document.createElement('div');left.id='native-left';left.textContent='Hoch';left.style.cssText='grid-column:1;white-space:nowrap';
const wrap=document.createElement('div');wrap.id='native-action';wrap.style.cssText='display:flex;justify-content:flex-end;align-items:center;gap:6px';wrap.append(send);
e.style.cssText='min-width:0;min-height:34px;overflow-wrap:anywhere';
f.append(g);g.append(plus,e,left,wrap);window.nativeGrid=g;
}"""
def run():
 with tempfile.TemporaryDirectory() as tmp:
  w=pathlib.Path(tmp)
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(w/"key"),"-out",str(w/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(w/"cert"),str(w/"key"));server.socket=tls.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];page.goto(HOST);assert_packaged_version(ctx);wait_v19_controller(page)
     page.evaluate(LAYOUT);page.evaluate(NATIVE,{"path":PRIVATE_PATH,"dots":False});page.evaluate("skillDraft()")
     cap=page.locator("#tr-native-capture");cap.wait_for()
     page.wait_for_timeout(1000)
     for width in (1100,580,390):
      page.set_viewport_size({"width":width,"height":720});page.wait_for_timeout(400)
      d=page.evaluate("""()=>{const g=document.querySelector('#native-grid'),c=document.querySelector('#tr-native-capture'),s=document.querySelector('#send-button'),e=document.querySelector('#prompt-textarea'),l=document.querySelector('#native-left');const a=c.getBoundingClientRect(),b=s.getBoundingClientRect();return {parent:c.parentElement.id,gridChildren:[...g.children].filter(n=>getComputedStyle(n).display!=='none').map(n=>n.id||n.tagName),sameRow:Math.abs(a.top+a.height/2-b.top-b.height/2)<3,adjacent:c.nextElementSibling===s,editorWidth:e.getBoundingClientRect().width,left:l.getBoundingClientRect().left,sendRight:b.right,viewport:innerWidth}}""")
      print("GEOMETRY",width,d,flush=True)
      assert_equal(d["parent"],"native-action","Schedule inside native action wrapper")
      assert_equal(d["gridChildren"],["BUTTON","prompt-textarea","native-left","native-action"],"no added visible grid cell")
      assert d["sameRow"] and d["adjacent"] and d["editorWidth"]>40 and d["sendRight"]<=d["viewport"],d
     cap.click();wait_count(page,1)
     assert_equal(len(items(page)),1,"skill draft queued once")
     assert_equal(page.evaluate("sentMessages"),[],"capture never sends")
     page.evaluate("finishGeneration()")
     page.locator(".tr-v19-send").first.click();page.wait_for_function("nativeSkillPaths.length===1",timeout=20000);wait_count(page,0)
     assert_equal(page.evaluate("nativeSkillPaths"),[[PRIVATE_PATH]],"native semantic tag delivered")
     print("SCHEDULE_GRID_LAYOUT_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
