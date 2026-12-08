// Shared, passive, local-only tooltip renderer. Only explicitly registered extension controls are eligible.
(()=>{
  "use strict";
  if(globalThis.__trFeatureHelpV1)return;
  const descriptions=new WeakMap();
  let target=null,timer=null,bubble=null,observer=null,focusTarget=null;
  function dismiss(){
    if(timer!==null)clearTimeout(timer);timer=null;
    observer?.disconnect();observer=null;bubble?.remove();bubble=null;target=null;
  }
  function find(n){for(let x=n;x&&x!==document;x=x.parentElement)if(descriptions.has(x))return x;return null;}
  function show(n){
    if(target!==n||!n.isConnected||n.hidden||!document.body||!n.getClientRects().length){dismiss();return;}
    // Do not compete with native modals or menus.
    if(document.querySelector('[aria-modal="true"],[role="menu"][data-state="open"]')){dismiss();return;}
    const description=descriptions.get(n);if(!description){dismiss();return;}
    const b=document.createElement("div");b.dataset.cgptLbUi="true";b.dataset.trFeatureTooltip="true";b.setAttribute("aria-hidden","true");
    b.textContent=description;
    Object.assign(b.style,{position:"fixed",zIndex:"2147482901",pointerEvents:"none",background:"Canvas",color:"CanvasText",
      border:"1px solid color-mix(in srgb, CanvasText 18%, Canvas)",borderRadius:"8px",padding:"8px 10px",font:"12px/1.45 system-ui",
      boxShadow:"0 3px 12px #0002",maxWidth:"min(260px, calc(100vw - 16px))",boxSizing:"border-box",overflowWrap:"anywhere",visibility:"hidden"});
    document.body.append(b);bubble=b;
    const r=n.getBoundingClientRect(),v=b.getBoundingClientRect(),pad=8;
    // Prefer above then below; avoid the target if neither placement fits.
    let y=r.top-v.height-pad;
    if(y<pad)y=r.bottom+pad;
    if(y+v.height>innerHeight-pad){dismiss();return;}
    b.style.left=Math.max(pad,Math.min(innerWidth-v.width-pad,r.left+(r.width-v.width)/2))+"px";
    b.style.top=y+"px";b.style.visibility="visible";
    observer=new MutationObserver(()=>{if(!n.isConnected||n.hidden||!n.getClientRects().length||document.querySelector('[aria-modal="true"],[role="menu"][data-state="open"]'))dismiss();});
    observer.observe(document.body,{childList:true,subtree:true});
    observer.observe(n,{attributes:true,attributeFilter:["hidden","style","class"]});
  }
  function schedule(n){
    if(!n||target===n)return;
    dismiss();target=n;timer=setTimeout(()=>{timer=null;show(n);},450);
  }
  document.addEventListener("pointerover",e=>{const n=find(e.target);if(n)schedule(n);else if(target&&target!==focusTarget)dismiss();},true);
  document.addEventListener("pointerout",e=>{if(target&&find(e.target)===target&&find(e.relatedTarget)!==target&&focusTarget!==target)dismiss();},true);
  document.addEventListener("focusin",e=>{focusTarget=find(e.target);if(focusTarget)schedule(focusTarget);else dismiss();},true);
  document.addEventListener("focusout",()=>{focusTarget=null;dismiss();},true);
  document.addEventListener("keydown",e=>{if(e.key==="Escape")dismiss();},true);
  for(const e of ["pointerdown","dragstart","scroll"])document.addEventListener(e,dismiss,true);
  window.addEventListener("resize",dismiss);window.addEventListener("blur",dismiss);
  globalThis.__trFeatureHelpV1={
    register(node,description){
      if(!node||!description)return;
      if(target===node&&descriptions.get(node)!==description)dismiss();
      if(descriptions.get(node)!==description)descriptions.set(node,description);
      if(node.getAttribute("aria-description")!==description)node.setAttribute("aria-description",description);
      // Suppress browser native title only for registered controls.
      if(node.hasAttribute("title"))node.removeAttribute("title");
    },dismiss
  };
})();

// Shared, local-only inline confirmation; no browser dialogs, no send path.
// A remounted or disabled initiating control invalidates the confirmation.
(()=>{
  "use strict";
  if(globalThis.__trInlineConfirmV1)return;
  let active=null;
  function dismiss(restore=false){
    const old=active;active=null;if(!old)return;
    old.row.remove();
    if(restore&&old.anchor.isConnected&&!old.anchor.disabled)old.anchor.focus();
  }
  function request(anchor,message,confirmLabel,cancelLabel,action,mount){
    dismiss();
    if(!anchor?.isConnected||anchor.disabled||typeof action!=="function")return;
    const row=document.createElement("div");row.className="tr-local-confirm";row.dataset.cgptLbUi="true";
    row.setAttribute("role","group");row.setAttribute("aria-label",message);
    Object.assign(row.style,{display:"flex",alignItems:"center",flexWrap:"wrap",gap:"6px",padding:"5px 0",font:"12px/1.4 system-ui,sans-serif"});
    const note=document.createElement("span");note.textContent=message;note.style.flex="1 1 160px";
    function button(label,cls,handler){
      const b=document.createElement("button");b.type="button";b.className=cls;b.textContent=label;
      Object.assign(b.style,{font:"inherit",padding:"4px 8px",border:"1px solid color-mix(in srgb,currentColor 22%,transparent)",borderRadius:"6px",cursor:"pointer"});
      b.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted&&active?.row===row)handler();});return b;
    }
    const cancel=button(cancelLabel,"tr-local-confirm-cancel",()=>dismiss(true));
    const yes=button(confirmLabel,"tr-local-confirm-accept",()=>{
      const allowed=anchor.isConnected&&!anchor.disabled&&row.isConnected;
      dismiss(false);if(allowed)action();
    });
    row.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();dismiss(true);}});
    row.append(note,cancel,yes);
    if(mount?.isConnected)mount.append(row);
    else anchor.parentElement?.insertAdjacentElement("afterend",row);
    if(!row.isConnected)return;
    active={row,anchor};cancel.focus();
  }
  globalThis.__trInlineConfirmV1={request,dismiss};
})();
