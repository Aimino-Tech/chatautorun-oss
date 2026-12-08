/* Early, route-scoped ownership of explicit /queue and busy-composer Enter.
 * No queue storage or native editor mutation in this document_start guard. */
(() => {
  "use strict";
  const previous=window.__turnrelayQueueGuardV1;
  if(previous?.version===13)return;
  // An earlier build may still own window listeners in the same isolated
  // world. Disable its configuration before installing the new guard.
  previous?.configure?.({enabled:()=>false,primary:()=>false,eligible:()=>false,automated:()=>true,editing:()=>false});

  let armed=null, compositionEditor=null, config=null;
  const route=()=>location.origin+location.pathname;
  const read=e=>e instanceof HTMLTextAreaElement?e.value:String(e?.innerText??e?.textContent??"");
  const command=text=>/^\/queue(?:[\t \r\n]|$)/.test(text);
  const attached=form=>Boolean(form?.querySelector('[data-testid*="attachment"],[data-testid*="file-preview"]'));
  const scope=e=>config?.scope?config.scope(e):e?.closest?.("form");
  function composerFrom(target){
    if(!config?.enabled?.()||!(target instanceof Element))return null;
    const editor=target.closest('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]');
    if(!(editor instanceof HTMLElement)||(!editor.isContentEditable&&!(editor instanceof HTMLTextAreaElement)))return null;
    const form=scope(editor);
    if(!form?.isConnected||form.closest("#tr-inline-composer-queue")||editor.getBoundingClientRect().width<10||(attached(form)&&!config?.imageReady?.(editor)))return null;
    if(!config || !config.primary(editor) || !config.eligible(editor))return null;
    return editor;
  }
  function rawEditor(target){
    return target instanceof Element?target.closest('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]'):null;
  }
  function imageEnter(event,editor){
    if(!editor||!config?.enabled?.()||!config.primary(editor))return false;
    if(config.transferLocked?.(editor)){stopEditSubmit(event);return true;}
    if(config.imagePresent?.(editor)&&(command(read(editor))||config.busyEnter?.()&&config.busy?.()&&config.eligible?.(editor))){
      stopEditSubmit(event);
      if(!event.repeat)config.capture(editor,command(read(editor))?"slash":"auto");
      return true;
    }
    return false;
  }
  // Reserved commands must never fall through to native Send merely
  // because an upload, navigation, or capture transaction is not ready.
  function reserveCommand(event,editor,capture=true){
    if(!editor||!config?.enabled?.()||!config?.primary?.(editor)||config?.editing?.(editor)||compositionEditor===editor)return false;
    const text=read(editor),kind=command(text)?"slash":null;
    if(!kind)return false;
    stopEditSubmit(event);
    if(capture&&!event.repeat&&config.enabled()&&!config.automated())config.capture(editor,kind);
    return true;
  }
  function ownedEdit(target){
    if(!config?.enabled?.()||!(target instanceof Element))return null;
    const editor=target.closest('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]');
    return editor&&config?.editing?.(editor)?editor:null;
  }
  function stopEditSubmit(event){
    if(event.cancelable)event.preventDefault();
    event.stopImmediatePropagation();
  }
  function valid(){
    if(!armed||config?.editing?.(armed.editor)||armed.route!==route()||!armed.editor.isConnected||scope(armed.editor)!==armed.form||(attached(armed.form)&&!config?.imageReady?.(armed.editor)))return false;
    if(!config || !config.enabled() || !config.primary(armed.editor) || !config.eligible(armed.editor))return false;
    const text=read(armed.editor);
    return armed.kind==="slash"?command(text):config.busyEnter()&&Boolean(text.trim()||config.imageReady?.(armed.editor));
  }
  function notify(){if(valid())config.capture(armed.editor,armed.kind);}
  function arm(editor,kind){
    armed={editor,form:scope(editor),route:route(),kind};
  }
  function classify(editor){
    if(!editor||config?.editing?.(editor)||compositionEditor===editor||config?.automated()||config&&!config.enabled())return;
    const text=read(editor);
    if(command(text)){arm(editor,"slash");return;}
    if(!text.trim()&&!config?.imageReady?.(editor)){if(armed?.editor===editor)armed=null;return;}
    if(armed?.editor===editor&&armed.route===route()&&armed.kind==="auto"&&config.busyEnter())return;
    if(armed?.editor===editor)armed=null;
    if(config?.busyEnter() && config.busy())arm(editor,"auto");
  }
  function ownsSendTarget(target){
    if(!(target instanceof Element)||!valid())return false;
    const b=target.closest('button,[role="button"]');
    if(!b||!armed.form.contains(b)||b.closest('[data-cgpt-lb-ui="true"],#tr-native-split'))return false;
    return b.matches('[type="submit"],[data-testid*="send"],[data-testid*="submit"]')||
      /(?:send|submit|senden|abschicken)/.test(String(b.getAttribute("aria-label")||"").toLowerCase());
  }
  function block(event){
    if(!event.cancelable)return;
    event.preventDefault();event.stopImmediatePropagation();notify();
  }
  window.addEventListener("input",event=>{
    if(event.isTrusted!==true||event.isComposing||config?.automated())return;
    const editor=rawEditor(event.target);
    if(!editor||!config?.enabled?.())return;
    if(compositionEditor===editor){armed=null;return;}
    // Input is only a hint, never permission to send. Resolve the visible
    // composer, attachments, ownership and mode authority at the commit event.
    if(event.inputType?.startsWith("delete"))return;
    const text=read(editor);
    if(command(text))arm(editor,"slash");
    else if(armed?.editor===editor)armed=null;
  },true);
  window.addEventListener("compositionstart",event=>{compositionEditor=composerFrom(event.target);armed=null;},true);
  window.addEventListener("compositionend",()=>{compositionEditor=null;armed=null;},true);
  window.addEventListener("keydown",event=>{
    if(event.isTrusted!==true||event.isComposing||event.keyCode===229||!config?.enabled?.())return;
    // Explicit, composer-local Queue shortcut. Do not steal Ctrl+Enter,
    // Shift+Enter, AltGr (Ctrl+Alt), IME, or any non-composer shortcut.
    if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&
       !event.getModifierState?.("AltGraph")&&String(event.key).toLowerCase()==="q"){
      const editor=rawEditor(event.target);
      if(!editor||compositionEditor===editor||config.editing?.(editor)||
         !config.queueShortcut?.(editor))return;
      armed=null;stopEditSubmit(event);
      if(!event.repeat&&!config.automated())config.capture(editor,"send-later");
      return;
    }
    // Only these keys are owned by the guard. Ordinary typing and navigation
    // must not resolve the live composer, inspect attachments or read queue state.
    if(event.key!=="Enter"&&event.key!=="Escape")return;
    const editing=ownedEdit(event.target);
    if(editing){
      armed=null;
      if(compositionEditor!==editing&&(event.key==="Escape"||event.key==="Enter"&&!event.shiftKey)){
        stopEditSubmit(event);
        if(!event.repeat&&!event.ctrlKey&&!event.altKey&&!event.metaKey)config.editAction?.(editing,event.key);
      }
      return; // No scheduling, attachment checks, native Send in Edit.
    }
    if(event.key==="Enter"&&!event.shiftKey&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&(reserveCommand(event,rawEditor(event.target))||imageEnter(event,rawEditor(event.target))))return;
    if(config?.automated())return;
    const editor=composerFrom(event.target);
    if(!editor)return;
    if(event.key==="Escape"){armed=null;return;}
    if(event.key!=="Enter"||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||compositionEditor===editor)return;
    classify(editor);
    if(valid()&&armed.editor===editor){if(event.repeat){event.preventDefault();event.stopImmediatePropagation();}else block(event);}
  },true);
  // Virtual keyboards may emit insertParagraph instead of a keydown.
  window.addEventListener("beforeinput",event=>{
    if(event.isTrusted!==true||event.isComposing||event.inputType!=="insertParagraph"||!config?.enabled?.())return;
    const editing=ownedEdit(event.target);
    if(editing){armed=null;if(compositionEditor!==editing){stopEditSubmit(event);config.editAction?.(editing,"Enter");}return;}
    if(reserveCommand(event,rawEditor(event.target))||imageEnter(event,rawEditor(event.target)))return;
    if(config?.automated())return;
    const editor=composerFrom(event.target);if(!editor||compositionEditor===editor)return;
    classify(editor);if(valid()&&armed.editor===editor)block(event);
  },true);
  // Native pointer Send remains an explicit Send for ordinary drafts. The
  // reserved slash command cannot be submitted even by synchronous host code.
  for(const name of ["pointerdown","mousedown","click"]){
    window.addEventListener(name,event=>{
      if(!config?.enabled?.())return;
      const target=event.target instanceof Element?event.target.closest('button,[role="button"]'):null;
      // Never intercept our own Send-later button as native Send merely
      // because its accessible name contains "send".
      if(target?.closest('[data-cgpt-lb-ui="true"],#tr-native-split'))return;
      const editor=(target?.closest("form")||target?.closest("[data-composer-body]"))?.querySelector('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]');
      if(event.isTrusted===true&&editor&&config?.editing?.(editor)&&
        (target.matches('[type="submit"],[data-testid*="send"],[data-testid*="submit"]')||
        /(?:send|submit|senden|abschicken)/.test(String(target.getAttribute("aria-label")||"").toLowerCase()))){
        stopEditSubmit(event);return;
      }
      if(event.isTrusted===true&&editor&&target&&config?.transferLocked?.(editor)&&
        target.matches('[type="submit"],[data-testid*="send"],[data-testid*="submit"]')){stopEditSubmit(event);return;}
      const nativeSend=target&&(target.matches('[type="submit"],[data-testid*="send"],[data-testid*="submit"]')||
        /(?:send|submit|senden|abschicken)/.test(String(target.getAttribute("aria-label")||"").toLowerCase()));
      if(event.isTrusted===true&&nativeSend&&reserveCommand(event,editor,name==="click"))return;
      if(config?.automated())return;
      if(event.isTrusted===true&&editor&&nativeSend&&composerFrom(editor)&&
        (command(read(editor))))classify(editor);
      if(event.isTrusted===true&&valid()&&ownsSendTarget(event.target)){
        if(armed.kind==="slash")block(event);
        else if(name==="click")armed=null;
      }
    },true);
  }
  window.addEventListener("submit",event=>{
    if(!config?.enabled?.())return;
    const editor=event.target?.querySelector?.('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]');
    if(editor&&config?.editing?.(editor)){stopEditSubmit(event);armed=null;return;}
    if(event.isTrusted===true&&config?.transferLocked?.(editor)&&!config?.automated()){stopEditSubmit(event);return;}
    if(event.isTrusted===true&&reserveCommand(event,editor))return;
    if(config?.automated())return;
    if(event.isTrusted===true&&editor&&composerFrom(editor)&&
      (command(read(editor))))classify(editor);
    if(event.isTrusted===true&&valid()&&event.target===armed.form){
      if(armed.kind==="slash")block(event);
      else armed=null;
    }
  },true);
  // A native upload may happen while the controller is still loading its
  // settings. Hold a bounded, route/editor-scoped batch in this isolated
  // world; do not read clipboard outside a trusted event or persist bytes.
  let earlyAttachment=null;
  function discardEarly(){earlyAttachment=null;}
  function stageEarly(event){
    const target=event.target;
    if(config||!(target instanceof Element))return;
    let editor=rawEditor(target);
    // The native picker may be portalled outside the editor/form. Accept
    // only a trusted native file selection owned by one visible composer.
    const picker=event.type==="change"&&target.matches?.('input[type="file"]');
    if(picker){
      if(target.disabled||target.hasAttribute("capture")||target.closest('[data-cgpt-lb-ui],[role="dialog"],dialog,[role="menu"],[data-message-author-role]'))return;
      const editors=[...document.querySelectorAll('#prompt-textarea,[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]')].filter(e=>
        e.isConnected&&(e.isContentEditable||e instanceof HTMLTextAreaElement)&&e.getClientRects().length&&
        e.getBoundingClientRect().width>=10&&!e.closest('[hidden],[inert],[aria-hidden="true"],[data-cgpt-lb-ui]'));
      if(editors.length!==1)return;
      editor=editors[0];
      const f=editor.closest("form"),host=f?.closest('[data-testid="composer-container"],[data-testid="composer"],#thread-bottom')||f;
      if(!host?.contains(target)&&!/upload|attach|file/i.test([target.id,target.getAttribute("data-testid")].filter(Boolean).join(" ")))return;
    }
    if(!editor?.isConnected||(!editor.isContentEditable&&!(editor instanceof HTMLTextAreaElement)))return;
    const form=editor.closest("form");if(!form?.isConnected)return;
    const transfer=event.clipboardData||event.dataTransfer;
    const direct=Array.from(transfer?.files|| (picker?target.files:[]) ||[]);
    const files=direct.length?direct:Array.from(transfer?.items||[]).filter(i=>i.kind==="file").map(i=>i.getAsFile()).filter(Boolean);
    if(!files.length)return;
    const old=earlyAttachment;
    if(old&&(old.editor!==editor||old.route!==route()||Date.now()-old.at>15000)){discardEarly();return;}
    // Do not associate a new capture with an already present native upload.
    const host=form.closest('[data-testid="composer-container"],[data-testid="composer"],#thread-bottom')||form;
    if(!old&&host.querySelector('[data-testid*="attachment" i]:not(button),[data-testid*="file-preview" i],[data-testid*="image-preview" i],img[src^="blob:"]'))return;
    const batch=[...(old?.files||[]),...files];
    if(batch.length>10||batch.some(f=>f.name.length>255)||batch.reduce((n,f)=>n+f.size,0)>20*1024*1024){discardEarly();return;}
    earlyAttachment={route:route(),editor,form,files:batch,at:Date.now()};
  }
  // Any native click, removal, submit or Enter before adoption makes the
  // draft history ambiguous. Discard rather than associate the wrong file.
  window.addEventListener("pointerdown",e=>{if(e.isTrusted&&earlyAttachment)discardEarly();},true);
  window.addEventListener("keydown",e=>{if(e.isTrusted&&e.key==="Enter"&&earlyAttachment)discardEarly();},true);
  window.addEventListener("submit",e=>{if(e.isTrusted&&earlyAttachment)discardEarly();},true);
  function configure(options){
    config=options;
    const pending=earlyAttachment;discardEarly();
    if(!pending||!config?.enabled?.()||Date.now()-pending.at>15000||pending.route!==route()||
       !pending.editor.isConnected||pending.editor.closest("form")!==pending.form||!config.primary?.(pending.editor))return;
    config.adoptEarlyFiles?.(pending.editor,pending.files);
  }
  // Observe original native File objects before provider window handlers
  // consume the event. Never prevent default, stop propagation or read the
  // clipboard outside a user-initiated attachment event.
  for(const name of ["paste","drop","change"]){
    window.addEventListener(name,event=>{
      if(event.isTrusted!==true)return;
      if(config?.enabled?.())config.captureFiles?.(event);
      else if(!config)stageEarly(event);
    },true);
  }
  window.addEventListener("popstate",()=>{armed=null;discardEarly();},true);
  window.addEventListener("hashchange",()=>{armed=null;discardEarly();},true);
  window.__turnrelayQueueGuardV1=Object.freeze({
    version:13,
    configured:()=>Boolean(config?.enabled),
    configure,
    isArmed:()=>valid(),
    editor:()=>valid()?armed.editor:null,
    kind:()=>valid()?armed.kind:null,
    signal:notify,
    clear:editor=>{
      if(armed?.editor===editor&&!read(editor).trim()){armed=null;return true;}
      return false;
    }
  });
})();
