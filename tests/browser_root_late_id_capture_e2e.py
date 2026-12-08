"""Rapid native new chat -> blank root -> first send -> delayed ID, no reload."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version
def run():
 with tempfile.TemporaryDirectory(prefix="root-late-id-capture-") as work:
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
     capture=page.locator("#tr-native-capture");capture.wait_for()
     editor=page.locator("#prompt-textarea")
     worker=ctx.service_workers[0];key="cgptLongChatLoader.backgroundQueues.v1"
     def items(route):
      return worker.evaluate("async ({key,route})=>(await chrome.storage.local.get(key))[key]?.routes?.[route]?.state?.items||[]",{"key":key,"route":route})
     def wait_items(route,n):
      end=time.monotonic()+10
      while time.monotonic()<end:
       rows=items(route)
       if len(rows)==n:return rows
       page.wait_for_timeout(100)
      raise AssertionError(str(items(route))+" notices="+str(page.locator(".tr-inline-notice").all_text_contents()))
     # Give source a queued message; ordinary New Chat must NOT transfer it.
     editor.fill("Source queue stays in source");capture.click()
     wait_items(HOST,1)
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     epoch=page.evaluate("performance.timeOrigin")
     page.evaluate("window.__newChatGeneratedDelayMs=8000")
     page.locator("#native-new-chat").click()
     page.wait_for_function("location.pathname==='/' && !document.querySelector('#conversation article')")
     editor.fill("First native message in new chat")
     # Native form submit from an icon-only provider action (no recognizable
     # Send label / key event). The provider still accepts the first message.
     page.evaluate("""()=>{const b=document.querySelector('#send-button');b.id='composer-submit-button';b.dataset.testid='composer-submit';b.setAttribute('aria-label','Submit');b.textContent='↑'}""")
     page.locator("#composer-submit-button").click()
     # The optimistic turn exists at /; no ready-gate or reload may lose it.
     page.wait_for_function("location.pathname==='/' && window.sentMessages.length===1")
     # Optimistic first turn gets a temporary concrete ID on root, then
     # the provider replaces it with the permanent ID. The assistant may
     # already be mounted when the URL is assigned.
     page.evaluate("""()=>{const t=document.querySelector('#conversation article');t.querySelector('[data-message-author-role=user]').dataset.messageId='optimistic-user-id';const a=document.createElement('article');a.dataset.testid='conversation-turn-a1';a.dataset.messageAuthorRole='assistant';a.dataset.messageId='same-assistant-id';a.textContent='Already streaming before permanent ID';document.querySelector('#conversation').append(a)}""")
     page.wait_for_timeout(3300)
     page.evaluate("""()=>{document.querySelector('#conversation article [data-message-author-role=user]').dataset.messageId='permanent-user-id'}""")
     page.wait_for_url("**/c/generated-handoff-*",timeout=14000)
     route=page.url
     page.wait_for_timeout(2200)
     # Keep the new reply busy, so this measures capture only.
     page.evaluate("""()=>{const b=document.createElement('button');b.id='stop';b.dataset.testid='stop-button';b.setAttribute('aria-label','Stop generating');b.textContent='Stop generating';document.querySelector('#conversation').append(b)}""")
     editor.fill("New chat follow-up");capture.click()
     assert_equal(wait_items(route,1)[0]["prompt"],"New chat follow-up","new route accepts follow-up on first click")
     assert_equal(items(HOST)[0]["prompt"],"Source queue stays in source","ordinary new chat leaves source queue untouched")
     assert_equal(page.evaluate("window.sentMessages"),["First native message in new chat"],"first native send exactly once")
     assert_equal(page.evaluate("performance.timeOrigin"),epoch,"no reload")
     # Generic positional test IDs repeat across unrelated conversations.
     # Same IDs but different nested true message IDs must unblock the new route.
     page.evaluate("""()=>document.querySelector('#conversation article[data-message-author-role=assistant]')?.remove()""")
     editor.fill("");other=HOST.rsplit('/',1)[0]+"/position-reuse"
     page.evaluate("""other=>{const t=document.querySelector('#conversation article');t.querySelector('[data-message-author-role=user]').dataset.messageId='source-real-id';history.pushState({},'',other);dispatchEvent(new PopStateEvent('popstate'))}""",other)
     page.wait_for_timeout(2200)
     editor.fill("Follow-up with reused position");capture.click()
     page.wait_for_timeout(700)
     assert_equal(items(other),[],"old transcript must not admit new route capture")
     assert_equal(editor.inner_text(),"Follow-up with reused position","stale-route draft preserved")
     page.evaluate("""()=>{const t=document.querySelector('#conversation article');const n=t.cloneNode(true);n.querySelector('[data-message-author-role=user]').dataset.messageId='other-real-id';n.querySelector('[data-message-author-role=user]').textContent='Different conversation';t.replaceWith(n)}""")
     assert_equal(wait_items(other,1)[0]["prompt"],"Follow-up with reused position","single click survives URL-first hydration with reused position")
     assert_equal(page.evaluate("performance.timeOrigin"),epoch,"no reload across second route")
     # React can mount the destination before updating history. Capture the
     # source at the trusted navigation click, not the already-new DOM.
     early=HOST.rsplit('/',1)[0]+"/dom-before-url"
     page.evaluate("""early=>{const link=document.createElement('a');link.id='fixture-early-chat';link.href=early;link.textContent='Other chat';link.style.cssText='position:fixed;top:2px;left:2px;z-index:9999';document.body.append(link);link.onclick=e=>{e.preventDefault();const old=document.querySelector('#conversation article');const n=old.cloneNode(true);n.querySelector('[data-message-author-role=user]').dataset.messageId='early-real-id';n.querySelector('[data-message-author-role=user]').textContent='Destination mounted before URL';old.replaceWith(n);history.pushState({},'',early);}}""",early)
     page.locator("#fixture-early-chat").click()
     page.wait_for_url(early)
     page.wait_for_timeout(2200)
     editor.fill("Early hydration follow-up");capture.click()
     assert_equal(wait_items(early,1)[0]["prompt"],"Early hydration follow-up","already hydrated destination accepts first click")
     assert_equal(items(other)[0]["prompt"],"Follow-up with reused position","previous queue remains isolated")
     assert_equal(page.evaluate("performance.timeOrigin"),epoch,"DOM-before-URL navigation needs no reload")
     # The same trusted link fast path must still block a URL-first
     # navigation until the old concrete message IDs are gone.
     late=HOST.rsplit('/',1)[0]+"/trusted-url-first"
     page.evaluate("""late=>{const link=document.querySelector('#fixture-early-chat');link.href=late;link.onclick=e=>{e.preventDefault();history.pushState({},'',late);}}""",late)
     page.locator("#fixture-early-chat").click()
     page.wait_for_url(late)
     page.wait_for_timeout(2200)
     editor.fill("Trusted link follow-up");capture.click()
     page.wait_for_timeout(700)
     assert_equal(items(late),[],"trusted navigation cannot capture against old DOM")
     assert_equal(editor.inner_text(),"Trusted link follow-up","trusted navigation preserves blocked draft")
     page.evaluate("""()=>{const t=document.querySelector('#conversation article');const n=t.cloneNode(true);n.querySelector('[data-message-author-role=user]').dataset.messageId='late-real-id';n.querySelector('[data-message-author-role=user]').textContent='Destination mounted after URL';t.replaceWith(n)}""")
     assert_equal(wait_items(late,1)[0]["prompt"],"Trusted link follow-up","trusted URL-first click completes after hydration without retry")
     assert_equal(items(early)[0]["prompt"],"Early hydration follow-up","source queue unaffected by trusted link")
     assert_equal(page.evaluate("performance.timeOrigin"),epoch,"trusted URL-first navigation needs no reload")
     print("ROOT_LATE_ID_CAPTURE_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
