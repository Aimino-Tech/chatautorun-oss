'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','composerQueueGuard.js'),'utf8');

function harness(){
 const listeners=new Map(),captures=[];
 class Element {
  closest(selector){if(selector.includes("data-cgpt-lb-ui"))return this.extensionUi?this:null;return selector==='form'?this.form:selector.includes('button')?this.button||null:selector.includes('#prompt-textarea')?this.editor||null:null;}
  getBoundingClientRect(){return {width:100};}
  querySelector(selector){return selector.includes("#prompt-textarea")?this.editor||null:null;}
  contains(node){return node===this.editor||node===this.button;}
  matches(selector){return this.kind==='button'&&selector.includes('submit');}
  getAttribute(name){return name==='aria-label'?'Send':null;}
 }
 class HTMLElement extends Element{}
 class HTMLTextAreaElement extends HTMLElement{}
 const editor=new HTMLElement(),form=new HTMLElement(),button=new HTMLElement();
 Object.assign(editor,{isConnected:true,isContentEditable:true,innerText:'/queue Japanese input',form,editor});
 Object.assign(form,{isConnected:true,editor,button});Object.assign(button,{kind:'button',form,button});
 const window={addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);}};
 const context=vm.createContext({window,Element,HTMLElement,HTMLTextAreaElement,location:{origin:'https://chatgpt.com',pathname:'/c/test'}});
 const install=()=>vm.runInContext(source,context);
 const options={enabled:()=>true,primary:e=>e===editor,eligible:()=>true,automated:()=>false,busy:()=>false,busyEnter:()=>false,goalCommands:()=>true,modeCapture:()=>true,editing:()=>false,capture:(e,k)=>captures.push([e.innerText,k])};
 const fire=(type,target=editor,props={})=>{
  const e={target,isTrusted:true,cancelable:true,key:'Enter',...props,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
  for(const fn of listeners.get(type)||[]){fn(e);if(e.stopped)break;}
  return e;
 };
 return {window,editor,button,install,options,fire,captures,listeners};
}
test('IME composition end restores explicit /queue Enter capture',()=>{
 const h=harness();h.install();h.window.__turnrelayQueueGuardV1.configure(h.options);
 h.fire('compositionstart');assert.equal(h.fire('keydown',h.editor,{isComposing:true}).prevented,undefined);
 h.fire('compositionend');
 assert.equal(h.fire('keydown').prevented,true);
 assert.deepEqual(h.captures,[['/queue Japanese input','slash']]);
});
test('versioned guard disables stale configuration and repeated injection is idempotent',()=>{
 const h=harness();let previous;
 h.window.__turnrelayQueueGuardV1={configure:x=>previous=x};
 h.install();assert.equal(previous.automated(),true);assert.equal(previous.enabled(),false);
 const guard=h.window.__turnrelayQueueGuardV1;
 assert.equal(guard.version,13);assert.equal(guard.configured(),false);
 guard.configure(h.options);assert.equal(guard.configured(),true);
 const count=h.listeners.get('keydown').length;
 h.install();assert.equal(h.listeners.get('keydown').length,count);
 assert.equal(h.window.__turnrelayQueueGuardV1,guard);
});

test('trusted Send-later pointer event is never intercepted as native mode Send',()=>{
 const h=harness();h.install();h.window.__turnrelayQueueGuardV1.configure(h.options);
 h.editor.innerText='Follow-up';h.fire('input');
 h.button.extensionUi=true;
 assert.equal(h.fire('pointerdown',h.button).stopped,undefined);
 assert.equal(h.fire('click',h.button).stopped,undefined);
 assert.equal(h.captures.length,0);
 h.button.extensionUi=false;
 assert.equal(h.fire('click',h.button).prevented,undefined,'ordinary native Send stays native');
 assert.equal(h.captures.length,0);
});

test('ordinary keydown never invokes composer or queue safety probes',()=>{
 const h=harness();h.install();let calls=0;
 h.window.__turnrelayQueueGuardV1.configure({...h.options,primary:()=>{calls++;return true;},eligible:()=>{calls++;return true;},editing:()=>{calls++;return false;}});
 for(const key of ['a','b','Backspace','ArrowLeft','Tab','Shift'])assert.equal(h.fire('keydown',h.editor,{key}).prevented,undefined);
 assert.equal(calls,0);
 assert.equal(h.fire('keydown',h.editor,{key:'Enter'}).prevented,true);assert.ok(calls>0);
});

test('normal input is a hint, commit-time validation still protects slash and enabled mode',()=>{
 const h=harness();h.install();let reads=0;
 h.window.__turnrelayQueueGuardV1.configure({...h.options,primary:()=>{reads++;return true;},eligible:()=>{reads++;return true;}});
 h.editor.innerText='ordinary text';h.fire('input',h.editor,{inputType:'insertText'});
 assert.equal(reads,0);assert.equal(h.captures.length,0);
 assert.equal(h.fire('keydown').prevented,undefined,'ordinary text is not intercepted');
 h.editor.innerText='/queue pasted text';h.fire('input',h.editor,{inputType:'insertFromPaste'});
 assert.equal(h.fire('click',h.button).prevented,true);assert.deepEqual(h.captures.at(-1),['/queue pasted text','slash']);
});

test('reserved queue commands never escape to native Send when attachment or route is ineligible',()=>{
 const h=harness();h.install();h.window.__turnrelayQueueGuardV1.configure({...h.options,eligible:()=>false,imagePresent:()=>true,imageReady:()=>false});
 assert.equal(h.fire('keydown').prevented,true);
 assert.deepEqual(h.captures,[['/queue Japanese input','slash']]);
 assert.equal(h.fire('pointerdown',h.button).prevented,true);
 assert.equal(h.fire('click',h.button).prevented,true);
 assert.equal(h.captures.length,2);
});
test('reserved queue command cannot leak during another capture transaction',()=>{
 const h=harness();h.install();h.window.__turnrelayQueueGuardV1.configure({...h.options,automated:()=>true});
 assert.equal(h.fire('keydown').prevented,true);
 assert.equal(h.captures.length,0);
});


test('Edit takes precedence over busy, attachment, mode and automated capture',()=>{
 const h=harness();h.install();const edits=[];
 h.window.__turnrelayQueueGuardV1.configure({...h.options,editing:()=>true,
  editAction:(e,k)=>edits.push(k),busy:()=>true,busyEnter:()=>true,imagePresent:()=>true,
  transferLocked:()=>true,automated:()=>true});
 for(const text of ['/queue literal edit','/goal literal edit','ordinary edit']){
  h.editor.innerText=text;
  assert.equal(h.fire('keydown',h.editor,{key:'Enter'}).prevented,true);
  assert.equal(h.fire('keydown',h.editor,{key:'Escape'}).prevented,true);
  assert.equal(h.fire('keydown',h.editor,{key:'Enter',shiftKey:true}).prevented,undefined);
  assert.equal(h.fire('beforeinput',h.editor,{inputType:'insertParagraph'}).prevented,true);
  assert.equal(h.fire('submit',h.editor.form).prevented,true);
 }
 assert.deepEqual(edits,['Enter','Escape','Enter','Enter','Escape','Enter','Enter','Escape','Enter']);
 assert.deepEqual(h.captures,[]);
});

test('disabled automation is transparent to native keyboard, pointer and form submit, even with stale state',()=>{
 const h=harness();h.install();h.window.__turnrelayQueueGuardV1.configure({...h.options,enabled:()=>false,editing:()=>true,transferLocked:()=>true});
 for(const text of ['ordinary text','/queue literal','/goal literal']){
  h.editor.innerText=text;
  for(const [type,target,props] of [['keydown',h.editor,{}],['beforeinput',h.editor,{inputType:'insertParagraph'}],['pointerdown',h.button,{}],['click',h.button,{}],['submit',h.editor.form,{}]])
   assert.equal(h.fire(type,target,props).prevented,undefined,type);
 }
 assert.deepEqual(h.captures,[]);
});
test('native attachment Enter is not captured just because the provider is busy',()=>{
 const h=harness();h.install();h.editor.innerText='ordinary attachment';
 h.window.__turnrelayQueueGuardV1.configure({...h.options,modeCapture:()=>false,imagePresent:()=>true,busy:()=>true,busyEnter:()=>false});
 assert.equal(h.fire('keydown').prevented,undefined);assert.deepEqual(h.captures,[]);
});

test('Alt+Q is explicit Send later only in the enabled native composer',()=>{
 const h=harness();h.install();h.editor.innerText='queue this';
 const guard=h.window.__turnrelayQueueGuardV1;
 guard.configure({...h.options,modeCapture:()=>false,queueShortcut:e=>e===h.editor});
 const shortcut={key:'q',altKey:true};
 assert.equal(h.fire('keydown',h.editor,shortcut).prevented,true);
 assert.deepEqual(h.captures,[['queue this','send-later']]);
 assert.equal(h.fire('keydown',h.editor,{...shortcut,repeat:true}).prevented,true);
 for(const props of [{...shortcut,ctrlKey:true},{...shortcut,shiftKey:true},{...shortcut,metaKey:true},{...shortcut,getModifierState:k=>k==='AltGraph'},{...shortcut,isComposing:true},{key:'Enter',ctrlKey:true},{key:'Enter',shiftKey:true},{key:'Enter',altKey:true}])assert.equal(h.fire('keydown',h.editor,props).prevented,undefined);
 assert.equal(h.fire('keydown',h.button,shortcut).prevented,undefined);
 h.fire('compositionstart');
 assert.equal(h.fire('keydown',h.editor,shortcut).prevented,undefined);
 h.fire('compositionend');
 guard.configure({...h.options,queueShortcut:()=>true,editing:()=>true});
 assert.equal(h.fire('keydown',h.editor,shortcut).prevented,undefined);
 guard.configure({...h.options,queueShortcut:()=>true,enabled:()=>false});
 assert.equal(h.fire('keydown',h.editor,shortcut).prevented,undefined);
 assert.equal(h.captures.length,1);
});

test('trusted native attachment events are observed without intercepting provider delivery',()=>{
 const h=harness();h.install();const seen=[];const guard=h.window.__turnrelayQueueGuardV1;
 guard.configure({...h.options,captureFiles:e=>seen.push(e)});
 for(const name of ['paste','drop','change']){
  const e=h.fire(name);assert.equal(seen.at(-1),e);assert.equal(e.prevented,undefined);assert.equal(e.stopped,undefined);
  h.fire(name,h.editor,{isTrusted:false});
 }
 assert.equal(seen.length,3);
 guard.configure({...h.options,enabled:()=>false,captureFiles:e=>seen.push(e)});
 h.fire('paste');assert.equal(seen.length,3);
});

test('trusted paste before asynchronous controller startup retains the original File',()=>{
 const h=harness();h.install();const file={name:'image.png',size:128};
 h.editor.form.closest=()=>null;h.editor.form.querySelector=()=>null;
 const event=h.fire('paste',h.editor,{clipboardData:{files:[file]}});
 assert.equal(event.prevented,undefined);assert.equal(event.stopped,undefined);
 const seen=[];h.window.__turnrelayQueueGuardV1.configure({...h.options,adoptEarlyFiles:(editor,files)=>seen.push({editor,files})});
 assert.equal(seen.length,1);assert.equal(seen[0].editor,h.editor);assert.equal(seen[0].files[0],file);
 h.window.__turnrelayQueueGuardV1.configure(h.options);assert.equal(seen.length,1);
});
test('early upload cannot attach to a later draft after native interaction or disabled settings',()=>{
 for(const mode of ['click','enter','disabled','untrusted','route']){
  const h=harness();h.install();h.editor.form.closest=()=>null;h.editor.form.querySelector=()=>null;
  h.fire('paste',h.editor,{isTrusted:mode!=='untrusted',clipboardData:{files:[{name:'a.png',size:4}]}});
  if(mode==='click')h.fire('pointerdown',h.button);
  if(mode==='enter')h.fire('keydown');
  if(mode==='route')h.fire('popstate');
  const seen=[];h.window.__turnrelayQueueGuardV1.configure({...h.options,enabled:()=>mode!=='disabled',adoptEarlyFiles:(e,f)=>seen.push(f)});
  assert.equal(seen.length,0,mode);
 }
});
