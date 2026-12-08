"""Real MV3 Chromium with isolated TLS fixture; not live ChatGPT UAT."""
import base64, hashlib, http.server, pathlib, ssl, subprocess, tempfile, threading, struct, zlib, os
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,wait_v19_controller,get_queue
PNG=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2YQAAAAASUVORK5CYII=")
FIXTURE="""() => {
 const form=document.querySelector('#native-form'), editor=document.querySelector('#prompt-textarea');
 const root=document.createElement('div');root.id='thread-bottom';form.before(root);root.append(form);
 const input=document.createElement('input');input.type='file';input.id='upload-image-input';input.accept='*/*';input.multiple=true;document.body.append(input);
 const previews=document.createElement('div');root.prepend(previews);
 let files=[];
 function render(){previews.replaceChildren();files.forEach((f,i)=>{
   const row=document.createElement('div');row.dataset.testid=f.type.startsWith('image/')?'composer-image-preview':'composer-file-preview';if(f.type.startsWith('image/')){const img=document.createElement('img');img.src=URL.createObjectURL(f);img.width=42;img.height=42;row.append(img);}else{const label=document.createElement('span');label.title=f.name;label.textContent=f.name;row.append(label);}
   const b=document.createElement('button');b.type='button';b.setAttribute('title',f.type.startsWith('image/')?'Remove attachment':'Remove');b.textContent=f.name;
   if(window.pdfThumbnailPreview&&!f.type.startsWith('image/')){delete row.dataset.testid;row.className='relative rounded-xl';const label=row.firstChild;label.removeAttribute('title');label.className='truncate';label.textContent=f.name.slice(0,18)+'…';const img=document.createElement('img');img.src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2YQAAAAASUVORK5CYII=';row.prepend(img);b.removeAttribute('title');b.textContent='';b.setAttribute('aria-label',f.name+' entfernen');}

   if(window.fixtureIconOnlyAttachment&&f.type.startsWith('image/')){delete row.dataset.testid;b.removeAttribute('title');b.textContent='';b.setAttribute('aria-label',window.fixtureAttachmentLocale||'添付を外す');b.innerHTML='<svg width="20" height="20"><use href="#codex-icon-x-light-20"></use></svg>';}
   if(window.fixtureObservedCard){
     delete row.dataset.testid;
     row.className='composer-attachment-surface relative inline-flex';
     row.setAttribute('role','button');row.setAttribute('aria-haspopup','dialog');row.setAttribute('aria-label','displayed-screenshot.webp');
     const image=row.querySelector('img');image.alt='displayed-screenshot.webp';
     const span=document.createElement('span');span.className='composer-attachment-surface';row.prepend(span);span.append(image);
     b.removeAttribute('title');b.setAttribute('aria-label','displayed-screenshot.webp entfernen');
     b.style.opacity='0';b.style.pointerEvents='none';
     b.innerHTML='<svg width="12" height="12"><use href="/icons.svg#codex-icon-xmark-md-light-12"></use></svg>';
     row.addEventListener('click',e=>{if(e.target===row)window.fixtureWrongPreview=true;});
   }
   b.addEventListener('click',()=>{if(window.ignoreRemove)return;setTimeout(()=>{files.splice(i,1);render();},350);});row.append(b);previews.append(row);
 });}
 input.addEventListener('change',()=>{files.push(...input.files);input.value='';render();});
 window.addMarkdownPicker=()=>{input.accept='image/*';const other=document.createElement('input');other.type='file';other.multiple=true;other.id='upload-document-input';other.accept='.md,.pdf,.zip,.txt';document.body.append(other);other.addEventListener('change',()=>{files.push(...other.files);other.value='';render();});};
 window.fixtureAcceptAttachmentEvent=e=>{const incoming=[...(e.clipboardData||e.dataTransfer).files];if(incoming.length){e.preventDefault();files.push(...incoming);render();}};
 editor.addEventListener('paste',window.fixtureAcceptAttachmentEvent);
 window.fixtureObservedComposer=()=>{
  window.fixtureObservedCard=true;previews.dataset.composerAttachments='';previews.dataset.visibleAttachments='';
  form.prepend(previews);form.prepend(input);input.id='_r_q_';input.accept='image/*,video/*';
  const camera=document.createElement('input');camera.type='file';camera.id='_r_o_';camera.accept='image/*';camera.setAttribute('capture','environment');camera.addEventListener('change',()=>window.fixtureWrongCamera=true);form.prepend(camera);
  form.dataset.chatgptComposer='';form.dataset.composerPlacement='thread';
  editor.classList.add('ProseMirror');editor.dataset.composerMarkdown='';
 };
 // Sanitized hierarchy from the 2026-12-03 reporter snapshot.
 // Keep the entire relationship between picker, surface, attachment strip,
 // responsive footer, rich editor and native action, not just the card.
 window.fixtureFullObservedComposer=()=>{
  window.fixtureObservedComposer();
  editor.removeAttribute('id');editor.setAttribute('role','textbox');
  editor.setAttribute('aria-multiline','true');
  editor.setAttribute('aria-label','ChatGPT fragen');
  const box=(parent,tag,attrs)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n;};
  const outer=box(form,'div',{class:'contents'});
  const inputs=box(outer,'div',{class:'relative w-full flex-col gap-2 flex'});
  inputs.append(form.querySelector('[capture]'),input);
  const photo=box(inputs,'input',{id:'_r_p_',type:'file',accept:'image/*',multiple:'',class:'hidden'});
  const any=box(inputs,'input',{id:'_r_n_',type:'file',multiple:'',class:'hidden'});
  for(const picker of [photo,any])picker.addEventListener('change',()=>{files.push(...picker.files);picker.value='';render();});
  for(const picker of inputs.querySelectorAll('input'))picker.style.display='none';
  const shell=box(inputs,'div',{});
  const grid=box(shell,'div',{class:'grid min-w-0'});
  const fieldset=box(grid,'fieldset',{class:'min-w-0 border-0 p-0'});
  const surface=box(fieldset,'div',{'data-composer-layout':'multiline','data-composer-overflow':'auto','data-composer-density':'default','data-composer-surface-variant':'default',role:'presentation'});
  const body=box(surface,'div',{'data-composer-body':'','data-composer-expandable':''});
  const strip=box(body,'div',{'data-composer-attachments':'','data-visible-attachments':'','data-composer-spacing':'default'});
  previews.removeAttribute('data-composer-attachments');previews.removeAttribute('data-visible-attachments');previews.className='flex items-end gap-2 p-1 flex-wrap';strip.append(previews);
  const footer=box(body,'div',{'data-composer-footer-responsive':'','data-composer-rows':'stacked'});
  const wrapper=box(footer,'div',{}),contents=box(wrapper,'div',{class:'contents'});
  const editorHost=box(contents,'div',{'data-composer-layout':'multiline','data-composer-input-variant':'default','data-composer-input':''});
  const rich=box(editorHost,'div',{'data-rich-text-layout':'multiline',role:'presentation','data-composer-input-layout':'multiline'});
  editor.style.cssText='min-height:40px;min-width:120px';rich.append(editor);
  const actions=box(footer,'div',{'data-composer-action-bar':''});actions.append(form.querySelector('#send-button'));
  // Synthetic visual treatment; no original CSS, image or account data.
  window.fixtureObservedStrip=strip;
 };
 window.fixtureNativeFiles=()=>files.map(f=>f.name);
 window.fixtureImages=[];
 form.addEventListener('submit',e=>{
   if(!files.length)return;
   e.preventDefault();e.stopImmediatePropagation();
   const text=window.__fixtureSerializeRenderedText?editor.innerText:editor.textContent;const record={text,files:files.map(f=>({name:f.name,size:f.size,type:f.type}))};window.fixtureImages.push(record);Promise.all(files.map(async f=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join(''))).then(d=>record.hashes=d);
   if(window.ignoreImageSend)return;
   const turn=document.createElement('article');turn.dataset.messageAuthorRole='user';turn.dataset.messageId='image-test-'+window.fixtureImages.length;turn.dataset.testid='conversation-turn-image-'+window.fixtureImages.length;
   const body=document.createElement('div');body.dataset.messageAuthorRole='user';body.textContent=text;
   for(const f of files){if(f.type.startsWith('image/')){const img=document.createElement('img');img.src=URL.createObjectURL(f);body.append(img);}else{const chip=document.createElement('span');chip.dataset.testid='file-attachment';chip.textContent=f.name;
 if(window.genericDocumentCard){const card=document.createElement('div');card.className='flex items-center rounded-xl border';const icon=document.createElement('span');icon.setAttribute('aria-hidden','true');const details=document.createElement('div');const label=document.createElement('div');label.className='truncate';const actual=window.wrongDocumentReceipt?'other-'+f.name:window.renamedDocumentReceipt?f.name.replace(/[.][^.]+$/,m=>'(6)'+m):f.name;label.textContent=window.opaqueDocumentReceipt?actual.slice(0,22)+'…':actual;const kind=document.createElement('div');kind.textContent=f.name.split('.').at(-1).toUpperCase();details.append(label,kind);card.append(icon,details);if(window.delayedDocumentReceipt)setTimeout(()=>turn.prepend(card),2200);else turn.append(card);}
 else if(window.documentCardReceipt){const card=document.createElement('button');card.type='button';card.dataset.testid='file-attachment-card';const label=document.createElement('span');label.title=window.wrongDocumentReceipt?'other-'+f.name:f.name;label.textContent=f.name.slice(0,12)+'…';const kind=document.createElement('span');kind.textContent=f.name.split('.').at(-1).toUpperCase();card.append(label,kind);turn.append(card);}
 else body.append(chip);}}
   if(window.opaqueDocumentReceipt){body.className='whitespace-pre-wrap';const controls=document.createElement('div');controls.setAttribute('aria-label','Message actions');controls.textContent='Copy Share Edit';turn.append(body,controls);}else turn.append(body);document.querySelector('#conversation').append(turn);files=[];render();editor.textContent='';
 },true);
}"""
def make_png(rgb):
 def chunk(t,v):return struct.pack(">I",len(v))+t+v+struct.pack(">I",zlib.crc32(t+v)&0xffffffff)
 return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(bytes([0,*rgb])))+chunk(b"IEND",b"")
def state(page):
 return (get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[])
def wait_items(page,n):
 page.wait_for_function("""n=>(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).length===n""",arg=n,timeout=12000)
def wait_clean(page):
 page.wait_for_function("""()=>!document.querySelector('[data-testid=composer-image-preview]')&&!document.querySelector('#prompt-textarea').innerText.trim()&&!(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).some(i=>i.attachmentTransferPending)""",timeout=12000)
def add_reply(page,idx):
 page.evaluate("""n=>{const a=document.createElement('article');a.dataset.testid='conversation-turn-assistant-mixed-'+n;a.dataset.messageAuthorRole='assistant';a.textContent='Completed reply '+n;document.querySelector('#conversation').append(a);}""",idx)
def assert_minimize(page,expected_rows,label):
 before=state(page)
 expand=page.locator(".tr-v19-expand")
 count=page.locator(".tr-v19-head-count")
 assert_equal(expand.get_attribute("aria-expanded"),"true",label+" initially expanded")
 expand.click()
 page.locator(".tr-v19-row").first.wait_for(state="detached",timeout=3000)
 assert_equal(expand.get_attribute("aria-expanded"),"false",label+" collapsed")
 assert_equal(count.get_attribute("aria-expanded"),"false",label+" count agrees")
 page.wait_for_timeout(1200)
 assert_equal(page.locator(".tr-v19-row").count(),0,label+" stays collapsed across scheduler updates")
 assert_equal(page.locator(".tr-v19-attachment").count(),0,label+" all attachment rows hidden")
 assert_equal(state(page),before,label+" queued messages and attachments unchanged")
 assert_equal(page.locator("#send-button").is_visible(),True,label+" native Send remains visible")
 count.click()
 page.wait_for_function("n=>document.querySelectorAll('.tr-v19-row').length===n",arg=expected_rows,timeout=3000)
 assert_equal(expand.get_attribute("aria-expanded"),"true",label+" expand via count")
 assert_equal(state(page),before,label+" re-open does not change queue")
 assert_equal(page.evaluate("window.sentMessages.length+window.fixtureImages.length"),0,label+" toggle never sends")

def minimize(ctx,w):
 for stuck_case in (False,True):
  page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/image-collapse-"+str(stuck_case).lower());wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
  (w/"collapse.png").write_bytes(PNG)
  page.locator("#upload-image-input").set_input_files(str(w/"collapse.png"))
  if stuck_case:page.evaluate("window.ignoreRemove=true")
  page.wait_for_function("""()=>{const b=document.querySelector('#tr-native-capture');return b.dataset.ready==='true'&&getComputedStyle(b).backgroundColor===getComputedStyle(document.querySelector('#send-button')).backgroundColor}""",timeout=6000)
  assert_equal(page.locator("#prompt-textarea").inner_text(),"","image-only draft lights up Queue")
  page.evaluate("""()=>{const e=document.createElement('span');e.dataset.testid='uploading';document.querySelector('#thread-bottom').append(e);window.testUpload=e}""")
  page.wait_for_function("""()=>document.querySelector('#tr-native-capture').dataset.ready==='false'""",timeout=6000)
  page.evaluate("window.testUpload.remove()")
  page.wait_for_function("""()=>document.querySelector('#tr-native-capture').dataset.ready==='true'""",timeout=6000)
  page.locator("#prompt-textarea").fill("Image minimize regression")
  page.locator("#prompt-textarea").press("Alt+q");wait_items(page,1)
  assert_equal(state(page)[0]["attachments"][0]["name"],"collapse.png","Alt+Q queues attachment with prompt")
  if stuck_case:page.wait_for_timeout(6500)
  else:wait_clean(page)
  assert_equal(bool(state(page)[0].get("attachmentTransferPending")),stuck_case,"expected transfer state")
  assert_minimize(page,1,"pending transfer" if stuck_case else "completed transfer")
  if stuck_case:
   assert_equal(page.locator(".tr-v19-review").is_visible(),True,"review reachable after reopening")
   page.locator(".tr-v19-expand").click()
   assert_equal(page.locator(".tr-inline-summary").get_attribute("data-warning"),"true","collapsed warning stays visible")
   assert_equal(state(page)[0].get("attachmentTransferPending"),True,"collapse does not unlock transfer")
  page.close()
 print("IMAGE_QUEUE_MINIMIZE_PASS",flush=True)

def mixed(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/image-mixed");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea")
 editor.fill("/queue First text only");editor.press("Enter");wait_items(page,1);wait_clean(page)
 red=make_png((255,0,0));blue=make_png((0,0,255));(w/"red.png").write_bytes(red);(w/"blue.png").write_bytes(blue)
 page.locator("#upload-image-input").set_input_files([str(w/"red.png"),str(w/"blue.png")])
 editor.fill("Second contains images");page.locator("#tr-native-capture").click();wait_items(page,2);wait_clean(page)
 editor.fill("/queue Third text only");editor.press("Enter");wait_items(page,3);wait_clean(page)
 items=state(page)
 assert_equal([i["prompt"] for i in items],["First text only","Second contains images","Third text only"],"mixed queue ordering")
 assert_equal([len(i.get("attachments",[])) for i in items],[0,2,0],"attachments belong exclusively to second item")
 assert_equal(page.locator(".tr-v19-image-row .tr-v19-attachment-name").all_text_contents(),["red.png","blue.png"],"correct owning row renders attachment chips")
 page.locator(".tr-v19-image-row .tr-v19-edit").click()
 page.locator(".tr-v19-save").wait_for()
 assert_equal(page.locator("form .tr-v19-edit-attachments .tr-v19-attachment-name").all_text_contents(),["red.png","blue.png"],"edit composer displays exact saved attachments")
 assert_equal(page.locator("#prompt-textarea .tr-v19-edit-attachments").count(),0,"attachments outside editable text")
 assert_equal(editor.inner_text(),"Second contains images","attachment metadata not inserted into prompt")
 editor.fill("Edited image prompt")
 page.locator(".tr-v19-save").click()
 page.wait_for_function("!document.querySelector('.tr-v19-save')")
 assert_equal(state(page)[1]["prompt"],"Edited image prompt","edited image prompt persisted")
 assert_equal(state(page)[1]["attachments"],items[1]["attachments"],"edit preserves exact attachment references")
 assert_equal(page.locator("form .tr-v19-edit-attachments").count(),0,"edit attachments removed from composer on Save")

 page.screenshot(path=os.environ.get("SB11_IMAGE_EVIDENCE","/tmp/sb11-image-v36-mixed.png"))
 page.evaluate("finishGeneration()")
 page.wait_for_function("window.sentMessages.length===1",timeout=25000)
 assert_equal(page.evaluate("window.sentMessages"),["First text only"],"first text message sent without any image")
 assert_equal(page.evaluate("window.fixtureImages.length"),0,"no wrong-message attachment submission")
 add_reply(page,1)
 page.wait_for_function("window.fixtureImages.length===1",timeout=30000)
 page.wait_for_function("window.fixtureImages[0].hashes?.length===2")
 assert_equal(page.evaluate("window.fixtureImages[0].text"),"Edited image prompt","edited second prompt delivered with original files")
 assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(red).hexdigest(),hashlib.sha256(blue).hexdigest()],"second message receives exact distinct image bytes")
 add_reply(page,2)
 page.wait_for_function("window.sentMessages.length===2",timeout=30000)
 assert_equal(page.evaluate("window.sentMessages"),["First text only","Third text only"],"third message is text only")
 assert_equal(page.evaluate("window.fixtureImages.length"),1,"one image-bearing send in mixed queue")
 page.close()
def stuck(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/image-stuck");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea")
 editor.fill("/queue First text only");editor.press("Enter");wait_items(page,1);wait_clean(page)
 page.locator("#upload-image-input").set_input_files(str(w/"red.png"))
 page.evaluate("window.ignoreRemove=true")
 editor.fill("Image belongs here");page.locator("#tr-native-capture").click();wait_items(page,2)
 page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[1].attachmentTransferPending===true""")
 page.evaluate("finishGeneration()");page.wait_for_timeout(6500)
 assert_equal(page.evaluate("window.sentMessages.length+window.fixtureImages.length"),0,"stuck attachment blocks all scheduled dispatch")
 assert_equal(page.evaluate("window.fixtureNativeFiles()"),["red.png"],"failed native remove preserves image")
 page.evaluate("window.ignoreRemove=false");page.locator("[title='Remove attachment']").click()
 page.wait_for_function("window.fixtureNativeFiles().length===0")
 editor.fill("/queue Fresh text after removing attachment");editor.press("Enter")
 wait_items(page,3)
 assert_equal(state(page)[2]["prompt"],"Fresh text after removing attachment","new text queued after failed transfer")
 assert_equal(bool(state(page)[2].get("attachments")),False,"new text never inherits stale attachment")
 assert_equal(any(i.get("attachmentTransferPending") for i in state(page)),True,"empty composer is not proof of transfer")
 page.locator(".tr-v19-review").click();page.locator(".tr-local-confirm-accept").click()
 page.wait_for_function("""()=>!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items.some(i=>i.attachmentTransferPending)""",timeout=10000)
 assert_equal(any(i.get("attachmentTransferPending") for i in state(page)),False,"explicit review releases verified unsent transfer")
 page.close()
def manual_after_stuck(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/image-manual-after-stuck");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea")
 page.locator("#upload-image-input").set_input_files(str(w/"red.png"))
 page.evaluate("window.ignoreRemove=true")
 editor.fill("Native attachment after failed transfer");page.locator("#tr-native-capture").click();wait_items(page,1)
 page.wait_for_timeout(6500)
 assert_equal(state(page)[0].get("attachmentTransferPending"),True,"failed transfer durably fenced")
 page.evaluate("finishGeneration()")
 page.locator("#send-button").click()
 page.wait_for_function("window.fixtureImages.length===1",timeout=5000)
 assert_equal(page.evaluate("window.fixtureImages[0].text"),"Native attachment after failed transfer","native Send works despite unresolved transfer")
 assert_equal(page.evaluate("window.fixtureImages[0].files.map(f=>f.name)"),["red.png"],"native attachment retained")
 page.wait_for_timeout(1800)
 assert_equal(state(page)[0].get("attachmentTransferPending"),True,"native Send never releases queued duplicate")
 page.reload();wait_v19_controller(page);page.evaluate(FIXTURE);page.evaluate("finishGeneration()")
 page.wait_for_timeout(2000)
 assert_equal(state(page)[0].get("attachmentTransferPending"),True,"reload never releases ambiguous copy")
 assert_equal(page.evaluate("window.sentMessages.length+window.fixtureImages.length"),0,"reload never replays native attachment")
 page.locator(".tr-v19-remove").click();page.locator(".tr-local-confirm-accept").click();wait_items(page,0)
 assert_equal(page.evaluate("window.sentMessages.length+window.fixtureImages.length"),0,"discard never sends")
 page.close()

def document_file(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/document-file");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea");data=b"# Markdown regression\n\nPreserve exact bytes.\n"
 (w/"report.md").write_bytes(data)
 page.evaluate("window.addMarkdownPicker()")
 page.evaluate("""()=>{window.mdEvents=[];window.addEventListener('change',e=>window.mdEvents.push({trusted:e.isTrusted,files:Array.from(e.target.files||[]).map(f=>({name:f.name,type:f.type}))}),true)}""")
 page.locator("#upload-document-input").set_input_files(str(w/"report.md"))
 print("MARKDOWN_PICKER",page.evaluate("window.mdEvents"),flush=True)
 editor.fill("/queue Read this document");editor.press("Enter");wait_items(page,1);wait_clean(page)
 assert_equal(state(page)[0]["attachments"][0]["name"],"report.md","Markdown captured from second picker")
 assert_equal(page.evaluate("window.fixtureImages.length"),0,"document capture never sends")
 page.evaluate("finishGeneration()")
 page.wait_for_function("window.fixtureImages[0]?.hashes?.length===1",timeout=30000)
 assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"document bytes restored exactly")
 wait_items(page,0)
 assert_equal(page.evaluate("window.fixtureImages.length"),1,"document confirmed once")
 page.close()

def mixed_types(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/mixed-types");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea");page.evaluate("window.addMarkdownPicker()")
 files={"mix.png":PNG,"mix.md":b"# Notes\n","mix.pdf":b"%PDF-1.4\n%%EOF\n","mix.zip":bytes([80,75,5,6])+bytes(18)}
 for name,data in files.items():(w/name).write_bytes(data)
 page.locator("#upload-image-input").set_input_files(str(w/"mix.png"))
 page.locator("#upload-document-input").set_input_files([str(w/name) for name in files if name!="mix.png"])
 editor.fill("/queue Review mixed attachments");editor.press("Enter");wait_items(page,1);wait_clean(page)
 assert_equal([a["name"] for a in state(page)[0]["attachments"]],list(files),"mixed document/image order captured")
 page.evaluate("finishGeneration()")
 page.wait_for_function("window.fixtureImages[0]?.hashes?.length===4",timeout=35000)
 assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(v).hexdigest() for v in files.values()],"mixed MIME types exact bytes")
 wait_items(page,0)
 assert_equal(page.evaluate("window.fixtureImages.length"),1,"mixed MIME types confirmed once")
 page.close()

def rejected_upload(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/rejected-upload");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea");(w/"rejected.md").write_bytes(b"Rejected upload")
 page.locator("#upload-image-input").set_input_files(str(w/"rejected.md"))
 page.evaluate("""()=>{const e=document.createElement('div');e.dataset.testid='upload-error';document.querySelector('#thread-bottom').append(e);window.failedUpload=e;}""")
 editor.fill("/queue Rejected attachment");editor.press("Enter");page.wait_for_timeout(1000)
 assert_equal(len(state(page)),0,"rejected upload not queued prematurely")
 page.locator("[title='Remove']").click();page.evaluate("window.failedUpload.remove()")
 page.wait_for_function("window.fixtureNativeFiles().length===0")
 editor.fill("/queue Fresh draft after rejected upload");editor.press("Enter")
 wait_items(page,1)
 assert_equal(state(page)[0]["prompt"],"Fresh draft after rejected upload","new draft works after rejected upload")
 assert_equal(bool(state(page)[0].get("attachments")),False,"no stale attachment on fresh draft")
 assert_equal(page.evaluate("window.fixtureImages.length+window.sentMessages.length"),0,"no native fallthrough")
 page.close()

def edit_add_attachment(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/edit-add-attachment");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea")
 editor.fill("Original queued text");page.locator("#tr-native-capture").click();wait_items(page,1);wait_clean(page)
 original=state(page)[0]
 data=b"Exact attachment bytes after editing."
 (w/"added.txt").write_bytes(data)
 editor.fill("Independent personal draft")
 page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
 page.locator("#upload-image-input").set_input_files(str(w/"added.txt"))
 editor.fill("Revised queued text")
 page.evaluate("""()=>{const p=document.createElement('span');p.dataset.testid='uploading';p.id='edit-pending-upload';document.querySelector('#thread-bottom').prepend(p)}""")
 page.locator(".tr-v19-save").click()
 page.wait_for_timeout(300)
 assert_equal(page.locator(".tr-v19-save").count(),1,"pending upload keeps edit open")
 assert_equal(state(page)[0]["prompt"],original["prompt"],"pending upload never commits text-only edit")
 assert_equal(page.evaluate("window.fixtureNativeFiles()"),["added.txt"],"pending upload retains native file")
 page.evaluate("document.querySelector('#edit-pending-upload').remove()")
 page.locator(".tr-v19-save").click()
 try:page.wait_for_function("""()=>{const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname];return q?.items?.[0]?.attachments?.length===1&&!q.items[0].attachmentTransferPending&&!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')}""",timeout=12000)
 except Exception:
  print("EDIT_ADD_DIAG",state(page),editor.inner_text(),page.locator(".tr-inline-notice").all_text_contents(),page.locator(".tr-v19-save").count(),page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),page.evaluate("window.fixtureNativeFiles()"),flush=True);raise
 revised=state(page)[0]
 assert_equal(len(state(page)),1,"attachment edit never creates a second message")
 assert_equal(revised["id"],original["id"],"same queue identity")
 assert_equal(revised["repeatRemaining"],original["repeatRemaining"],"repeat count preserved")
 assert_equal(revised["prompt"],"Revised queued text","text updated")
 assert_equal(revised["attachments"][0]["name"],"added.txt","new file persisted")
 assert_equal(editor.inner_text(),"Independent personal draft","original native draft restored")
 assert_equal(page.evaluate("window.fixtureNativeFiles()"),[],"native file previews cleared")
 assert_equal(page.evaluate("window.fixtureImages.length+window.sentMessages.length"),0,"no send during edit")
 # Append another attachment to a message with an already saved file.
 extra=make_png((12,34,56));(w/"extra.png").write_bytes(extra)
 page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
 page.locator("#upload-image-input").set_input_files(str(w/"extra.png"))
 page.locator(".tr-v19-save").click()
 page.wait_for_function("""()=>{const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname];return q?.items?.[0]?.attachments?.length===2&&!q.items[0].attachmentTransferPending&&!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')}""",timeout=12000)
 assert_equal(state(page)[0]["attachments"][0],revised["attachments"][0],"adding another file preserves original reference")
 revised=state(page)[0]
 assert_equal([a["name"] for a in revised["attachments"]],["added.txt","extra.png"],"saved and newly added file order preserved")
 # Cancel a subsequent edit with a newly added file, preserving stored files.
 page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
 (w/"cancelled.txt").write_bytes(b"Discard this")
 page.locator("#upload-image-input").set_input_files(str(w/"cancelled.txt"))
 editor.fill("Cancelled revision")
 page.locator(".tr-v19-edit-cancel").click()
 page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=10000)
 assert_equal(state(page)[0]["attachments"],revised["attachments"],"Cancel preserves stored file only")
 assert_equal(state(page)[0]["prompt"],revised["prompt"],"Cancel preserves stored prompt")
 assert_equal(editor.inner_text(),"Independent personal draft","Cancel restores native draft")
 assert_equal(page.evaluate("window.fixtureNativeFiles()"),[],"Cancel removes newly added native file")
 editor.fill("");page.evaluate("finishGeneration()")
 page.wait_for_function("window.fixtureImages.length===1",timeout=30000)
 page.wait_for_function("window.fixtureImages[0].hashes?.length===2")
 assert_equal(page.evaluate("window.fixtureImages[0].text"),"Revised queued text","edited prompt delivered")
 assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest(),hashlib.sha256(extra).hexdigest()],"exact new attachment bytes delivered")
 print("EDIT_ADD_ATTACHMENT_PASS",flush=True);page.close()
def edit_remove_and_boost(ctx,w,stable_only=False):
 from browser_queue_e2e import configure_fixture_mode
 for boost in ((False,) if stable_only else (False,True)):
  page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/edit-remove-"+str(boost).lower());wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
  if boost:
   configure_fixture_mode(ctx,page,"boost")
   page.add_style_tag(content="#prompt-textarea{white-space:pre-wrap;overflow-wrap:anywhere}")
   page.evaluate("window.__fixtureSerializeRenderedText=true")
  editor=page.locator("#prompt-textarea")
  editor.fill("Original instruction");page.locator("#tr-native-capture").click();wait_items(page,1);wait_clean(page)
  original=state(page)[0];data=b"retain me";(w/"retain.txt").write_bytes(data);(w/"remove.png").write_bytes(PNG)
  editor.fill("Personal draft")
  page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
  page.locator("#upload-image-input").set_input_files([str(w/"retain.txt"),str(w/"remove.png")])
  editor.fill("Updated instruction");page.locator(".tr-v19-save").click()
  page.wait_for_function("""()=>{const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname];return q?.items?.[0]?.attachments?.length===2&&!q.items[0].attachmentTransferPending&&!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')}""",timeout=12000)
  with_files=state(page)[0]
  assert_equal(with_files["id"],original["id"],"same identity after attachment edit")
  if boost:
   assert_equal(with_files["captureMeta"]["boost"],original["captureMeta"]["boost"],"Boost metadata retained")
   assert_equal(with_files["captureMeta"]["originalPrompt"],"Updated instruction","Boost original prompt updated")
   assert "Updated instruction" in with_files["prompt"]
  page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
  page.get_by_role("button",name="Remove saved file: remove.png").click()
  assert_equal(page.locator(".tr-v19-edit-attachments .tr-v19-attachment-name").all_text_contents(),["retain.txt"],"staged removal hides only selected file")
  assert_equal(state(page)[0]["attachments"],with_files["attachments"],"staging does not change durable queue")
  page.locator(".tr-v19-edit-cancel").click()
  page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')")
  assert_equal(state(page)[0]["attachments"],with_files["attachments"],"Cancel restores saved file")
  page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
  page.get_by_role("button",name="Remove saved file: remove.png").click()
  page.locator(".tr-v19-save").click()
  page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')")
  assert_equal(state(page)[0]["attachments"],with_files["attachments"][:1],"Save removes only selected file")
  assert_equal(editor.inner_text(),"Personal draft","personal draft restored")
  # Test removal of last file with text remains valid.
  page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
  page.get_by_role("button",name="Remove saved file: retain.txt").click()
  page.locator(".tr-v19-save").click()
  page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')")
  assert_equal(bool(state(page)[0].get("attachments")),False,"remove last file produces text-only row")
  assert_equal(state(page)[0]["id"],original["id"],"remove last file retains identity")
  # Restore an attachment, then actually deliver the mode-aware message.
  page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for()
  page.locator("#upload-image-input").set_input_files(str(w/"retain.txt"))
  page.locator(".tr-v19-save").click()
  page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=12000)
  item=state(page)[0];editor.fill("");page.evaluate("finishGeneration()")
  page.wait_for_function("window.fixtureImages.length===1",timeout=35000)
  page.wait_for_function("window.fixtureImages[0].hashes?.length===1")
  assert_equal(page.evaluate("window.fixtureImages[0].text"),item["prompt"],"mode-aware exact prompt delivered")
  assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"remaining attachment delivered byte exact")
  page.wait_for_function("""()=>!(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).length""",timeout=10000)
  page.close()
 print("EDIT_REMOVE_AND_BOOST_PASS",flush=True)
def stale_attachment(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/stale-native-attachment");wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 editor=page.locator("#prompt-textarea")
 (w/"previous.png").write_bytes(PNG)
 page.locator("#upload-image-input").set_input_files(str(w/"previous.png"))
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'")
 # A trusted native send clears the provider attachments without a remove
 # button event. The previous File cache must not poison the next text.
 editor.fill("Native image message");page.locator("#send-button").click()
 page.wait_for_function("window.fixtureImages.length===1&&window.fixtureNativeFiles().length===0")
 editor.fill("Fresh text immediately after native image");editor.press("Alt+q")
 wait_items(page,1)
 assert_equal(state(page)[0]["prompt"],"Fresh text immediately after native image","fresh text captured on first attempt")
 assert_equal(bool(state(page)[0].get("attachments")),False,"no stale attachment inherited")
 assert_equal(page.evaluate("window.fixtureImages.length"),1,"no duplicate attachment send")
 page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
 page.evaluate("""()=>{const history=document.createElement('article');history.dataset.messageAuthorRole='user';history.dataset.testid='conversation-turn-old-image';history.innerHTML='<img alt="Old attachment"><button type="button" aria-label="Remove attachment">Old</button><span data-testid="upload-error">Old upload</span>';document.querySelector('#thread-bottom').prepend(history)}""")
 editor.fill("Fresh text beside historical attachment");editor.press("Alt+q")
 wait_items(page,2)
 assert_equal(state(page)[1]["prompt"],"Fresh text beside historical attachment","historical attachment UI never blocks new text")
 assert_equal(bool(state(page)[1].get("attachments")),False,"history is not a new attachment")
 page.close()
 print("STALE_ATTACHMENT_CAPTURE_PASS",flush=True)

def many_attachments(ctx,w):
 for count in (10,11):
  page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/many-files-"+str(count));wait_v19_controller(page)
  cap=page.locator("#tr-native-capture");cap.wait_for();page.evaluate(FIXTURE)
  editor=page.locator("#prompt-textarea")
  files=[{"name":f"file-{i:02}.txt","mimeType":"text/plain","buffer":f"distinct payload {i}".encode()} for i in range(count)]
  page.evaluate("""()=>{window.manyEvents=[];window.addEventListener('change',e=>window.manyEvents.push({trusted:e.isTrusted,count:e.target.files?.length}),true)}""")
  for f in files:(w/f["name"]).write_bytes(f["buffer"])
  page.locator("#upload-image-input").set_input_files([str(w/f["name"]) for f in files])
  print("MANY",count,page.evaluate("window.manyEvents"),page.evaluate("window.fixtureNativeFiles()"),flush=True)
  if count==10:
   page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=10000)
   assert_equal(editor.inner_text(),"","10 attachment-only files enable scheduling")
   editor.fill("Compare all ten files")
   assert_equal(cap.get_attribute("data-ready"),"true","10 attachments plus text remain ready")
   cap.click();wait_items(page,1)
   page.wait_for_function("window.fixtureNativeFiles().length===0",timeout=18000)
   page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].attachmentTransferPending",timeout=12000)
   assert_equal([x["name"] for x in state(page)[0]["attachments"]],[f["name"] for f in files],"All 10 file references retained in order")
   assert_equal(page.evaluate("window.fixtureImages.length"),0,"Capture never sends")
   page.evaluate("finishGeneration()")
   page.wait_for_function("window.fixtureImages.length===1&&window.fixtureImages[0].hashes?.length===10",timeout=35000)
   assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(f["buffer"]).hexdigest() for f in files],"All 10 attachments replay byte exact")
   wait_items(page,0)
   assert_equal(page.evaluate("window.fixtureImages.length"),1,"Exactly one native delivery")
  else:
   editor.fill("Preserve over-limit draft")
   page.wait_for_timeout(1500)
   assert_equal(cap.get_attribute("data-ready"),"false","11 attachments exceed extension limit")
   assert_equal("10" in cap.get_attribute("aria-description"),True,"Scheduling tooltip explains attachment count limit")
   cap.click();page.wait_for_timeout(1600)
   assert_equal(len(state(page)),0,"Over-limit scheduling does not create partial queue item")
   assert_equal(editor.inner_text(),"Preserve over-limit draft","Over-limit prompt preserved")
   assert_equal(page.evaluate("window.fixtureNativeFiles()"),[f["name"] for f in files],"All 11 native attachments preserved")
   assert_equal(page.evaluate("window.fixtureImages.length"),0,"Over-limit capture never sends")
   page.evaluate("finishGeneration()")
   page.locator("#send-button").click()
   page.wait_for_function("window.fixtureImages.length===1&&window.fixtureImages[0].hashes?.length===11",timeout=12000)
   assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(f["buffer"]).hexdigest() for f in files],"Native Send accepts all 11 attachments despite queue limit")
   assert_equal(len(state(page)),0,"Native Send never creates a duplicate queue item")
  page.close()
 print("MANY_ATTACHMENTS_PASS",flush=True)

def localized_single_attachment(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/localized-single-file");wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 data=b"one real attachment";f=w/"single.txt";f.write_bytes(data)
 page.locator("#upload-image-input").set_input_files(str(f))
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'")
 page.evaluate("""()=>{const row=document.querySelector('[data-testid=composer-file-preview]'),b=row.querySelector('button');b.removeAttribute('title');b.textContent='';b.dataset.action='remove-attachment';b.setAttribute('aria-label','添付を外す');}""")
 page.wait_for_timeout(1200)
 assert_equal(cap.get_attribute("data-ready"),"true","Single uploaded file stays queueable after localized chip update")
 page.locator("#prompt-textarea").fill("Read this document");cap.click();wait_items(page,1);wait_clean(page)
 assert_equal(state(page)[0]["attachments"][0]["name"],"single.txt","Same original file captured after chip update")
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"Single file bytes preserved")
 page.close()
 print("LOCALIZED_SINGLE_ATTACHMENT_PASS",flush=True)

class EarlyAttachmentHandler(Handler):
 startup_release=threading.Event()
 def do_GET(self):
  if self.path=="/hold-controller.js":
   self.startup_release.wait(12)
   self.send_response(200);self.send_header("Content-Type","application/javascript");self.end_headers();self.wfile.write(b"/* parsing may finish */");return
  from browser_queue_e2e import FIXTURE as HTML
  # The provider registers its window capture before document_idle.
  if self.path.startswith("/dots/"):
   from browser_dots_twin_e2e import FIXTURE as HTML
  html=HTML.read_text()
  if "<head>" not in html:html=html.replace("<meta charset=", "<head></head><meta charset=",1)
  if self.path.endswith(("/startup-clipboard","/full-observed-startup")):
   self.startup_release.clear()
   setup="window.fixtureFullObservedComposer();" if self.path.endswith("/full-observed-startup") else ""
   html=html.replace("</body>","<script>("+FIXTURE+")();"+setup+"window.fixtureEarlyAttachment=true;window.pasteEvidence=[];</script><script src='/hold-controller.js'></script></body>")
  data=html.replace("<head>","<head><script>for(const name of ['paste','drop'])window.addEventListener(name,e=>{if(window.fixtureEarlyAttachment&&window.fixtureAcceptAttachmentEvent&&(e.clipboardData||e.dataTransfer)?.files.length){window.pasteEvidence.push({trusted:e.isTrusted,type:e.type,target:e.target.id});window.fixtureAcceptAttachmentEvent(e);e.stopImmediatePropagation();}},true);</script>",1).encode()
  self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)

def real_clipboard_image(ctx,w,early=False,remount=False):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/clipboard-image");wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=HOST.split("/c/")[0])
 page.evaluate("""async b=>{const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));await navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([bytes],{type:'image/png'})})]);window.expectedClipboardBytes=Array.from(new Uint8Array(await (await (await navigator.clipboard.read())[0].getType('image/png')).arrayBuffer()));window.pasteEvidence=[];window.addEventListener('paste',e=>window.pasteEvidence.push({trusted:e.isTrusted,types:[...e.clipboardData.types],files:[...e.clipboardData.files].map(f=>({name:f.name,size:f.size})),target:e.target.id}),true)}""",base64.b64encode(make_png((43,115,223))).decode())
 page.evaluate("flag=>window.fixtureEarlyAttachment=flag",early)
 page.locator("#prompt-textarea").press("Control+v")
 page.wait_for_function("fixtureNativeFiles().length===1")
 print("PASTE",page.evaluate("pasteEvidence"),cap.get_attribute("data-ready"),flush=True)
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 if remount:
  page.evaluate("""()=>{const preview=document.querySelector('[data-testid=composer-image-preview]');window.savedPreview=preview;window.savedPreviewParent=preview.parentElement;preview.remove()}""")
  # Trigger repeated provider draft scans while the preview is temporarily
  # detached. The earlier 650ms eviction loses the original clipboard file.
  for i in range(5):
   page.locator("#prompt-textarea").fill("Read image "+str(i));page.wait_for_timeout(300)
  page.evaluate("savedPreviewParent.append(savedPreview)")
  page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
  assert_equal(page.evaluate("fixtureNativeFiles().length"),1,"temporary preview remount retains original image")
 page.locator("#prompt-textarea").fill("Read image");cap.click();wait_items(page,1);wait_clean(page)
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(bytes(page.evaluate("expectedClipboardBytes"))).hexdigest()],"trusted clipboard image bytes preserved")
 wait_items(page,0);page.close()
 print("REMOUNT_CLIPBOARD_IMAGE_PASS" if remount else "EARLY_CLIPBOARD_IMAGE_PASS" if early else "CLIPBOARD_IMAGE_PASS",flush=True)


def native_drop_image(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/drop-image");wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 page.evaluate("""()=>{window.pasteEvidence=[];window.fixtureEarlyAttachment=true;const main=document.querySelector('main')||document.body;const area=document.createElement('div');area.id='native-drop-zone';area.style.cssText='position:fixed;top:10px;left:200px;width:180px;height:80px;background:#ddd;z-index:10000';main.append(area);area.addEventListener('dragover',e=>e.preventDefault());}""")
 f=w/"dropped.png";data=make_png((20,90,220));f.write_bytes(data)
 pos=page.locator("#native-drop-zone").bounding_box();x=pos["x"]+20;y=pos["y"]+20
 cdp=ctx.new_cdp_session(page)
 payload={"items":[],"files":[str(f)],"dragOperationsMask":1}
 for kind in ("dragEnter","dragOver","drop"):
  cdp.send("Input.dispatchDragEvent",{"type":kind,"x":x,"y":y,"data":payload})
 page.wait_for_function("fixtureNativeFiles().length===1")
 assert_equal(page.evaluate("pasteEvidence[0].trusted"),True,"real native drop trusted")
 assert_equal(page.evaluate("pasteEvidence[0].target"),"native-drop-zone","drop outside form")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 page.locator("#prompt-textarea").fill("Read dropped image");cap.click();wait_items(page,1);wait_clean(page)
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"trusted outside-composer drop bytes preserved")
 wait_items(page,0);page.close()
 print("NATIVE_DROP_IMAGE_PASS",flush=True)

def dots_native_ingress(ctx,w,drop=False):
 from browser_dots_twin_e2e import route,rows,wait_rows
 page=ctx.new_page();page.goto(route("native-ingress-drop" if drop else "native-ingress-paste"))
 cap=page.locator("#tr-native-capture");cap.wait_for(timeout=15000)
 ed=page.locator("[data-composer-markdown]")
 page.evaluate("""()=>{window.pasteEvidence=[];window.fixtureEarlyAttachment=true;window.fixtureAcceptAttachmentEvent=e=>{const picker=document.querySelector('[data-role=file-input]'),transfer=new DataTransfer();for(const f of (e.clipboardData||e.dataTransfer).files)transfer.items.add(f);picker.files=transfer.files;picker.dispatchEvent(new Event('change',{bubbles:true}));e.preventDefault();};}""")
 data=make_png((12,56,200))
 if drop:
  page.evaluate("""()=>{const area=document.createElement('div');area.id='native-drop-zone';area.style.cssText='position:fixed;top:10px;left:200px;width:180px;height:80px;background:#ddd;z-index:10000';document.querySelector('.messaging-root').append(area);area.addEventListener('dragover',e=>e.preventDefault());}""")
  f=w/"dot-drop.png";f.write_bytes(data);pos=page.locator("#native-drop-zone").bounding_box()
  cdp=ctx.new_cdp_session(page)
  for kind in ("dragEnter","dragOver","drop"):
   cdp.send("Input.dispatchDragEvent",{"type":kind,"x":pos["x"]+20,"y":pos["y"]+20,"data":{"items":[],"files":[str(f)],"dragOperationsMask":1}})
 else:
  ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=HOST.split("/c/")[0])
  page.evaluate("""async b=>{const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));await navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([bytes],{type:'image/png'})})]);window.expectedClipboardBytes=Array.from(new Uint8Array(await (await (await navigator.clipboard.read())[0].getType('image/png')).arrayBuffer()));}""",base64.b64encode(data).decode())
  data=bytes(page.evaluate("expectedClipboardBytes"));ed.press("Control+v")
 page.wait_for_function("fixtureFiles.length===1")
 assert_equal(page.evaluate("pasteEvidence[0].trusted"),True,"Dots native event trusted")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 ed.fill("Inspect image");cap.click();wait_rows(page,1)
 page.wait_for_function("""()=>!document.querySelector('[data-composer-attachments]').childElementCount&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].attachmentTransferPending""")
 assert_equal(len(rows(page)[0]["attachments"]),1,"Dots capture stores one attachment, not two")
 assert_equal(page.evaluate("fixtureSends.length"),0,"Dots capture never submits")
 page.locator(".tr-v19-send").first.click();page.wait_for_function("sentFileBytes.length===1",timeout=20000);wait_rows(page,0)
 assert_equal(page.evaluate("sentFileBytes[0][0].bytes"),list(data),"Dots native ingress bytes exact")
 page.close()
 print("DOTS_DROP_INGRESS_PASS" if drop else "DOTS_PASTE_INGRESS_PASS",flush=True)

def attachment_during_remount(ctx,w,dots=False):
 assert not dots, "Dots excluded from OSS"
 page=ctx.new_page();page.goto(route("second-image-remount") if dots else HOST.rsplit("/",1)[0]+"/second-image-remount")
 if not dots:wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for(timeout=15000)
 ed=page.locator("[data-composer-markdown]" if dots else "#prompt-textarea")
 picker=page.locator('[data-role=file-input]' if dots else "#upload-image-input")
 first=make_png((255,0,20));second=make_png((0,20,255))
 a=w/"remount-a.png";b=w/"remount-b.png";a.write_bytes(first);b.write_bytes(second)
 picker.set_input_files(str(a));page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'")
 page.evaluate("""dots=>{const box=document.querySelector(dots?'[data-composer-attachments]':'[data-testid=composer-image-preview]').firstElementChild;const row=dots?box:box.parentElement;window.firstDetached=row;row.remove();}""",dots)
 ed.fill("Compare both images")
 page.wait_for_timeout(800)
 picker.set_input_files(str(b))
 if dots:page.evaluate("document.querySelector('[data-composer-attachments]').prepend(firstDetached)")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click()
 if dots:
  wait_rows(page,1);page.wait_for_function("""()=>!document.querySelector('[data-composer-attachments]').childElementCount&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].attachmentTransferPending""")
  assert_equal([x["name"] for x in rows(page)[0]["attachments"]],[a.name,b.name],"Dots retains both original files during remount")
 else:
  wait_items(page,1);wait_clean(page)
  assert_equal([x["name"] for x in state(page)[0]["attachments"]],[a.name,b.name],"Chat retains both original files during remount")
 page.locator(".tr-v19-send").first.click()
 if dots:
  page.wait_for_function("sentFileBytes.length===1",timeout=20000);wait_rows(page,0)
  assert_equal(page.evaluate("sentFileBytes[0].map(f=>f.bytes)"),[list(first),list(second)],"both Dots images byte exact")
 else:
  page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===2",timeout=20000);wait_items(page,0)
  assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(first).hexdigest(),hashlib.sha256(second).hexdigest()],"both Chat images byte exact")
 page.close()
 print("DOTS_SECOND_IMAGE_REMOUNT_PASS" if dots else "CHAT_SECOND_IMAGE_REMOUNT_PASS",flush=True)

def hidden_upload_indicators(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/hidden-upload-indicators");wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 ed=page.locator("#prompt-textarea");ed.fill("Existing queued message");cap.click();wait_items(page,1);wait_clean(page)
 page.evaluate("""()=>{const root=document.querySelector('#thread-bottom');
  const hidden=document.createElement('div');hidden.hidden=true;hidden.innerHTML='<span role="progressbar"></span><span data-testid="uploading"></span><span data-testid="upload-error"></span><div data-testid="composer-image-preview"><img src="data:image/png;base64,AA=="></div>';root.append(hidden);
  const marker=document.createElement('span');marker.dataset.testid='uploading';marker.id='real-upload-progress';marker.textContent='Uploading';root.append(marker);
 }""")
 ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=HOST.split("/c/")[0])
 page.evaluate("""async b=>{const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));await navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([bytes],{type:'image/png'})})]);window.expectedClipboardBytes=Array.from(new Uint8Array(await (await (await navigator.clipboard.read())[0].getType('image/png')).arrayBuffer()));}""",base64.b64encode(make_png((66,91,177))).decode())
 ed.fill("Second prompt with image");ed.press("Control+v")
 page.wait_for_function("fixtureNativeFiles().length===1")
 assert_equal(cap.get_attribute("data-ready"),"false","visible upload remains blocked")
 page.evaluate("document.getElementById('real-upload-progress').remove()")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click();wait_items(page,2)
 page.wait_for_function("!fixtureNativeFiles().length&&!document.querySelector('#prompt-textarea').innerText.trim()&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items.some(i=>i.attachmentTransferPending)")
 assert_equal([i["prompt"] for i in state(page)],["Existing queued message","Second prompt with image"],"previous queue unchanged, one image appended")
 assert_equal(len(state(page)[1]["attachments"]),1,"one actual attachment stored")
 page.evaluate("finishGeneration()");page.wait_for_function("sentMessages.length===1",timeout=25000);wait_items(page,1)
 add_reply(page,1)
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(bytes(page.evaluate("expectedClipboardBytes"))).hexdigest()],"exact image bytes after hidden provider indicators")
 wait_items(page,0);page.close()
 print("HIDDEN_UPLOAD_INDICATORS_PASS",flush=True)

def startup_clipboard_image(ctx,w):
 page=ctx.new_page()
 ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=HOST.split("/c/")[0])
 try:
  page.goto(HOST.rsplit('/',1)[0]+"/startup-clipboard",wait_until="commit")
  page.wait_for_function("typeof fixtureNativeFiles==='function'")
  assert_equal(page.locator("#tr-native-capture").count(),0,"controller not initialized before paste")
  page.evaluate("""async b=>{const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));await navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([bytes],{type:'image/png'})})]);window.expectedClipboardBytes=Array.from(new Uint8Array(await (await (await navigator.clipboard.read())[0].getType('image/png')).arrayBuffer()));}""",base64.b64encode(make_png((55,99,211))).decode())
  ed=page.locator("#prompt-textarea");ed.fill("Startup screenshot");ed.press("Control+v")
  page.wait_for_function("fixtureNativeFiles().length===1")
  assert_equal(page.evaluate("pasteEvidence[0].trusted"),True,"real native startup clipboard event")
  assert_equal(page.locator("#tr-native-capture").count(),0,"paste precedes controller configuration")
 finally:EarlyAttachmentHandler.startup_release.set()
 cap=page.locator("#tr-native-capture");cap.wait_for(timeout=15000)
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click();wait_items(page,1);wait_clean(page)
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(bytes(page.evaluate("expectedClipboardBytes"))).hexdigest()],"startup original clipboard bytes delivered exactly")
 wait_items(page,0);page.close()
 print("STARTUP_CLIPBOARD_PASS",flush=True)

def startup_picker_image(ctx,w):
 page=ctx.new_page();data=make_png((33,71,188));f=w/"startup-picker.png";f.write_bytes(data)
 try:
  page.goto(HOST.rsplit('/',1)[0]+"/startup-clipboard",wait_until="commit")
  page.wait_for_function("typeof fixtureNativeFiles==='function'")
  assert_equal(page.locator("#tr-native-capture").count(),0,"controller not initialized before picker")
  page.locator("#upload-image-input").set_input_files(str(f))
  page.wait_for_function("fixtureNativeFiles().length===1")
  assert_equal(page.locator("#tr-native-capture").count(),0,"picker precedes controller")
 finally:EarlyAttachmentHandler.startup_release.set()
 cap=page.locator("#tr-native-capture");cap.wait_for(timeout=15000)
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 page.locator("#prompt-textarea").fill("Startup picker attachment");cap.click();wait_items(page,1);wait_clean(page)
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"startup picker original bytes delivered exactly")
 wait_items(page,0);page.close()
 print("STARTUP_PICKER_PASS",flush=True)

def hidden_fallback_attachment(ctx,w):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/hidden-fallback-attachment");wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 page.evaluate("""()=>{const f=document.querySelector('#native-form'),e=document.querySelector('#prompt-textarea');
 const wrapper=document.createElement('div');wrapper.dataset.testid='composer-container';f.before(wrapper);wrapper.append(f);
 e.removeAttribute('id');e.classList.add('ProseMirror');e.dataset.composerMarkdown='';
 const fallback=document.createElement('textarea');fallback.id='prompt-textarea';fallback.className='fallbackTextarea';fallback.hidden=true;f.prepend(fallback);
 const dialog=document.createElement('div');dialog.setAttribute('role','dialog');dialog.innerHTML='<input type="file" id="unrelated-upload">';
 document.querySelector('#thread-bottom').append(dialog);
 }""")
 bad=w/"unrelated.png";bad.write_bytes(make_png((222,12,33)))
 f=w/"fallback-original.png";data=make_png((25,150,91));f.write_bytes(data)
 page.locator("#unrelated-upload").set_input_files(str(bad))
 page.evaluate("document.querySelector('[role=dialog]').remove()")
 page.locator("#upload-image-input").set_input_files(str(f))
 page.wait_for_function("fixtureNativeFiles().length===1")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 page.locator("[data-composer-markdown]").fill("Inspect original screenshot");cap.click();wait_items(page,1);wait_clean(page)
 assert_equal(len(state(page)[0]["attachments"]),1,"hidden editor and unrelated file excluded")
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"only original screenshot bytes delivered")
 wait_items(page,0);page.close()
 print("HIDDEN_FALLBACK_ATTACHMENT_PASS",flush=True)

def attachment_layout_matrix(ctx,w):
 for mode,locale in [('sibling','Remove attachment'),('icon','添付を外す'),('combined','Supprimer la pièce jointe'),('combined','移除附件')]:
  page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/layout-"+mode+"-"+str(len(locale)));wait_v19_controller(page);page.evaluate(FIXTURE)
  cap=page.locator("#tr-native-capture");cap.wait_for()
  page.evaluate("""({mode,locale})=>{
    if(mode!=='icon'){const form=document.querySelector('#native-form'),wrapper=document.createElement('div');wrapper.dataset.testid='composer-container';form.before(wrapper);wrapper.append(form);}
    window.fixtureIconOnlyAttachment=mode!=='sibling';window.fixtureAttachmentLocale=locale;
    // Unrelated dialog with a close button and a picture must not count.
    const unrelated=document.createElement('div');unrelated.setAttribute('role','dialog');unrelated.innerHTML='<div data-testid="image-preview"><img src="data:image/png;base64,AA==" width="20" height="20"><button type="button" title="Remove attachment">X</button></div>';unrelated.querySelector('button').onclick=()=>window.wrongRemoval=true;document.querySelector('#thread-bottom').append(unrelated);
  }""",{"mode":mode,"locale":locale})
  data=make_png((22,144,210));f=w/"layout-original.png";f.write_bytes(data)
  page.locator("#upload-image-input").set_input_files(str(f))
  page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
  page.locator("#prompt-textarea").fill("Layout-independent attachment");cap.click();wait_items(page,1);wait_clean(page)
  assert_equal(len(state(page)[0]["attachments"]),1,mode+" exact one attachment")
  assert_equal(page.evaluate("Boolean(window.wrongRemoval)"),False,"unrelated dialog is not clicked")
  # Close fixture-only unrelated dialog before normal native delivery.
  page.evaluate("document.querySelector('[role=dialog]').remove()")
  page.locator(".tr-v19-send").first.click()
  page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
  assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],mode+" exact original bytes")
  wait_items(page,0);page.close()
 print("ATTACHMENT_LAYOUT_MATRIX_PASS",flush=True)

def observed_card_image(ctx,w,no_id=False):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/observed-card-"+str(no_id));wait_v19_controller(page);page.evaluate(FIXTURE)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 page.evaluate("fixtureObservedComposer()")
 if no_id:page.evaluate("document.querySelector('#prompt-textarea').removeAttribute('id')")
 ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=HOST.split("/c/")[0])
 page.evaluate("""async b=>{const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));await navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([bytes],{type:'image/png'})})]);window.expectedClipboardBytes=Array.from(new Uint8Array(await (await (await navigator.clipboard.read())[0].getType('image/png')).arrayBuffer()));}""",base64.b64encode(make_png((49,156,219))).decode())
 ed=page.locator("[data-composer-markdown]");ed.fill("Inspect image");ed.press("Control+v")
 page.wait_for_function("fixtureNativeFiles().length===1")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click();wait_items(page,1)
 page.wait_for_function("!fixtureNativeFiles().length&&!document.querySelector('[data-composer-markdown]').innerText.trim()&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items.some(i=>i.attachmentTransferPending)")
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(bytes(page.evaluate("expectedClipboardBytes"))).hexdigest()],"observed card original bytes")
 assert_equal(page.evaluate("Boolean(window.fixtureWrongCamera||window.fixtureWrongPreview)"),False,"no unrelated action")
 wait_items(page,0);page.close()
 print("OBSERVED_CARD_IMAGE_PASS",no_id,flush=True)

def full_observed_composer(ctx,w):
 from browser_queue_e2e import assert_packaged_version
 # The real hierarchy plus trusted startup picker with an opaque native ID.
 page=ctx.new_page();data=make_png((34,145,201));f=w/"original-startup.png";f.write_bytes(data)
 try:
  page.goto(HOST.rsplit('/',1)[0]+"/full-observed-startup",wait_until="commit")
  page.wait_for_function("typeof fixtureNativeFiles==='function'")
  assert_equal(page.locator("#tr-native-capture").count(),0,"native picker precedes controller")
  page.locator("#_r_q_").set_input_files(str(f))
  page.wait_for_function("fixtureNativeFiles().length===1")
 finally:EarlyAttachmentHandler.startup_release.set()
 assert_packaged_version(ctx)
 cap=page.locator("#tr-native-capture");cap.wait_for(timeout=15000)
 ed=page.locator("[data-composer-markdown]")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 ed.fill("Inspect startup attachment");cap.click();wait_items(page,1)
 page.wait_for_function("!fixtureNativeFiles().length&&!document.querySelector('[data-composer-markdown]').innerText.trim()&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items.some(i=>i.attachmentTransferPending)")
 page.locator(".tr-v19-send").first.click()
 page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"startup dynamic picker exact original bytes")
 wait_items(page,0);page.close()
 # Existing queue + same real hierarchy + separate synthetic fallback
 # compatibility variant. Preview is moved outside inner host as in the
 # independently reproduced scope regression, not asserted as live markup.
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/full-observed-combined");wait_v19_controller(page);page.evaluate(FIXTURE);page.evaluate("fixtureFullObservedComposer()")
 cap=page.locator("#tr-native-capture");cap.wait_for();ed=page.locator("[data-composer-markdown]")
 page.evaluate("""()=>{const f=document.querySelector('#native-form');const inner=document.createElement('div');inner.dataset.testid='composer-container';f.before(inner);inner.append(f);
 const fallback=document.createElement('textarea');fallback.id='prompt-textarea';fallback.className='fallbackTextarea';fallback.hidden=true;f.prepend(fallback);
 document.querySelector('#thread-bottom').prepend(fixtureObservedStrip);
 const dialog=document.createElement('div');dialog.setAttribute('role','dialog');dialog.innerHTML='<input type="file" id="unrelated-upload">';document.querySelector('#thread-bottom').append(dialog);
 }""")
 ed.fill("Existing queued message");cap.click();wait_items(page,1)
 page.wait_for_function("!document.querySelector('[data-composer-markdown]').innerText.trim()")
 first=state(page)[0]
 bad=w/"decoy.png";bad.write_bytes(make_png((200,31,9)));page.locator("#unrelated-upload").set_input_files(str(bad));page.evaluate("document.querySelector('[role=dialog]').remove()")
 ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=HOST.split("/c/")[0])
 page.evaluate("""async b=>{const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));await navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([bytes],{type:'image/png'})})]);window.expectedClipboardBytes=Array.from(new Uint8Array(await (await (await navigator.clipboard.read())[0].getType('image/png')).arrayBuffer()));}""",base64.b64encode(make_png((49,156,219))).decode())
 ed.fill("Inspect second attachment");ed.press("Control+v")
 page.wait_for_function("fixtureNativeFiles().length===1")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click();wait_items(page,2)
 page.wait_for_function("!fixtureNativeFiles().length&&!document.querySelector('[data-composer-markdown]').innerText.trim()&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items.some(i=>i.attachmentTransferPending)")
 assert_equal(state(page)[0]["id"],first["id"],"first queued item identity retained")
 assert_equal([x["prompt"] for x in state(page)],["Existing queued message","Inspect second attachment"],"FIFO preserved")
 assert_equal(len(state(page)[1]["attachments"]),1,"only the actual image is queued")
 assert_equal(page.evaluate("sentMessages.length+fixtureImages.length"),0,"capture never sends")
 page.evaluate("finishGeneration()");page.wait_for_function("sentMessages.length===1",timeout=25000);wait_items(page,1);add_reply(page,1)
 page.locator(".tr-v19-send").first.click();page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000);wait_items(page,0)
 assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(bytes(page.evaluate("expectedClipboardBytes"))).hexdigest()],"combined hierarchy exact original clipboard bytes")
 assert_equal(page.evaluate("Boolean(window.fixtureWrongCamera||window.fixtureWrongPreview)"),False,"no camera or preview action")
 assert_equal(page.evaluate("sentMessages.length+fixtureImages.length"),2,"each queued message sent exactly once")
 page.close();print("FULL_OBSERVED_COMPOSER_PASS",flush=True)

def run():
 with tempfile.TemporaryDirectory(prefix="sb11-image-test-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),EarlyAttachmentHandler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     if "--compatibility-only" in __import__("sys").argv:
      full_observed_composer(ctx,w);observed_card_image(ctx,w);observed_card_image(ctx,w,True);attachment_layout_matrix(ctx,w);hidden_upload_indicators(ctx,w);startup_clipboard_image(ctx,w);print("ATTACHMENT_COMPATIBILITY_ALL_PASS",flush=True);return
     if "--full-observed-composer-only" in __import__("sys").argv:
      full_observed_composer(ctx,w);return
     if "--observed-card-only" in __import__("sys").argv:
      observed_card_image(ctx,w);observed_card_image(ctx,w,True);return
     if "--layout-matrix-only" in __import__("sys").argv:
      attachment_layout_matrix(ctx,w);return
     if "--hidden-fallback-only" in __import__("sys").argv:
      hidden_fallback_attachment(ctx,w);return
     if "--startup-picker-only" in __import__("sys").argv:
      startup_picker_image(ctx,w);return
     if "--startup-clipboard-only" in __import__("sys").argv:
      startup_clipboard_image(ctx,w);return
     if "--hidden-upload-only" in __import__("sys").argv:
      hidden_upload_indicators(ctx,w);return
     if "--clipboard-only" in __import__("sys").argv:
      real_clipboard_image(ctx,w);return
     if "--early-clipboard-only" in __import__("sys").argv:
      real_clipboard_image(ctx,w,True);return
     if "--drop-only" in __import__("sys").argv:
      native_drop_image(ctx,w);return
     if "--remount-clipboard-only" in __import__("sys").argv:
      real_clipboard_image(ctx,w,remount=True);return
     if "--dots-ingress-only" in __import__("sys").argv:
      return
     if "--second-remount-chat-only" in __import__("sys").argv:
      attachment_during_remount(ctx,w);return
     if "--second-remount-dots-only" in __import__("sys").argv:
      attachment_during_remount(ctx,w,True);return
     if "--native-ingress-only" in __import__("sys").argv:
      real_clipboard_image(ctx,w);real_clipboard_image(ctx,w,True);real_clipboard_image(ctx,w,remount=True);native_drop_image(ctx,w);attachment_during_remount(ctx,w);print("NATIVE_ATTACHMENT_INGRESS_ALL_PASS",flush=True);return
     if "--localized-single-only" in __import__("sys").argv:
      localized_single_attachment(ctx,w);return
     if "--many-only" in __import__("sys").argv:
      many_attachments(ctx,w);return
     if "--stable-edit-remove-only" in __import__("sys").argv:
      edit_remove_and_boost(ctx,w,stable_only=True);print("STABLE_EDIT_REMOVE_PASS",flush=True);return
     if "--edit-remove-only" in __import__("sys").argv:
      edit_remove_and_boost(ctx,w);return
     if "--edit-add-only" in __import__("sys").argv:
      edit_add_attachment(ctx,w);return
     if "--stale-only" in __import__("sys").argv:
      stale_attachment(ctx,w);return
     if "--minimize-only" in __import__("sys").argv:
      minimize(ctx,w);return
     page=ctx.pages[0];page.on("pageerror",lambda e:print("PAGEERROR",e,flush=True))
     page.goto(HOST);wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
     page.evaluate("""()=>{window.fileEvents=[];document.addEventListener('change',e=>window.fileEvents.push({trusted:e.isTrusted,count:e.target.files?.length}),true)}""")
     editor=page.locator("#prompt-textarea")
     (w/"first.png").write_bytes(PNG);(w/"second.png").write_bytes(PNG)
     page.locator("input[type=file]").set_input_files([str(w/"first.png"),str(w/"second.png")])
     editor.fill("Compare both images")
     print("FILE_EVENTS",page.evaluate("window.fileEvents"),"PREVIEWS",page.locator("[data-testid=composer-image-preview]").count(),flush=True)
     page.locator("#tr-native-capture").click()
     page.wait_for_function("()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.[0]?.attachments?.length===2",timeout=10000)
     page.wait_for_function("()=>document.querySelector('#prompt-textarea').innerText.trim()===''&&!document.querySelector('[data-testid=composer-image-preview]')",timeout=8000)
     assert_equal(editor.inner_text().strip(),"","text cleared only after image enqueue")
     assert_equal(page.locator('[data-testid=composer-image-preview]').count(),0,"native previews removed after enqueue")
     assert_equal(page.evaluate("window.fixtureNativeFiles()"),[],"native attachment state emptied")
     assert_equal(page.locator(".tr-v19-attachment-name").all_text_contents(),["first.png","second.png"],"filenames rendered inside owning queue row")
     page.screenshot(path=str(pathlib.Path(os.environ.get("AIMINO_EVIDENCE_DIR",str(w)))/"sb11-image-queue.png"))
     assert_equal(page.evaluate("window.fixtureImages.length"),0,"capture never submits")
     worker=ctx.service_workers[0]
     rows=worker.evaluate("""async()=>{const db=await new Promise((res,rej)=>{let r=indexedDB.open('sb11-queue-images',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return await new Promise(res=>{let r=db.transaction('files').objectStore('files').getAll();r.onsuccess=async()=>res(await Promise.all(r.result.map(async x=>({name:x.name,size:x.size,digest:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await x.blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')}))));})}""")
     assert_equal(len(rows),2,"actual extension IndexedDB contains both images")
     assert_equal({r['digest'] for r in rows},{hashlib.sha256(PNG).hexdigest()},"binary bytes preserved")
     try:page.wait_for_function("()=>!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.[0]?.attachmentTransferPending",timeout=10000)
     except Exception:
      print("TRANSFER_DEBUG",get_queue(page),page.locator(".tr-inline-notice").all_text_contents(),worker.evaluate("async()=>await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1')"),flush=True);raise
     print("TRANSFER_READY",get_queue(page)["queues"][HOST]["items"][0],flush=True)
     page.reload();wait_v19_controller(page);page.evaluate(FIXTURE)
     page.wait_for_function("()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.[0]?.attachments?.length===2",timeout=10000)
     assert_equal(get_queue(page)["queues"][HOST]["items"][0]["prompt"],"Compare both images","prompt and references survive reload")
     page.evaluate("finishGeneration()")
     try:page.wait_for_function("window.fixtureImages.length===1",timeout=20000)
     except Exception:
      print("DEBUG",get_queue(page),page.evaluate("({native:window.fixtureNativeFiles(),text:document.querySelector('#prompt-textarea').innerText,summary:document.querySelector('.tr-inline-summary')?.textContent,attempts:window.__nativeSubmitAttempts})"),flush=True);raise
     assert_equal(page.evaluate("window.fixtureImages[0].files.map(x=>x.name)"),["first.png","second.png"],"native send gets both files")
     page.wait_for_function("()=>!(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length)",timeout=15000)
     assert_equal(page.evaluate("window.fixtureImages.length"),1,"only one native send")
     page.wait_for_function("window.fixtureImages[0].hashes?.length===2")
     assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(PNG).hexdigest()]*2,"replayed binary bytes match")
     print("IMAGE_QUEUE_BROWSER_PASS",flush=True)
     startup_picker_image(ctx,w);hidden_fallback_attachment(ctx,w);localized_single_attachment(ctx,w);many_attachments(ctx,w);minimize(ctx,w);mixed(ctx,w);stuck(ctx,w);manual_after_stuck(ctx,w);document_file(ctx,w);mixed_types(ctx,w);rejected_upload(ctx,w);stale_attachment(ctx,w);edit_add_attachment(ctx,w);print("MIXED_IMAGE_QUEUE_AND_STUCK_TRANSFER_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
