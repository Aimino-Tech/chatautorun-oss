(() => {
  "use strict";

  const DEFAULT_SETTINGS = Object.freeze({languageMode:"en",nextPromptQueueEnabled:true});
  const ids=["nextPromptQueueEnabled","languageMode"];
  const saved=document.getElementById("saved");

  document.addEventListener("DOMContentLoaded", init);

  async function init() {
    initPR01();
    const settings = normalize(await storageGetAll());
    renderSettings(settings);
    applyLanguage(settings.languageMode);
    for (const id of ids) document.getElementById(id)?.addEventListener("change", saveFromForm);
    void initV19Timing();
    refreshPopupHelp();
    if(globalThis.__trFeatureHelpV1){document.addEventListener("change",()=>setTimeout(refreshPopupHelp,0));document.addEventListener("click",()=>setTimeout(refreshPopupHelp,0));}
  }

  function refreshPopupHelp(){
    const api=globalThis.__trFeatureHelpV1;if(!api)return;
    const de=document.documentElement.lang==="de";
    const copy={
      "#prMinimize":["Collapse ChatAutoRun.","ChatAutoRun einklappen."],
      ".brand-copy":["Drag to move this window when opened inside ChatGPT.","Das Fenster in ChatGPT durch Ziehen verschieben."],
      "#nextPromptQueueEnabled":["Enable or disable automatic prompt delivery without deleting your queue.","Automatischen Versand ein- oder ausschalten, ohne die Warteschlange zu löschen."],
      "#languageMode":["Choose English or German for the extension interface.","Wähle Englisch oder Deutsch für die Erweiterungsoberfläche."],
      "#v19Mode":["Choose when scheduled prompts are sent.","Wähle, wann geplante Prompts gesendet werden."],
      "#v19Duration":["Wait this long after ChatGPT finishes before sending the next prompt.","So lange nach einer fertigen Antwort warten, bevor der nächste Prompt gesendet wird."],
      "#v19Unit":["Choose seconds, minutes or hours.","Sekunden, Minuten oder Stunden auswählen."],
      "#v19Apply":["Save these timing settings for the current conversation.","Zeiteinstellungen für diesen Chat speichern."],
    };
    for(const [selector,words] of Object.entries(copy))for(const el of document.querySelectorAll(selector)){
      const reason=el.disabled?(de?" Derzeit nicht verfügbar; prüfe die Einstellungen.":" Currently unavailable; check the settings."):"";
      api.register(el,words[de?1:0]+reason);
      // Passive keyboard access to a disabled control through its existing label.
      if(el.disabled&&el.parentElement?.tagName==="LABEL"){el.parentElement.tabIndex=0;api.register(el.parentElement,words[de?1:0]+reason);}
    }
  }

  function initPR01(){
    if(typeof window==="undefined")return;
    const el=id=>document.getElementById(id),embedded=window.self!==window.top;
    if(!el("prMinimize"))return;
    document.documentElement.dataset.embedded=String(embedded);
    let hostOrigin=null;
    if(embedded){try{const u=new URL(location.ancestorOrigins?.[0]||document.referrer);if(u.protocol==="https:"&&["chatgpt.com","chat.openai.com"].includes(u.hostname))hostOrigin=u.origin;}catch{}}
    const notify=(action,fields={})=>{if(hostOrigin)window.parent.postMessage({type:"tr-pr01-popup",action,...fields},hostOrigin);};
    el("prMinimize").addEventListener("click",()=>{if(embedded)notify("close");else window.close();});
    if(embedded){
      const header=document.querySelector(".brand");let drag=null;
      header.addEventListener("pointerdown",ev=>{if(ev.target.closest("button,input,label,a")||ev.button!==0)return;drag={x:ev.screenX,y:ev.screenY};header.setPointerCapture(ev.pointerId);});
      header.addEventListener("pointermove",ev=>{if(!drag)return;notify("move",{dx:ev.screenX-drag.x,dy:ev.screenY-drag.y});drag={x:ev.screenX,y:ev.screenY};});
      for(const type of ["pointerup","pointercancel","lostpointercapture"])header.addEventListener(type,()=>{if(drag)notify("save-position");drag=null;});
      window.addEventListener("keydown",ev=>{if(ev.key==="Escape"){ev.preventDefault();notify("close");}});
    }
  }

  async function initV19Timing(){
    const mode=document.getElementById("v19Mode"),duration=document.getElementById("v19Duration"),unit=document.getElementById("v19Unit"),
      apply=document.getElementById("v19Apply"),hint=document.getElementById("v19TimingHint");
    if(!mode||!duration||!unit||!apply||!hint||!chrome.tabs)return;
    const german=()=>document.documentElement.lang==="de";
    const say=(en,de,visible=true)=>{hint.textContent=german()?de:en;hint.dataset.visible=String(visible);};
    const tab=await getActiveTab();
    if(!tab?.id)return;
    const request=payload=>new Promise(resolve=>chrome.tabs.sendMessage(tab.id,payload,r=>{
      if(chrome.runtime.lastError)resolve(null);else resolve(r);
    }));
    const current=await request({type:"tr-v19-timing-get"});
    if(!current?.ok){say("Open ChatGPT to configure this chat.","ChatGPT öffnen, um diesen Chat einzustellen.");return;}
    if(current.testMode){say("Diagnostic timing is active. Timing cannot be changed here.","Diagnose-Zeitsteuerung aktiv.");return;}
    let savedMode=current.mode,savedSeconds=current.seconds;
    mode.value=current.mode;
    const divisor=current.seconds%3600===0?3600:current.seconds%60===0?60:1;
    unit.value=String(divisor);duration.value=String(current.seconds/divisor);
    for(const el of [duration,unit,apply])el.disabled=false;
    const validate=()=>{
      refreshPopupHelp();
      const label=document.querySelector('label[for="v19Duration"]');
      if(label){label.dataset.trEn="Delay";label.dataset.trDe="Verzögerung";label.textContent=german()?label.dataset.trDe:label.dataset.trEn;}
      const seconds=Number(duration.value)*Number(unit.value);
      const valid=duration.value!==""&&Number.isInteger(seconds)&&seconds>=3&&seconds<=86400;
      const dirty=mode.value!==savedMode||seconds!==savedSeconds;
      duration.setAttribute("aria-invalid",String(!valid));apply.disabled=!valid||!dirty;apply.hidden=false;
      say("Supported delay: 3 seconds–24 hours.","Verzögerung: 3 Sekunden–24 Stunden.",!valid);


      return valid?seconds:null;
    };
    for(const el of [mode,duration,unit])el.addEventListener("input",validate);
    validate();
    apply.addEventListener("click",async()=>{
      const seconds=validate();if(seconds===null)return;
      const selectedMode=mode.value;
      const commit=async()=>{
        if(mode.value!==selectedMode||Number(duration.value)*Number(unit.value)!==seconds)return;
        apply.disabled=true;
        const active=await getActiveTab();
        if(active?.id!==tab.id||mode.value!==selectedMode||Number(duration.value)*Number(unit.value)!==seconds){
          validate();say("Settings changed. Review and apply again.","Einstellungen geändert. Erneut prüfen und speichern.");return;
        }
        const r=await request({type:"tr-v19-timing-set",route:current.route,mode:selectedMode,seconds});
        if(r?.ok&&r.route===current.route&&r.seconds===seconds&&r.mode===selectedMode){savedMode=r.mode;savedSeconds=r.seconds;apply.hidden=false;say("Applied to current chat.","Für aktuellen Chat gespeichert.",true);}
        else say("Not confirmed. Reopen settings and review.","Nicht bestätigt. Einstellungen erneut öffnen.");
        apply.disabled=mode.value===savedMode&&Number(duration.value)*Number(unit.value)===savedSeconds;
      };
      await commit();
    });
  }

  function storageGetAll() {
    return new Promise((resolve) => {
      if (!hasChromeStorage()) return resolve({});
      chrome.storage.local.get([...ids,"languageMode","settings","cgptLongChatLoader.uiLanguage"], (value) => resolve(value || {}));
    });
  }

  function storageSet(value) {
    return new Promise((resolve) => {
      if (!hasChromeStorage()) return resolve(false);
      chrome.storage.local.set(value, () => resolve(!chrome.runtime.lastError));
    });
  }

  function hasChromeStorage() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  function renderSettings(settings) {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (el.type === "checkbox") el.checked = Boolean(settings[id]);
      else el.value = String(settings[id] ?? "");
    }
  }

  async function saveFromForm() {
    const next={};
    for (const id of ids) {
      const el=document.getElementById(id);
      if (el) next[id]=el.type==="checkbox"?el.checked:el.value;
    }
    const settings=normalize(next);
    renderSettings(settings);
    applyLanguage(settings.languageMode);
    // Only the visible queue switch is user-editable in the OSS popup.
    const ok=await storageSet({nextPromptQueueEnabled:settings.nextPromptQueueEnabled,languageMode:settings.languageMode});
    if(saved) {
      saved.textContent=ok?(settings.languageMode==="de"?"Gespeichert":"Saved"):(settings.languageMode==="de"?"Nicht gespeichert":"Not saved");
      clearTimeout(saveFromForm.timer);
      saveFromForm.timer=setTimeout(()=>{saved.textContent="";},900);
    }
  }
  function normalize(value) {
    const source=value&&typeof value==="object"?value:{};
    const merged={...DEFAULT_SETTINGS,...source.settings,...source};
    return {
      languageMode:normalizeLanguageMode(source.languageMode??source.settings?.languageMode??source["cgptLongChatLoader.uiLanguage"]),
      nextPromptQueueEnabled:merged.nextPromptQueueEnabled!==false,
    };
  }
  function normalizeLanguageMode(value) {
    const candidate=String(value || (typeof navigator!=="undefined"?navigator.language:"en") || "en").toLowerCase();
    return candidate==="de"||candidate.startsWith("de-")?"de":"en";
  }

  function applyLanguage(langValue) {
    const lang = normalizeLanguageMode(langValue);
    if (document.documentElement) document.documentElement.lang = lang;
    for (const el of (document.querySelectorAll?.("[data-tr-en][data-tr-de]") || [])) {
      el.textContent = lang === "en" ? el.dataset.trEn : el.dataset.trDe;
    }
    refreshPopupHelp();
  }

  function getActiveTab() {
    return new Promise((resolve) => {
      // Embedded settings are bound to their containing tab, not the active tab.
      if(typeof window!=="undefined"&&window.self!==window.top){
        chrome.runtime.sendMessage({type:"tr-v19-embedded-tab"},response=>{
          if(chrome.runtime.lastError||!response?.ok)resolve(null);
          else resolve(response.tab);
        });return;
      }
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs && tabs[0] ? tabs[0] : null);
      });
    });
  }

})();
