const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const rootDir = path.resolve(__dirname, "..");
const contentScript = fs.readFileSync(path.join(rootDir, "content.js"), "utf8");

class ElementMock {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.nodeName = this.tagName;
    this.attributes = new Map();
    this.children = [];
    this.parentElement = null;
    this.listeners = new Map();
    this.dataset = {};
    this.style = {
      setProperty: (name, value) => {
        this.style[name] = value;
      },
      removeProperty: (name) => {
        delete this.style[name];
      }
    };
    this.classList = {
      values: new Set(),
      add: (...names) => names.forEach((name) => this.classList.values.add(name)),
      remove: (...names) => names.forEach((name) => this.classList.values.delete(name)),
      contains: (name) => this.classList.values.has(name)
    };
    this.hidden = false;
    if (this.tagName === "TEXTAREA" || this.tagName === "INPUT") this.value = "";
    this._textContent = "";
    this.clickCount = 0;
    this.scrollIntoViewCount = 0;
    this.lastScrollIntoViewArg = null;
    this.rect = null;
  }

  get id() {
    return this.getAttribute("id") || "";
  }

  set id(value) {
    this.setAttribute("id", value);
  }

  get className() {
    return Array.from(this.classList.values).join(" ");
  }

  set className(value) {
    this.setAttribute("class", value);
  }

  get textContent() {
    return this._textContent + this.children.map((child) => child.textContent).join("");
  }

  set textContent(value) {
    this._textContent = String(value || "");
    this.children = [];
  }

  get childNodes() {
    const nodes = [];
    if (this._textContent) nodes.push({ textContent: this._textContent });
    return nodes.concat(this.children);
  }

  get isConnected() { return getRoot(this).tagName === "HTML"; }
  get nextElementSibling() {
    const siblings = this.parentElement?.children;
    return siblings?.[siblings.indexOf(this) + 1] || null;
  }

  replaceChildren(...children) {
    for (const child of this.children.slice()) child.remove();
    this._textContent = "";
    this.append(...children);
  }

  appendChild(child) {
    child.remove();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  append(...children) {
    children.forEach((child) => this.appendChild(child));
  }

  prepend(child) {
    child.parentElement = this;
    this.children.unshift(child);
    return child;
  }

  insertBefore(child, beforeNode) {
    if (child === beforeNode) return child;
    child.remove();
    child.parentElement = this;
    const index = this.children.indexOf(beforeNode);
    if (index < 0) this.children.push(child);
    else this.children.splice(index, 0, child);
    return child;
  }

  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  setAttribute(name, value) {
    const text = String(value);
    this.attributes.set(name, text);
    if (name === "class") {
      this.classList.values = new Set(text.split(/\s+/).filter(Boolean));
    }
    if (name === "hidden") this.hidden = true;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[key] = text;
    }
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === "hidden") this.hidden = false;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  dispatchEvent(event) {
    event.target = event.target || this;
    for (const handler of this.listeners.get(event.type) || []) handler(event);
    return true;
  }

  click() {
    if (this.disabled) return;
    this.clickCount += 1;
    this.dispatchEvent({ type: "click", target: this, stopPropagation() {}, preventDefault() {} });
  }

  focus() {}
  select() {}
  scrollIntoView(arg) {
    this.scrollIntoViewCount += 1;
    this.lastScrollIntoViewArg = arg;
  }
  getBoundingClientRect() {
    return this.rect || { top: 1000, bottom: 1100, width: 100, height: 100 };
  }

  contains(node) {
    if (node === this) return true;
    return this.children.some((child) => child.contains(node));
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches(selector)) return node;
      node = node.parentElement;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const result = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) result.push(child);
        visit(child);
      }
    };
    visit(this);
    return result;
  }

  matches(selector) {
    return selector.split(",").some((part) => matchesSimpleSelector(this, part.trim()));
  }

  input() {
    this.dispatchEvent({ type: "input", target: this });
  }

  compareDocumentPosition(other) {
    const root = getRoot(this);
    const ordered = [];
    const visit = (node) => {
      ordered.push(node);
      node.children.forEach(visit);
    };
    visit(root);
    return ordered.indexOf(this) < ordered.indexOf(other) ? 4 : 2;
  }
}

function getRoot(node) {
  let current = node;
  while (current.parentElement) current = current.parentElement;
  return current;
}

function matchesSimpleSelector(el, selector) {
  if (!selector) return false;
  if (selector === "*") return true;
  if (selector.includes(" ")) {
    const parts = selector.split(/\s+/);
    return matchesSimpleSelector(el, parts.at(-1)) && Boolean(el.closest(parts.slice(0, -1).join(" ")));
  }
  if (selector.startsWith("#")) return el.id === selector.slice(1);
  if (selector.startsWith(".")) return el.classList.contains(selector.slice(1));
  if (/^[a-z]+$/i.test(selector)) return el.tagName.toLowerCase() === selector.toLowerCase();

  const tagMatch = selector.match(/^([a-z]+)?(\[.+\])$/i);
  if (tagMatch && tagMatch[1] && el.tagName.toLowerCase() !== tagMatch[1].toLowerCase()) return false;

  const attrParts = Array.from(selector.matchAll(/\[([^\]=~^*$\s]+)([*^$]?=)?["']?([^"'\]]*)["']?(?:\s+i)?\]/g));
  if (!attrParts.length) return false;
  return attrParts.every(([, name, op, expected]) => {
    const actual = el.getAttribute(name);
    if (actual === null) return false;
    if (!op) return true;
    const a = String(actual).toLowerCase();
    const e = String(expected).toLowerCase();
    if (op === "=") return a === e;
    if (op === "^=") return a.startsWith(e);
    if (op === "*=") return a.includes(e);
    if (op === "$=") return a.endsWith(e);
    return false;
  });
}

function makeTurn(id, role, text) {
  const turn = new ElementMock("article");
  turn.setAttribute("data-testid", `conversation-turn-${id}`);
  turn.setAttribute("data-message-id", id);
  const roleEl = new ElementMock("span");
  roleEl.setAttribute("data-message-author-role", role);
  roleEl.textContent = role;
  const body = new ElementMock("div");
  body.classList.add("markdown");
  body.textContent = text;
  turn.append(roleEl, body);
  return turn;
}

function makeDilUnit(id, role, text) {
  // Observed in active Chrome on 2026-11-12: one data-turn-key wraps BOTH
  // messages. Each data-chatgpt-search-unit-key identifies ONE real message.
  const unit = new ElementMock("div");
  unit.setAttribute("data-chatgpt-search-unit-key", `fallback-turn-0:${role === "user" ? 0 : 1}:${role}`);
  unit.setAttribute("data-chatgpt-search-message-ids", id);
  const inner = new ElementMock("div");
  inner.setAttribute("data-content-search-unit-key", unit.getAttribute("data-chatgpt-search-unit-key"));
  inner.textContent = text;
  unit.appendChild(inner);
  return unit;
}

function createKeyEvent(key, target) {
  return {
    type: "keydown",
    key,
    target,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {}
  };
}

function createModifiedKeyEvent(key, target, modifiers = {}) {
  return {
    ...createKeyEvent(key, target),
    ctrlKey: Boolean(modifiers.ctrlKey),
    altKey: Boolean(modifiers.altKey),
    shiftKey: Boolean(modifiers.shiftKey),
    metaKey: Boolean(modifiers.metaKey)
  };
}

async function loadContent(storageData = {}, initialSessionValues = {}, options = {}) {
  // These historical unit fixtures assert the optional verified-receipt
  // policy. Production defaults to click-first; browser_click_first_e2e.py
  // exercises that default with genuine Chromium and ignored native sends.
  storageData = {queueDeliveryPolicy:"verified", ...storageData};
  const intervals = [];
  const mutationObservers = [];
  const deferredTimeouts = [];
  const queueRetryTimeouts = [];
  const settingsTimeouts = [];
  let nextTimeoutId = 0;
  let currentTime = Number(options.now) || Date.now();
  const NativeDate = Date;
  class ClockDate extends NativeDate {
    static now() {
      return options.fakeClock ? currentTime : NativeDate.now();
    }
  }
  const documentElement = new ElementMock("html");
  const head = new ElementMock("head");
  const body = new ElementMock("body");
  const main = new ElementMock("main");
  const composer = new ElementMock("div");
  composer.id = "prompt-textarea";
  composer.setAttribute("contenteditable", "true");
  composer.setAttribute("role", "textbox");
  composer.textContent = "follow up question";
  const fallbackComposer = new ElementMock("textarea");
  fallbackComposer.setAttribute("aria-label", "ChatGPT-Eingabe");
  fallbackComposer.style.display = "none";
  const sendButton = new ElementMock("button");
  sendButton.setAttribute("data-testid", "send-button");
  sendButton.setAttribute("aria-label", "Send prompt");
  const busy = new ElementMock("div");
  busy.setAttribute("aria-busy", "true");

  documentElement.append(head, body);
  body.append(main, ...(options.includeFallbackComposer ? [fallbackComposer] : []));
  if (options.nativeInline) {
    const form = new ElementMock("form");
    form.append(composer, sendButton);body.append(form);
  } else body.append(composer, sendButton);
  const turns = Array.isArray(options.turns) && options.turns.length
    ? options.turns
    : [
      makeTurn("u1", "user", "Question 1"),
      makeTurn("a1", "assistant", "Answer 1"),
      makeTurn("u2", "user", "Question 2"),
      makeTurn("a2", "assistant", "Answer 2")
    ];
  main.append(...turns);
  if (options.replyActive !== false) main.append(busy);

  const documentListeners = new Map();
  const runtimeListeners = [];
  const document = {
    documentElement,
    head,
    body,
    hidden: false,
    readyState: "complete",
    addEventListener(type, handler) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(handler);
    },
    dispatchEvent(event) {
      for (const handler of documentListeners.get(event.type) || []) handler(event);
    },
    createElement(tagName) {
      return new ElementMock(tagName);
    },
    createElementNS(_ns, tagName) { return new ElementMock(tagName); },
    getElementById(id) {
      return documentElement.querySelector(`#${id}`);
    },
    querySelector(selector) {
      return documentElement.querySelector(selector);
    },
    querySelectorAll(selector) {
      return documentElement.querySelectorAll(selector);
    },
    getElementsByTagName(tagName) {
      return documentElement.querySelectorAll(tagName);
    }
  };

  const windowListeners = new Map();
  const window = {
    innerHeight: Number(options.innerHeight) || 720,
    // Model the native layout guard's computed-style dependency.
    getComputedStyle(node) {
      return {display:node.hidden?"none":node.style.display||"block",
        visibility:node.style.visibility||"visible",
        columnGap:node.style.columnGap||"0px",
        marginInlineEnd:node.style.marginInlineEnd||"0px",
        backgroundColor:node.style.backgroundColor||"rgba(0, 0, 0, 0)",
        color:node.style.color||"rgb(0, 0, 0)"};
    },
    addEventListener(type, handler) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(handler);
    },
    dispatchEvent(event) {
      for (const handler of windowListeners.get(event.type) || []) handler(event);
    },
    setTimeout(callback, delay) {
      const id = ++nextTimeoutId;
      if (options.backgroundHandler && delay === 6000) {
        deferredTimeouts.push({id,delay,callback,active:true});
        return id;
      }
      if (options.deferSettingsTimeout && delay === 1500) {
        settingsTimeouts.push({ id, delay, callback, active: true });
        return id;
      }
      if (options.deferQueueRetry && (delay === 80 || delay === 240)) {
        queueRetryTimeouts.push({ id, delay, callback, active: true });
        return id;
      }
      if (options.deferToastTimeout && delay === 2500) {
        deferredTimeouts.push({ id, delay, callback, active: true });
        return id;
      }
      callback();
      return id;
    },
    clearTimeout(id) {
      const task = [...deferredTimeouts, ...queueRetryTimeouts, ...settingsTimeouts].find((candidate) => candidate.id === id);
      if (task) task.active = false;
    },
    setInterval(callback) {
      intervals.push(callback);
      return intervals.length;
    },
    clearInterval() {},
    CSS: { supports: () => true }
  };

  const sessionValues = new Map(Object.entries(initialSessionValues).map(([key, value]) => [key, String(value)]));
  // Earlier UI tests intentionally exercise a user-chosen collapsed panel.
  // New recovery tests pass realDefaultPanel:true to verify fresh installations
  // show stored prompts automatically.
  if (!options.realDefaultPanel && !sessionValues.has("cgptLongChatLoader.nextPromptPanelCollapsed.v3"))
    sessionValues.set("cgptLongChatLoader.nextPromptPanelCollapsed.v3", "true");
  let storageGetCallCount = 0;
  const localValues = new Map();
  const context = {
    URL, URLSearchParams,
    Date: ClockDate,
    console,
    location: {
      href: "https://chatgpt.com/c/example",
      origin: "https://chatgpt.com",
      pathname: "/c/example"
    },
    localStorage: {
      setItem(key,value) {
        if (options.persistLocalStorage) localValues.set(key,String(value));
      },
      getItem(key) {
        return options.persistLocalStorage ? localValues.get(key) || null : null;
      },
      removeItem(key) {
        if (options.persistLocalStorage) localValues.delete(key);
      }
    },
    sessionStorage: {
      setItem(key, value) {
        if (options.sessionStorageUnavailable) throw new Error("sessionStorage unavailable");
        sessionValues.set(key, String(value));
      },
      getItem(key) {
        if (options.sessionStorageUnavailable) throw new Error("sessionStorage unavailable");
        return sessionValues.has(key) ? sessionValues.get(key) : null;
      },
      removeItem(key) {
        if (options.sessionStorageUnavailable) throw new Error("sessionStorage unavailable");
        sessionValues.delete(key);
      }
    },
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
    Event: class Event {
      constructor(type) {
        this.type = type;
      }
    },
    Element: ElementMock,
    HTMLElement: ElementMock,
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    MutationObserver: class MutationObserver {
      constructor(callback) {
        this.callback = callback;
        this.options = null;
        mutationObservers.push(this);
      }
      observe(_target, observerOptions) {
        this.options = observerOptions;
      }
      disconnect() {}
      notify(mutation) {
        if (mutation.type === "attributes"
          && Array.isArray(this.options && this.options.attributeFilter)
          && !this.options.attributeFilter.includes(mutation.attributeName)) return;
        this.callback([mutation]);
      }
    },
    requestIdleCallback(callback) {
      callback();
    },
    requestAnimationFrame(callback) {
      callback();
    },
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    setInterval: window.setInterval,
    clearInterval: window.clearInterval,
    document,
    window,
    innerHeight: Number(options.innerHeight) || 720,
    chrome: {
      runtime: {
        onMessage: { addListener(fn) { runtimeListeners.push(fn); } },
        ...(options.backgroundHandler ? {sendMessage: options.backgroundHandler} : {})
      },
      storage: {
        onChanged: { addListener() {} },
        local: {
          get(_keys, callback) {
            storageGetCallCount += 1;
            if (storageGetCallCount === options.hangStorageGetOnCall) return;
            callback(storageData);
          },
          set(value, callback) {
            Object.assign(storageData, value);
            if (callback) callback();
          }
        }
      }
    }
  };
  if(options.captureMock){
    let selected=null;
    document.createRange=()=>({selectNodeContents(node){this.node=node;}});
    window.getSelection=()=>({removeAllRanges(){selected=null;},addRange(range){selected=range.node;}});
    document.execCommand=(command,_unused,text)=>{
      if(command==="delete"&&selected){selected.textContent="";return true;}
      if(command==="insertText"&&selected){selected.textContent=String(text);return true;}
      return false;
    };
  }
  context.CSS = window.CSS;
  if (options.enableWebCrypto) {
    context.crypto = require("node:crypto").webcrypto;
    context.TextEncoder = TextEncoder;
  }

  let source = contentScript;
  if (options.exposeTurnEvidence) {
    const anchor = "  function readPlanAReplyEvidence(";
    assert.ok(source.includes(anchor), "reply evidence test hook target must exist");
    source = source.replace(anchor, "  window.__queueReplyEvidenceForTest = () => readPlanAReplyEvidence();\n" + anchor);
  }
  if (options.exposeHandoffMode) source=source.replace(
    "    function carryHandoffQueueMode(state, destination, source) {",
    "  window.__handoffOwnsRouteForTest = (state,route) => handoffOwnsRoute(state,route);\n  window.__handoffModeForTest = (state,destination,source) => carryHandoffQueueMode(state,destination,source);\n  function carryHandoffQueueMode(state,destination,source) {");
  if(options.v19Core) source=source.replace("    function setPlanAWaitSeconds(value) {", `
    window.__v19CoreTest={
      state:()=>getActiveNextPromptQueueState(),
      wait:setPlanAWaitSeconds,
      repeat:updateRepeatCount,enqueue:queueRepeatedMessage,
      workerReason:()=>lastQueueWorkerReason,
      capture:activateTypedInlineQueue
    };
    function setPlanAWaitSeconds(value) {`);
  vm.runInNewContext(source, context, { filename: "content.js" });
  await Promise.resolve();
  if (options.backgroundHandler) for(let i=0;i<25;i++) await Promise.resolve();

  return {
    context,
    v19:window.__v19CoreTest,
    popup(type,data={}){
      let result;for(const fn of runtimeListeners)fn({type,...data},{},r=>{result=r;});
      return result;
    },
    document,
    body,
    main,
    composer,
    fallbackComposer,
    sendButton,
    busy,
    intervals,
    mutationObservers,
    sessionValues,
    runDeferredTimeouts(delay) {
      for (const task of deferredTimeouts) {
        if (!task.active || task.delay !== delay) continue;
        task.active = false;
        task.callback();
      }
    },
    runSettingsTimeouts() {
      for (const task of settingsTimeouts) {
        if (!task.active) continue;
        task.active = false;
        task.callback();
      }
    },
    runQueueRetryTimeouts() {
      for (const task of queueRetryTimeouts) {
        if (!task.active) continue;
        task.active = false;
        task.callback();
      }
    },
    advanceTime(ms) {
      currentTime += Number(ms) || 0;
    }
  };
}

function savedQueues(page) {
  const text=page.sessionValues.get("cgptLongChatLoader.nextPromptQueues.v2");
  return text ? JSON.parse(text).queues : {};
}
const route="https://chatgpt.com/c/example";

function testQueues(byRoute) {
  return {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({
    schemaVersion:2,queues:Object.fromEntries(Object.entries(byRoute).map(([routeKey,items])=>[
      routeKey,{routeKey,modeConfigured:true,planBEnabled:false,items:items.map(([id,prompt])=>({id,prompt,routeKey,queuedAt:1_000_000,
        source:"repeat-ui",repeatRemaining:1,repeatTotal:1}))}
    ]))
  })};
}
function getRemove(page,index=0) {
  const panel=page.document.getElementById("tr-inline-composer-queue");
  assert.ok(panel,"inline queue must exist");
  if(!panel.querySelectorAll(".tr-v19-row").length)panel.querySelector(".tr-v19-expand").click();
  const rows=panel.querySelectorAll(".tr-v19-row");
  const button=rows[index]&&rows[index].querySelector(".tr-v19-remove");
  assert.ok(button,"Remove button must exist");assert.equal(button.disabled,false);return button;
}
function clickRemove(page,index=0){getRemove(page,index).click();}

test("Stale Remove after route change preserves both source and destination (BEH-02)",async()=>{
  const other="https://chatgpt.com/c/other";
  const page=await loadContent({nextPromptQueueEnabled:true},
    testQueues({[route]:[["source-id","Remove source"]],[other]:[["other-id","Keep other"]]}),
    {realDefaultPanel:true,replyActive:false,nativeInline:true});
  const staleRemove=getRemove(page);
  page.context.location.pathname="/c/other";
  page.context.location.href=other;
  staleRemove.click();
  const q=savedQueues(page);
  assert.equal(q[route].items[0].id,"source-id","stale control must not remove source");
  assert.equal(q[other].items[0].prompt,"Keep other","other chat unaffected");
});

test("Remove one carried-over item from both chats; immutable legacy checkpoint cannot resurrect it",async()=>{
  const other="https://chatgpt.com/c/other";
  const third="https://chatgpt.com/c/independent";
  const copiedId="carried-uuid";
  const page=await loadContent({nextPromptQueueEnabled:true},
    {...testQueues({[route]:[[copiedId,"Same copied message"],["remain","Remaining"]],
      [other]:[[copiedId,"Same copied message"]],
      [third]:[["independent","Same copied message"]]}),
      "cgptLongChatLoader.recovery.v1":JSON.stringify({
        type:"max-length",phase:"handoff-confirm",oldRoute:route,targetRoute:other,
        savedItems:[{id:copiedId,prompt:"Same copied message",routeKey:route,queuedAt:1_000_000}]})},
    {realDefaultPanel:true,replyActive:false,nativeInline:true});
  clickRemove(page);
  const q=savedQueues(page);
  assert.deepEqual(q[route].items.map(i=>i.id),["remain"],"only selected source item removed");
  assert.ok(!q[other]||!q[other].items.some(i=>i.id===copiedId),"handoff copy removed too");
  assert.equal(q[third].items[0].id,"independent","separate user queue remains");
  const savedRecovery=JSON.parse(page.sessionValues.get("cgptLongChatLoader.recovery.v1"));
  assert.ok(savedRecovery.savedItems.some(i=>i.id===copiedId),"OSS preserves the immutable legacy checkpoint");
  const reloaded=await loadContent({nextPromptQueueEnabled:true},Object.fromEntries(page.sessionValues),{realDefaultPanel:true,replyActive:false,nativeInline:true});
  assert.ok(!savedQueues(reloaded)[route].items.some(i=>i.id===copiedId),"deleted item stays deleted on reload");
  assert.equal(reloaded.sendButton.clickCount,0,"legacy transfer must never dispatch");
});

test("Remove does not pretend success if queue storage becomes unavailable",async()=>{
  const page=await loadContent({nextPromptQueueEnabled:true},
    testQueues({[route]:[["keep-on-failure","Unsent prompt"]]}),
    {realDefaultPanel:true,replyActive:false,nativeInline:true});
  const original=page.context.sessionStorage.setItem;
  page.context.sessionStorage.setItem=()=>{throw Error("Storage quota exceeded");};
  clickRemove(page);
  assert.equal(savedQueues(page)[route].items.length,1,"persistent item preserved");
  const panel=page.document.getElementById("tr-inline-composer-queue");
  assert.ok(panel.querySelector(".tr-v19-remove"),"Remove remains available for retry");
  page.context.sessionStorage.setItem=original;
});

test("Tab remains native focus navigation; no independent queue editor (BEH-01/02)", async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true,nextPromptQueueShortcut:"Tab"},{},{realDefaultPanel:true,captureMock:true});
 page.composer.textContent="Original ChatGPT draft";const tab=createKeyEvent("Tab",page.composer);page.document.dispatchEvent(tab);
 assert.equal(tab.defaultPrevented,false);assert.equal(savedQueues(page)[route],undefined);assert.equal(page.composer.textContent,"Original ChatGPT draft");
 assert.equal(page.document.getElementById("cgpt-lb-next-prompt-panel-v152"),null);
 await captureDraft(page,"Bitte fertigstellen");assert.equal(savedQueues(page)[route].items[0].prompt,"Bitte fertigstellen");
 assert.equal(page.sendButton.clickCount,0);assert.equal(page.composer.textContent,"");assert.equal(nativeQueue(page).querySelectorAll("textarea").length,0);
});


test("Edit journal write rejection preserves original draft and queue",async()=>{
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    testQueues({[route]:[["journal-fail","Queued task"]]}),
    {realDefaultPanel:true,replyActive:true,captureMock:true});
  page.composer.textContent="Original private draft";
  const before=JSON.stringify(savedQueues(page)[route]);
  const original=page.context.sessionStorage.setItem;
  page.context.sessionStorage.setItem=(key,value)=>{
    if(key==="cgptLongChatLoader.v19NativeEdit.v1")throw Error("Injected journal quota");
    return original(key,value);
  };
  nativeRows(page)[0].querySelector(".tr-v19-edit").click();
  await Promise.resolve();await Promise.resolve();
  assert.equal(page.composer.textContent,"Original private draft");
  assert.equal(JSON.stringify(savedQueues(page)[route]),before);
  assert.equal(page.sessionValues.has("cgptLongChatLoader.v19NativeEdit.v1"),false);
  assert.equal(page.sendButton.clickCount,0);
  assert.equal(page.document.querySelector(".tr-v19-save"),null);
});

test("Unsent native draft survives periodic scans and queue expand/collapse",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["First","Second"]),{realDefaultPanel:true});
 page.composer.textContent="Unsaved message retained";nativeRows(page);nativeQueue(page).querySelector(".tr-v19-expand").click();runQueueIntervals(page);
 assert.equal(page.composer.textContent,"Unsaved message retained");assert.equal(savedQueues(page)[route].items.length,2);assert.equal(page.sendButton.clickCount,0);
});


test("native Enter never queues or clears the composer even with a legacy Enter queue shortcut", async () => {
  const page=await loadContent({nextPromptQueueEnabled:true,nextPromptQueueShortcut:"Enter"}, {}, {realDefaultPanel:true});
  page.composer.textContent="Send this now";
  const enter=createKeyEvent("Enter",page.composer);
  page.document.dispatchEvent(enter);
  assert.equal(enter.defaultPrevented,false,"native Enter must reach ChatGPT");
  assert.equal(page.composer.textContent,"Send this now","extension must not erase a native send draft");
  assert.equal(savedQueues(page)[route],undefined,"Enter is not a queue command");
});

test("legacy panel Enter shortcut also leaves native Enter untouched", async () => {
  const page=await loadContent({nextPromptQueueEnabled:true,nextPromptQueuePanelShortcut:"Enter"}, {}, {realDefaultPanel:true});
  page.composer.textContent="A native message";
  const enter=createKeyEvent("Enter",page.composer);
  page.document.dispatchEvent(enter);
  assert.equal(enter.defaultPrevented,false);
  assert.equal(page.composer.textContent,"A native message");
  assert.equal(savedQueues(page)[route],undefined);
});

test("Shift+Enter remains available for native multiline input even with legacy shortcut", async () => {
  const page=await loadContent({nextPromptQueueEnabled:true,nextPromptQueueShortcut:"Shift+Enter"});
  page.composer.textContent="The first line";
  const enter=createModifiedKeyEvent("Enter",page.composer,{shiftKey:true});
  page.document.dispatchEvent(enter);
  assert.equal(enter.defaultPrevented,false);
  assert.equal(page.composer.textContent,"The first line");
  assert.equal(savedQueues(page)[route],undefined);
});

test("Tab never clears a draft if sessionStorage cannot persist the queue", async () => {
  const page=await loadContent({nextPromptQueueEnabled:true,nextPromptQueueShortcut:"Tab"}, {},
    {sessionStorageUnavailable:true,realDefaultPanel:true});
  page.composer.textContent="Important unsent prompt";
  const tab=createKeyEvent("Tab",page.composer);
  page.document.dispatchEvent(tab);
  assert.equal(page.composer.textContent,"Important unsent prompt", "keep draft when storage fails");
  assert.equal(tab.defaultPrevented,false,"do not consume queue shortcut on failed persistence");
  assert.equal(page.sendButton.clickCount,0);
});

test("Tab never deletes or submits an empty native draft", async () => {
  const page=await loadContent({nextPromptQueueEnabled:true,nextPromptQueueShortcut:"Tab"});
  page.composer.textContent="";
  page.document.dispatchEvent(createKeyEvent("Tab",page.composer));
  assert.equal(page.sendButton.clickCount,0);
  assert.equal(savedQueues(page)[route],undefined);
});

test("New native queue message defaults to one send (BEH-01)",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,captureMock:true});
 await captureDraft(page,"One-time follow-up");assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1);
 assert.equal(nativeRows(page)[0].querySelector(".tr-v19-count").value,"1");assert.equal(page.sendButton.clickCount,0);
});


test("Native capture and inline repeat adjustment create one bounded repeated prompt",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,captureMock:true});
 await captureDraft(page,"Unabhängiger Folgeauftrag");nativeRepeat(page,0,4);
 const item=savedQueues(page)[route].items[0];assert.equal(item.prompt,"Unabhängiger Folgeauftrag");assert.equal(item.repeatRemaining,4);assert.equal(page.sendButton.clickCount,0);assert.equal(page.composer.textContent,"");
});


test("Native composer and inline row DOM stay stable during periodic scans",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["Queued"]),{realDefaultPanel:true});
 const panel=nativeQueue(page),row=nativeRows(page)[0],editor=page.composer;editor.textContent="Langer noch nicht gespeicherter Entwurf";
 for(let i=0;i<5;i++)runQueueIntervals(page);
 assert.equal(nativeQueue(page),panel);assert.equal(nativeRows(page)[0],row);assert.equal(page.composer,editor);assert.equal(editor.textContent,"Langer noch nicht gespeicherter Entwurf");assert.equal(page.sendButton.clickCount,0);
});


test("Previously stored v1 merges into v2 without deleting legacy or creating duplicate", async () => {
  const v1={queued:true,routeKey:route,prompt:"Alter Auftrag",queuedAt:1_000_000};
  const v2={schemaVersion:2,queues:{[route]:{routeKey:route,items:[
    {id:"newer",routeKey:route,prompt:"Neuer Auftrag",queuedAt:1_100_000,repeatRemaining:2}
  ]}}};
  const key1="cgptLongChatLoader.nextPromptQueue.v1";
  const page=await loadContent({nextPromptQueueEnabled:true},
    {[key1]:JSON.stringify(v1),"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(v2)},
    {realDefaultPanel:true});
  assert.equal(savedQueues(page)[route].items.length,2);
  assert.equal(savedQueues(page)[route].items[1].prompt,"Alter Auftrag");
  assert.equal(page.sessionValues.get(key1),JSON.stringify(v1));
  const migrated=page.sessionValues.get("cgptLongChatLoader.nextPromptQueues.v2");
  const page2=await loadContent({nextPromptQueueEnabled:true},{
    [key1]:JSON.stringify(v1),"cgptLongChatLoader.nextPromptQueues.v2":migrated,
    "cgptLongChatLoader.migratedLegacyQueue.v3":JSON.stringify(v1)},
    {realDefaultPanel:true});
  assert.equal(savedQueues(page2)[route].items.length,2,"reload idempotent");
});

test("v1.9 migration preserves explicitly configured paused queue and pending receipt",async()=>{
  const now=250_000_000;
  const key="cgptLongChatLoader.nextPromptQueues.v2";
  const legacyKey="cgptLongChatLoader.nextPromptQueue.v1";
  const item={id:"pending-old",routeKey:route,prompt:"Pending old receipt",queuedAt:now-10000,
    repeatRemaining:7,repeatTotal:9,planBEnabled:true,planBMinutes:14,
    planBNextAt:now+840000,sendPendingAt:now-5000,planBPendingAt:now-5000,
    sendPendingRoute:route,sendBaselineSignatures:["prior-user"]};
  const seed={schemaVersion:2,queues:{[route]:{routeKey:route,modeConfigured:true,
    planBEnabled:true,planBDefaultMinutes:14,planAWaitSeconds:840,
    planAAntiFreezeEnabled:false,planAAntiFreezeMinutes:1.5,userPaused:true,items:[item]}}};
  const legacy={queued:true,routeKey:route,prompt:"Older saved task",queuedAt:now-20000};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    {[key]:JSON.stringify(seed),[legacyKey]:JSON.stringify(legacy)},
    {realDefaultPanel:true,fakeClock:true,now,replyActive:true});
  const verify=p=>{
    const state=savedQueues(p)[route],actual=state.items.find(x=>x.id===item.id);
    for(const field of ["modeConfigured","planAWaitSeconds","userPaused"])
      assert.equal(state[field],seed.queues[route][field],field);
    for(const field of ["id","routeKey","prompt","repeatRemaining","repeatTotal","sendPendingAt","sendPendingRoute"])
      assert.equal(actual[field],item[field],field);
    assert.deepEqual(Array.from(actual.sendBaselineSignatures),item.sendBaselineSignatures);
    assert.equal(actual.manualReviewRequired,true);
    assert.ok(Object.keys(state).every(k=>!/^planB|^planAAntiFreeze/.test(k)));
    assert.ok(Object.keys(actual).every(k=>!/^planB|^planAAntiFreeze/.test(k)));
    assert.equal(state.items.length,2);
    assert.equal(p.sendButton.clickCount,0);
  };
  verify(page);
  const next=await loadV19NativeContent({nextPromptQueueEnabled:true},
    Object.fromEntries(page.sessionValues),{realDefaultPanel:true,fakeClock:true,now:now+1000,replyActive:true});
  verify(next);
});

test("Pending queue remains visible when automatic sending is disabled", async () => {
  const seed={schemaVersion:2,queues:{[route]:{routeKey:route,items:[
    {id:"saved",prompt:"Nicht verlieren",routeKey:route,queuedAt:10_000_000}
  ]}}};
  const page=await loadContent({nextPromptQueueEnabled:false},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seed)},
    {realDefaultPanel:true,nativeInline:true,fakeClock:true,now:10_000_000});
  assert.equal(savedQueues(page)[route].items[0].prompt,"Nicht verlieren");
  assert.ok(page.document.getElementById("tr-inline-composer-queue"));
  assert.equal(page.sendButton.clickCount,0);
});

test("Paused prior-chat backup never sends while handoff is active", async () => {
  const seed={schemaVersion:2,queues:{[route]:{routeKey:route,pausedForHandoff:true,items:[
    {id:"backup",prompt:"Noch offen",routeKey:route,queuedAt:2_000_000}
  ]}}};
  const page=await loadContent({nextPromptQueueEnabled:true},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seed)},
    {fakeClock:true,now:3_000_000});
  page.composer.textContent="";
  page.busy.remove();
  page.advanceTime(60_000);
  for(const cb of page.intervals)cb();
  assert.equal(page.sendButton.clickCount,0);
  assert.equal(savedQueues(page)[route].items[0].id,"backup");
});

test("A stale queued prompt cannot stop a recently started reply", async () => {
  const now=20_000_000;
  const seed={schemaVersion:2,queues:{[route]:{routeKey:route,items:[
    {id:"stale",prompt:"Bitte fortsetzen",routeKey:route,queuedAt:now-7_200_000}
  ]}}};
  const page=await loadContent({nextPromptQueueEnabled:true},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seed)},
    {fakeClock:true,now});
  const stop=new ElementMock("button");
  stop.setAttribute("data-testid","stop-button");
  stop.setAttribute("aria-label","Stop generating");
  page.main.append(stop);
  for(const cb of page.intervals)cb();
  assert.equal(stop.clickCount,0,"old queuedAt is not an hour-old reply");
  assert.equal(page.sendButton.clickCount,0);
});

test("60-minute legacy active-reply anchor never triggers hard Stop in OSS", async () => {
  const now=40_000_000;
  const seed={schemaVersion:2,queues:{[route]:{routeKey:route,modeConfigured:true,planBEnabled:false,items:[
    {id:"hour",prompt:"Folgeauftrag",routeKey:route,queuedAt:now-3_600_100}
  ]}}};
  const page=await loadContent({nextPromptQueueEnabled:true},{
    "cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seed),
    "cgptLongChatLoader.activeReplySince.v1":JSON.stringify({
      route,signature:"u2",startedAt:now-3_600_100
    })},{fakeClock:true,now});
  page.composer.textContent="";
  const stop=new ElementMock("button");
  stop.setAttribute("data-testid","stop-button");
  stop.setAttribute("aria-label","Stop generating");
  page.main.append(stop);
  for(const cb of page.intervals)cb();
  assert.equal(stop.clickCount,0,"wait for native Stop hydration");
  page.advanceTime(1_500);
  for(const cb of page.intervals)cb();
  assert.equal(stop.clickCount,0,"removed hard-stop mode cannot click Stop");
  assert.equal(page.sendButton.clickCount,0,"no send while Stop remains visible");
  for(let i=0;i<3;i++)for(const cb of page.intervals)cb();
  assert.equal(stop.clickCount,0,"no Stop click storm");
  assert.equal(savedQueues(page)[route].items[0].id,"hour");
});


function queueForManualSend(items, routeKey = route) {
  return {"cgptLongChatLoader.nextPromptQueues.v2": JSON.stringify({
    schemaVersion: 2, queues: { [routeKey]: { routeKey,modeConfigured:true,planBEnabled:false,
      planAWaitSeconds:5, // Legacy send-timing fixtures intentionally use 5s override.
      items: items.map((item, index) => ({
      id: `manual-${index}`, prompt: item, routeKey, queuedAt: 1_000_000,
      source: "repeat-ui", repeatRemaining: 1, repeatTotal: 1
    })) } }
  })};
}

// Use the actual production inline renderer with a native form in the VM.
// No legacy renderer substitution and no change to the dispatch assertions.
function loadV19NativeContent(storageData, sessionValues, options = {}) {
  return loadContent(storageData, sessionValues, { ...options, nativeInline: true, v19Core: true });
}
function nativeQueue(page,expanded=false){
  const q=page.document.getElementById("tr-inline-composer-queue");
  assert.ok(q,"inline queue exists");
  const expand=q.querySelector(".tr-v19-expand");
  if(expanded&&expand&&!expand.disabled&&expand.getAttribute("aria-expanded")!=="true")expand.click();
  return q;
}
function nativeRows(page){return nativeQueue(page,true).querySelectorAll(".tr-v19-row");}
function nativeSummary(page){return nativeQueue(page).querySelector(".tr-inline-summary");}
function nativeRepeat(page,index,n){const field=nativeRows(page)[index].querySelector(".tr-v19-count");field.value=String(n);field.dispatchEvent(createKeyEvent("Enter",field));}
function popupTiming(page,mode,seconds){const r=page.popup("tr-v19-timing-set",{route:page.context.location.href,mode,seconds});assert.ok(r?.ok,JSON.stringify(r));return r;}
async function captureDraft(page,text){page.composer.textContent=text;await page.v19.capture(page.composer,"explicit",text,page.context.location.href);}
function findManualSendButton(page, row = 0) {
  const panel = page.document.getElementById("tr-inline-composer-queue");
  assert.ok(panel, "inline queue exists");
  if (row >= panel.querySelectorAll(".tr-v19-row").length) {
    const expand = panel.querySelector(".tr-v19-expand");
    assert.ok(expand && !expand.disabled, "queue can expand to selected item");
    expand.click();
  }
  const rows = panel.querySelectorAll(".tr-v19-row");
  const button = rows[row]?.querySelector(".tr-v19-send");
  assert.ok(button, "native queue send control exists");
  return button;
}

test("Send now bypasses automatic cooldown and missing assistant turn in a long conversation", async () => {
  const now = 20_000_000;
  const old = makeTurn("a-old", "assistant", "Previous reasoning");
  const historicalThinking = new ElementMock("span");
  historicalThinking.setAttribute("role", "status");
  historicalThinking.textContent = "Thinking";
  old.append(historicalThinking);
  const turns = [makeTurn("u0", "user", "Earlier"), old];
  for (let i = 1; i <= 150; i++) turns.push(makeTurn(`u${i}`, "user", `Question ${i}`));
  const page = await loadV19NativeContent({nextPromptQueueEnabled: true}, {
    ...queueForManualSend(["Send now even without visible assistant"]),
    "cgptLongChatLoader.lastQueuedSendAttemptAt.v1": String(now - 1000)
  }, {replyActive: false, realDefaultPanel: true, fakeClock: true, now, turns});
  page.composer.textContent = "";
  const button = findManualSendButton(page);
  assert.ok(button, "Send now button exists in long conversation");
  button.click();
  assert.equal(page.sendButton.clickCount, 1, "manual click is not blocked by cooldown, old thinking or missing assistant");
  assert.equal(JSON.parse(page.sessionValues.get("cgptLongChatLoader.nextPromptQueues.v2")).queues[route].items[0].manualSendRequestedAt, 0,
    "override is consumed after native Send click");
  button.click();
  assert.equal(page.sendButton.clickCount, 1, "a second click does not duplicate a pending submission");
});

test("Send now waits for real generation to finish and then submits", async () => {
  const now = 30_000_000;
  const page = await loadV19NativeContent({nextPromptQueueEnabled: true}, queueForManualSend(["After generation"]),
    {realDefaultPanel: true, fakeClock: true, now});
  page.composer.textContent = "";
  findManualSendButton(page).click();
  assert.equal(page.sendButton.clickCount, 0, "never interrupts current generation");
  assert.equal(savedQueues(page)[route].items[0].manualSendRequestedAt, now, "intent persists while waiting");
  page.busy.remove();
  for (const scan of page.intervals) scan();
  assert.equal(page.sendButton.clickCount, 1, "queued manual request sends once generation is idle");
});

test("Send now refuses unrelated draft, then prioritizes selected item after explicit retry (BEH-04)", async () => {
  const now = 40_000_000;
  const page = await loadV19NativeContent({nextPromptQueueEnabled: true},
    queueForManualSend(["Original first", "Selected second"]),
    {replyActive: false, realDefaultPanel: true, fakeClock: true, now});
  page.composer.textContent = "My unsent user draft";
  findManualSendButton(page, 1).click();
  assert.equal(savedQueues(page)[route].items[0].prompt, "Original first", "rejected action cannot reorder queue");
  assert.equal(page.sendButton.clickCount, 0, "does not overwrite native draft");
  assert.equal(page.composer.textContent, "My unsent user draft");
  assert.match(page.document.getElementById("tr-inline-composer-queue").querySelector(".tr-inline-notice").textContent,/Send or schedule your draft first|Review draft|Entwurf/);
  page.composer.textContent = "";
  findManualSendButton(page, 1).click();
  assert.equal(savedQueues(page)[route].items[0].prompt, "Selected second");
  for (const scan of page.intervals) scan();
  assert.equal(page.sendButton.clickCount, 1, "explicit retry sends selected item once after draft is cleared");
});


function runQueueIntervals(page) {
  for (const scan of page.intervals) scan();
}

test("automatic queue resumes after historical Thinking and stale busy markers in long chat", async () => {
  const now=60_000_000;
  const historical=makeTurn("a-old", "assistant", "An older answer");
  const oldThinking=new ElementMock("span");
  oldThinking.setAttribute("role", "status");
  oldThinking.setAttribute("data-testid", "thinking-indicator");
  oldThinking.textContent="Thinking";
  historical.append(oldThinking);
  const oldBusy=new ElementMock("span");
  oldBusy.setAttribute("aria-busy", "true");
  historical.append(oldBusy);
  const turns=[makeTurn("u-old", "user", "Before"), historical];
  for (let i=0;i<120;i++) {
    turns.push(makeTurn(`u-${i}`, "user", `Question ${i}`));
    turns.push(makeTurn(`a-${i}`, "assistant", `Completed answer ${i}`));
  }
  const page=await loadContent({nextPromptQueueEnabled:true},queueForManualSend(["Queue next automatically"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,turns});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(7000);
  runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"historical Thinking/busy must not block idle automatic queue");
});

test("automatic queue ignores thinking as completed answer prose",async()=>{
  const now=70_000_000;
  const latest=makeTurn("a-new", "assistant", "A completed answer");
  const prose=new ElementMock("span");
  prose.setAttribute("role","status");
  prose.textContent="I was thinking about the solution earlier";
  latest.append(prose);
  const turns=[makeTurn("u-new", "user", "Explain"), latest];
  const page=await loadContent({nextPromptQueueEnabled:true},queueForManualSend(["Next from queue"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,turns});
  page.composer.textContent="";runQueueIntervals(page);
  page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"historical prose cannot count as live thinking");
});

test("current assistant thinking status remains protected even without a Stop control",async()=>{
  const now=79_000_000;
  const latest=makeTurn("a-current", "assistant", "");
  const indicator=new ElementMock("span");
  indicator.setAttribute("role","status");indicator.textContent="Thinking";
  latest.append(indicator);
  const page=await loadContent({nextPromptQueueEnabled:true},queueForManualSend(["After live thinking"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,
      turns:[makeTurn("u-current", "user", "Work"),latest]});
  page.composer.textContent="";
  page.advanceTime(9000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"current assistant thinking is still active");
  indicator.remove();
  const completed=new ElementMock("div");
  completed.setAttribute("data-message-author-role", "assistant");
  completed.textContent="Finished answer";latest.append(completed);
  runQueueIntervals(page);page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"fires after current assistant completes");
});

test("queue waits for actual current thinking status, then sends once after stable idle",async()=>{
  const now=80_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},queueForManualSend(["After thinking"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  const thinking=new ElementMock("span");
  thinking.setAttribute("role","status");thinking.textContent="Thinking";
  page.main.append(thinking);
  page.advanceTime(10000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"live status keeps queue waiting");
  thinking.remove();runQueueIntervals(page);
  page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"pending item fires after thinking disappears");
});

test("fast assistant completion releases send flight without requiring observed busy",async()=>{
  const now=90_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    queueForManualSend(["First quick", "Second quick"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  page.sendButton.addEventListener("click",()=>{
    const count=page.sendButton.clickCount;
    page.main.append(makeTurn(`new-user-${count}`, "user",page.composer.textContent));
    page.composer.textContent = "";
  });
  findManualSendButton(page).click();
  assert.equal(page.sendButton.clickCount,1);
  runQueueIntervals(page); // confirm newly observed user turn and enter awaiting-complete
  page.main.append(makeTurn("new-assistant-1","assistant","Fast response finished"));
  page.advanceTime(1000);
  runQueueIntervals(page);
  page.advanceTime(1000);
  runQueueIntervals(page);
  // Deliberate next click must be unblocked by previous fast response flight.
  findManualSendButton(page).click();
  assert.equal(page.sendButton.clickCount,2,"fast completed reply frees the send flight promptly");
});

test("automatic queue sends after exactly 10s when previous answer was already idle", async()=>{
  const now=150_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true}, {
    ...queueForManualSend(["Ten second follow-up"]),
    "cgptLongChatLoader.lastQueuedSendAttemptAt.v1":String(now)
  },{realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(9999);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"cooldown prevents a 9.999s send");
  page.advanceTime(1);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"already-idle message fires at 10s, not 16s");
});

test("automatic queue eventually sends when long chat virtualizes final assistant turn",async()=>{
  const now=151_000_000;
  const turns=[makeTurn("u-first","user","Earlier question")];
  for(let i=0;i<140;i++) turns.push(makeTurn(`u-${i}`, "user", `Virtualized ${i}`));
  const page=await loadContent({nextPromptQueueEnabled:true}, {
    ...queueForManualSend(["No assistant visible follow-up"]),
    "cgptLongChatLoader.lastQueuedSendAttemptAt.v1":String(now)
  },{realDefaultPanel:true,replyActive:false,fakeClock:true,now,turns});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(9999);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"no early send");
  page.advanceTime(1);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"missing virtualized assistant cannot freeze a stable idle queue");
});

test("genuine live thinking still blocks queued send beyond 10s",async()=>{
  const now=152_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true}, {
    ...queueForManualSend(["Not during generation"]),
    "cgptLongChatLoader.lastQueuedSendAttemptAt.v1":String(now)
  },{realDefaultPanel:true,replyActive:true,fakeClock:true,now});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(18000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"cooldown expiration does not override live reply");
  page.busy.remove();runQueueIntervals(page);
  page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"sends after reply ends, without losing queued item");
});

test("confirmed one-shot send permanently consumes every handoff copy, not unrelated queued prompts",async()=>{
  const now=154_000_000;
  const other="https://chatgpt.com/c/handoff";
  const same={id:"delivered-item",prompt:"Delivered exactly once",routeKey:route,
    queuedAt:now-20_000,repeatRemaining:1,repeatTotal:1};
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{
    [route]:{routeKey:route,modeConfigured:true,planBEnabled:false,items:[same]},
    [other]:{routeKey:other,modeConfigured:true,planBEnabled:false,items:[{...same,routeKey:other},
      {id:"different-id",prompt:same.prompt,routeKey:other,queuedAt:now,repeatRemaining:1}]}
  }})};
  const page=await loadContent({nextPromptQueueEnabled:true},seed,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  page.sendButton.addEventListener("click",()=>{
    page.main.append(makeTurn("sent-u-confirmed","user",page.composer.textContent));
    page.composer.textContent="";
  });
  runQueueIntervals(page);page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"one actual submission");
  runQueueIntervals(page);
  const all=savedQueues(page);
  assert.ok(!all[route]||!all[route].items.some(i=>i.id===same.id),"sent item removed from original route");
  assert.deepEqual(all[other].items.map(i=>i.id),["different-id"],"delivered handoff copy removed, independent same text retained");
  const stored=JSON.parse(page.sessionValues.get("cgptLongChatLoader.nextPromptQueues.v2"));
  assert.ok(stored.removedItems.some(k=>k.includes("delivered-item")),"delivery tombstone stored to block resurrection");
  page.advanceTime(25000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"delivered message never re-fires");
});

test("explicit repeat count retains pending repetitions after first confirmed send",async()=>{
  const now=155_000_000;
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{
    [route]:{routeKey:route,modeConfigured:true,planBEnabled:false,items:[{id:"repeat-explicit",prompt:"Run twice",
      routeKey:route,queuedAt:now-20_000,repeatRemaining:2,repeatTotal:2}]}
  }})};
  const page=await loadContent({nextPromptQueueEnabled:true},seed,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  page.sendButton.addEventListener("click",()=>{
    page.main.append(makeTurn(`sent-r-${page.sendButton.clickCount}`,"user",page.composer.textContent));
    page.composer.textContent="";
  });
  runQueueIntervals(page);page.advanceTime(7000);runQueueIntervals(page);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1);
  assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1,"only explicit second repetition remains");
  page.advanceTime(10000);runQueueIntervals(page);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,2,"explicit second repetition fires once");
  assert.ok(!savedQueues(page)[route]||savedQueues(page)[route].items.length===0,
    "explicit repeat entry is consumed after the final confirmed send");
});

test("stale extension-owned composer text is cleared after confirmed send so next queue item fires",async()=>{
  const now=156_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["First queued", "Second queued"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  let staleWasPresentOnNativeClick=false;
  page.sendButton.addEventListener("click",()=>{
    const count=page.sendButton.clickCount;
    staleWasPresentOnNativeClick=page.composer.textContent==="First queued";
    page.main.append(makeTurn(`sent-u-${count}`,"user",page.composer.textContent));
    // Reproduce React keeping the extension-written draft after accepting Send.
    // The native handler does not clear the composer in this fixture.
  });
  runQueueIntervals(page);page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"first Send was accepted");
  assert.ok(staleWasPresentOnNativeClick,"the native click had stale extension-owned input");
  runQueueIntervals(page);
  assert.equal(page.composer.textContent,"","confirmed owned stale text is removed");
  page.advanceTime(10000);runQueueIntervals(page);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,2,"second item cannot be blocked by stale owned draft");
});

test("a real user draft entered after first queue send is never cleared or overwritten",async()=>{
  const now=157_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["First queued", "Second queued"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  page.sendButton.addEventListener("click",()=>{
    const count=page.sendButton.clickCount;
    page.main.append(makeTurn(`sent-u-${count}`,"user",page.composer.textContent));
  });
  runQueueIntervals(page);page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1);
  page.composer.textContent="My genuinely unsent draft";
  page.document.dispatchEvent({type:"input",target:page.composer,isTrusted:true});
  runQueueIntervals(page);
  assert.equal(page.composer.textContent,"My genuinely unsent draft","real user draft protected at confirmation");
  page.advanceTime(12000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"next queued item correctly waits for real draft");
  assert.equal(page.composer.textContent,"My genuinely unsent draft","no draft lost");
});

test("a hung Chrome cross-tab storage callback cannot silently prevent queued sends at 10 seconds",async()=>{
  const now=161_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Send despite missing Chrome storage callback"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,
      enableWebCrypto:true,hangStorageGetOnCall:2});
  page.composer.textContent="";
  for(let i=0;i<30;i++)await Promise.resolve();
  assert.ok(page.intervals.length>0,"queue polling must initialize even if cross-tab storage callback never arrives");
  runQueueIntervals(page);
  page.advanceTime(10_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"queued message gets submitted after 10s, not stuck forever");
});

test("a lost Chrome storage callback after tab focus cannot freeze an already queued message",async()=>{
  const now=164_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Resume queued message after tab focus"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,
      enableWebCrypto:true,hangStorageGetOnCall:3});
  page.composer.textContent="";
  for(let i=0;i<30;i++)await Promise.resolve();
  assert.ok(page.intervals.length>0,"queue polling was active before switching back to tab");
  page.context.window.dispatchEvent({type:"focus"});
  for(let i=0;i<30;i++)await Promise.resolve();
  runQueueIntervals(page);page.advanceTime(10_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"post-focus storage sync cannot keep queue frozen");
});

test("a sidebar chat title mentioning rate limit does not block otherwise eligible queued sending",async()=>{
  const now=162_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Regular follow up"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  const sidebar=new ElementMock("aside");
  sidebar.textContent="How to fix rate limit errors in an API";
  page.body.append(sidebar);
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(10_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"chat title in sidebar is not a current server rate limit");
});

test("an actual visible rate-limit alert still holds the queue safely",async()=>{
  const now=163_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Wait for legitimate service limit"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  const alert=new ElementMock("div");
  alert.setAttribute("role","alert");
  alert.textContent="Too many requests. Try again later.";
  page.body.append(alert);
  page.composer.textContent="";
  runQueueIntervals(page);page.advanceTime(15000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"do not send while ChatGPT shows a real rate-limit alert");
  alert.remove();runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"queue resumes as soon as real alert disappears");
});

test("confirmed first send releases flight and fires second at 10s even without assistant DOM",async()=>{
  const now=153_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["First confirmed", "Second after 10s"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  page.sendButton.addEventListener("click",()=>{
    const count=page.sendButton.clickCount;
    page.main.append(makeTurn(`sent-u-${count}`,"user",page.composer.textContent));
    page.composer.textContent="";
  });
  runQueueIntervals(page);page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"first queue prompt submitted");
  runQueueIntervals(page); // observe user turn (not a new assistant turn)
  page.advanceTime(9999);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"second send remains blocked before 10 seconds");
  page.advanceTime(1);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,2,"confirmed send does not stall next message without assistant DOM");
});

test("reentrant queue scan during native Send click never duplicates submission",async()=>{
  const now=110_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    queueForManualSend(["One atomic send"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  page.sendButton.addEventListener("click",()=>{
    if(page.sendButton.clickCount===1) for(const scan of page.intervals) scan();
  });
  findManualSendButton(page).click();
  assert.equal(page.sendButton.clickCount,1,
    "nested worker in native click cannot click a second time");
});

test("Native capture preserves draft on unavailable storage instead of claiming success",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,replyActive:false,sessionStorageUnavailable:true,captureMock:true});
 await captureDraft(page,"This text must survive quota failure");assert.equal(page.composer.textContent,"This text must survive quota failure");assert.equal(page.sendButton.clickCount,0);assert.equal(page.document.getElementById("tr-inline-composer-queue"),null);
});


test("lost initial settings callback cannot prevent the queue worker from ever starting",async()=>{
  const now=165_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Boot after lost settings callback"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,
     enableWebCrypto:true,hangStorageGetOnCall:1,deferSettingsTimeout:true});
  page.composer.textContent="";
  assert.equal(page.intervals.length,0,"settings has not arrived before timeout");
  page.runSettingsTimeouts();
  for(let i=0;i<30;i++) await Promise.resolve();
  assert.ok(page.intervals.length>0,"boot must continue with safe default settings");
  runQueueIntervals(page);
  page.advanceTime(10_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,
    "after verified idle, Plan A must send without an extra five-second staged-text delay");
  page.advanceTime(5_100);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,
    "lost settings response cannot cause a duplicate auto-send");
});

test("lost 80ms input-preparation timer cannot strand a queued message forever",async()=>{
  const now=166_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Send after input timer is dropped"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,deferQueueRetry:true});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(7000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"first pass only fills composer");
  // Simulate Chrome throttling/dropping the scheduled 80ms retry completely.
  page.advanceTime(1600);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"periodic queue scan recovers the missing retry");
});

test("pageshow after tab freeze re-arms worker and processes saved queue",async()=>{
  const now=120_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Resume me"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  const oldTimers=page.intervals.length;
  page.context.window.dispatchEvent({type:"pageshow",persisted:true});
  assert.ok(page.intervals.length>oldTimers,
    "restored tab re-arms the queue polling interval");
  page.advanceTime(7000);
  for(const scan of page.intervals.slice(oldTimers)) scan();
  assert.equal(page.sendButton.clickCount,1,
    "restored queue is handled without requiring page reload");
});

function switchFixtureRoute(page, path) {
  page.context.location.pathname = path;
  page.context.location.href = "https://chatgpt.com" + path;
  page.context.window.dispatchEvent({ type: "popstate" });
}

test("chat switch blocks stale DOM send until destination transcript hydrates",async()=>{
  const now=130_000_000;
  const target="https://chatgpt.com/c/destination";
  const queues={schemaVersion:2,queues:{
    ...JSON.parse(queueForManualSend(["Keep in original"])["cgptLongChatLoader.nextPromptQueues.v2"]).queues,
    ...JSON.parse(queueForManualSend(["Send in destination"],target)["cgptLongChatLoader.nextPromptQueues.v2"]).queues
  }};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(queues)},
    {replyActive:false,realDefaultPanel:true,fakeClock:true,now});
  page.composer.textContent="";
  switchFixtureRoute(page,"/c/destination");
  page.advanceTime(9000);
  for(const tick of page.intervals)tick();
  assert.equal(page.sendButton.clickCount,0,"cannot send into previous chat still visible under new URL");
  assert.equal(savedQueues(page)[route].items[0].prompt,"Keep in original");
  assert.equal(savedQueues(page)[target].items[0].prompt,"Send in destination");
  for(const turn of [...page.main.children])turn.remove();
  page.main.append(makeTurn("dest-u", "user", "Destination only"),
    makeTurn("dest-a","assistant","Destination response"));
  page.advanceTime(7000);
  for(const tick of page.intervals)tick();
  findManualSendButton(page).click();
  assert.equal(page.sendButton.clickCount,1,"destination sends once after hydration");
  assert.equal(savedQueues(page)[route].items[0].prompt,"Keep in original", "source queue remains anchored");
});

test("Enter is never consumed during chat transition, and Tab cannot queue stale draft",async()=>{
  const page=await loadContent({nextPromptQueueEnabled:true}, {},
    {replyActive:false,realDefaultPanel:true,fakeClock:true,now:140_000_000});
  page.composer.textContent="User draft while switching";
  switchFixtureRoute(page,"/c/another-chat");
  const enter=createKeyEvent("Enter",page.composer);
  page.document.dispatchEvent(enter);
  assert.equal(enter.defaultPrevented,false,"native Enter always reaches ChatGPT");
  const tab=createKeyEvent("Tab",page.composer);
  page.document.dispatchEvent(tab);
  assert.equal(tab.defaultPrevented,false,"Tab is not swallowed during uncertain navigation");
  assert.equal(page.composer.textContent,"User draft while switching");
  assert.equal(savedQueues(page)["https://chatgpt.com/c/another-chat"],undefined);
});

test("No Korean in current UI; German and English language choices are available", () => {
  const popup=fs.readFileSync(path.join(rootDir,"popup.html"),"utf8");
  const js=fs.readFileSync(path.join(rootDir,"popup.js"),"utf8");
  assert.match(popup,/<option value="de">Deutsch<\/option>/);
  assert.match(popup,/<option value="en"(?: selected)?>English<\/option>/);
  assert.doesNotMatch(popup,/\p{Script=Hangul}/u);
  assert.doesNotMatch(js,/\p{Script=Hangul}/u);
  assert.doesNotMatch(contentScript,/\p{Script=Hangul}/u);
  assert.match(contentScript,/Verbindung unterbrochen/);
  assert.match(contentScript,/maximale länge des chats erreicht/);
});

test("Inline repeat counts stay independent; after-reply setting preserves all counts",async()=>{
 const now=170_000_000;const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["Auftrag A","Auftrag B","Auftrag C"]),{realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 const counts=[3,5,2];for(let i=0;i<3;i++)nativeRepeat(page,i,counts[i]);
 assert.deepEqual(savedQueues(page)[route].items.map(x=>x.repeatRemaining),counts);popupTiming(page,"reply",15);
 const items=savedQueues(page)[route].items;assert.deepEqual(items.map(x=>x.repeatRemaining),counts);
 assert.ok(items.every(x=>!Object.keys(x).some(k=>k.startsWith("planB"))));assert.equal(savedQueues(page)[route].planAWaitSeconds,15);assert.equal(nativeQueue(page).querySelectorAll("input").length,3);
});


test("Plan B never fires before the user-selected minutes even when idle", async()=>{
  const now=172_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Timed A"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  popupTiming(page,"interval",120);
  runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"not sent on Plan B toggle");
  page.advanceTime(119999);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"must not fire before exact two-minute threshold");
  page.advanceTime(1);runQueueIntervals(page);
  page.runQueueRetryTimeouts();runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"fires at selected two-minute threshold");
});

test("Plan B two independent boxes consume only the ACKed box's count", async()=>{
  const now=174_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    queueForManualSend(["Plan B first","Plan B second"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  // Native send creates a new user turn and a unique turn ID.
  page.sendButton.addEventListener("click",()=>{
    page.main.append(makeTurn("planb-sent-"+page.sendButton.clickCount,
      "user",page.composer.textContent));
    page.composer.textContent="";
  });
  nativeRepeat(page,0,3);nativeRepeat(page,1,2);popupTiming(page,"interval",60);
  page.advanceTime(60000);runQueueIntervals(page);
  page.runQueueRetryTimeouts();runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"first timed item sends once");
  runQueueIntervals(page);
  const items=savedQueues(page)[route].items;
  const firstSent=items.find(x=>x.id==="manual-0");
  const secondWaiting=items.find(x=>x.id==="manual-1");
  assert.equal(firstSent.repeatRemaining,2,
    "confirmed first message decrements its own count 3->2");
  assert.equal(secondWaiting.repeatRemaining,2,
    "independent second message count remains 2");
  assert.equal(firstSent.planBPendingAt,0,
    "successful native turn ACK clears only first item pending state");
  assert.ok(firstSent.planBNextAt>now+60000,
    "next timed repeat of sent item rescheduled independently");
  assert.equal(secondWaiting.planBLastSentAt,0,
    "reordering due items is not proof of an unrelated send");
});

test("Plan A / Plan B is an explicit exclusive selector and switching preserves per-box settings", async()=>{
  const now=195_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    queueForManualSend(["First mode-safe prompt", "Second mode-safe prompt"]),
    {realDefaultPanel:true,replyActive:true,fakeClock:true,now});
  assert.equal(page.popup("tr-v19-timing-get").mode,"reply");
  popupTiming(page,"interval",1800);
  assert.equal(page.popup("tr-v19-timing-get").mode,"interval");
  page.v19.planBItem("manual-0",9);nativeRepeat(page,1,7);
  let saved=savedQueues(page)[route];
  assert.deepEqual(saved.items.map(x=>x.planBMinutes),[9,30],"first box has custom minutes");
  assert.deepEqual(saved.items.map(x=>x.repeatRemaining),[1,7],"second box has custom count");
  const baselineDeadline=saved.items[0].planBNextAt;

  popupTiming(page,"reply",15);
  saved=savedQueues(page)[route];
  assert.equal(saved.planBEnabled,false);
  assert.equal(page.popup("tr-v19-timing-get").mode,"reply");
  assert.deepEqual(saved.items.map(x=>x.planBMinutes),[9,30],
    "Plan B individual intervals preserved in Plan A");
  assert.deepEqual(saved.items.map(x=>x.repeatRemaining),[1,7],
    "individual repeat counts preserved in Plan A");
  assert.equal(saved.items[0].planBNextAt,baselineDeadline,
    "switch to A does not destroy saved B deadline");

  // A fresh activation begins a new timer, but does NOT reset the chosen
  // interval or independent repeat counts.
  page.advanceTime(8000);
  popupTiming(page,"interval",1800);
  saved=savedQueues(page)[route];
  assert.equal(saved.planBEnabled,true);
  assert.deepEqual(saved.items.map(x=>x.planBMinutes),[9,30],
    "custom per-box B intervals restored");
  assert.deepEqual(saved.items.map(x=>x.repeatRemaining),[1,7],
    "counts preserved through A -> B -> A -> B");
  assert.equal(saved.items[0].planBNextAt,now+8000+9*60_000,
    "B timer starts anew from explicit mode reactivation");
  assert.equal(page.sendButton.clickCount,0,"mode switching never immediately sends anything");
});

test("switch from B to A cannot retry an unconfirmed B send; review stays visible",async()=>{
  const now=196_000_000;
  const item={id:"b-pending",prompt:"Must not be duplicated",routeKey:route,
    queuedAt:now-120000,repeatRemaining:5,repeatTotal:5,
    planBEnabled:true,planBMinutes:1,planBNextAt:now-1000,
    planBPendingAt:now-30000};
  const data={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({
    schemaVersion:2,queues:{[route]:{
      routeKey:route,modeConfigured:true,planBEnabled:true,planBDefaultMinutes:1,
      planBActivatedAt:now-120000,items:[item]
    }}
  })};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},data,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  assert.equal(page.popup("tr-v19-timing-get").mode,"interval");
  assert.ok(nativeRows(page)[0]?.querySelector(".tr-v19-remove"),"uncertain item retains discard control");
  assert.equal(nativeRows(page)[0]?.querySelector(".tr-v19-send").disabled,true,"uncertain item cannot be resent");
  assert.equal(page.popup("tr-v19-timing-set",{route,mode:"reply",seconds:15}).ok,false);
  assert.ok(nativeRows(page)[0]?.querySelector(".tr-v19-remove"),"uncertain item retains discard control");
  assert.equal(nativeRows(page)[0]?.querySelector(".tr-v19-send").disabled,true,"uncertain item cannot be resent");
  page.composer.textContent="";
  page.advanceTime(15000);
  runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,
    "Plan A does not auto-resend unconfirmed Plan B submission");
  assert.equal(savedQueues(page)[route].items[0].repeatRemaining,5,
    "switch does not consume or lose remaining send count");
  assert.equal(savedQueues(page)[route].items[0].planBPendingAt,now-30000,
    "pending checkpoint is kept until manually reviewed");
});

test("B to A persists with empty queue instead of reverting on re-read", async()=>{
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:{
      routeKey:route,planBEnabled:true,planBDefaultMinutes:30,modeConfigured:true,items:[]
    }}})}, {realDefaultPanel:true,replyActive:false});
  assert.equal(page.popup("tr-v19-timing-get").mode,"interval");
  popupTiming(page,"reply",15);
  assert.equal(page.popup("tr-v19-timing-get").mode,"reply");
  const stored=savedQueues(page)[route];
  assert.equal(stored.planBEnabled,false,"Plan A persists even without queue items");
  assert.equal(stored.modeConfigured,true);
  assert.deepEqual(stored.items,[]);
});

test("Plan B countdown follows FIFO head and preserves edits",async()=>{
  const now=210_000_000;
  const items=[
    {id:"later",prompt:"Later message",routeKey:route,queuedAt:now-1000,repeatRemaining:2,repeatTotal:2,planBEnabled:true,planBMinutes:2,planBNextAt:now+90000},
    {id:"earlier",prompt:"Earlier message",routeKey:route,queuedAt:now-1000,repeatRemaining:3,repeatTotal:3,planBEnabled:true,planBMinutes:1,planBNextAt:now+30000}
  ];
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:{routeKey:route,modeConfigured:true,planBEnabled:true,planBDefaultMinutes:30,planBActivatedAt:now,items}}})};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,{realDefaultPanel:true,replyActive:true,fakeClock:true,now});
  page.composer.textContent="";runQueueIntervals(page);
  assert.match(nativeSummary(page).getAttribute("aria-label"),/01:30/);
  assert.match(page.v19.label(1),/wart|wait|danach|then/i);
  page.advanceTime(1000);runQueueIntervals(page);
  assert.match(nativeSummary(page).getAttribute("aria-label"),/01:29/);
  page.composer.textContent="Typing must survive live countdown";runQueueIntervals(page);
  assert.equal(page.composer.textContent,"Typing must survive live countdown");
  assert.equal(page.sendButton.clickCount,0);
  page.composer.textContent="";popupTiming(page,"reply",15);runQueueIntervals(page);
  assert.doesNotMatch(nativeSummary(page).getAttribute("aria-label"),/01:29/);

});

test("Plan B countdown labels paused and unconfirmed sends without false deadlines",async()=>{
  const now=220_000_000;
  const items=[
    {id:"pending",prompt:"Unconfirmed",routeKey:route,queuedAt:now-1000,repeatRemaining:2,repeatTotal:2,planBEnabled:true,planBMinutes:1,planBNextAt:now-1000,planBPendingAt:now-2000},
    {id:"disabled",prompt:"Paused",routeKey:route,queuedAt:now-1000,repeatRemaining:2,repeatTotal:2,planBEnabled:false,planBMinutes:1,planBNextAt:now+1000}
  ];
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:{routeKey:route,modeConfigured:true,planBEnabled:true,planBDefaultMinutes:30,planBActivatedAt:now,items}}})};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,{realDefaultPanel:true,replyActive:true,fakeClock:true,now});
  assert.match(page.v19.label(0),/unbestätigt|unconfirmed|prüfen|check|review/i);
  assert.match(page.v19.label(1),/deaktiviert|disabled|für diese Nachricht aus|pausiert|paused/i);
  assert.match(nativeSummary(page).textContent,/unbestätigt|unconfirmed|prüfen|check|review/i);
  assert.equal(page.sendButton.clickCount,0);
});

test("Fresh popup defaults to after reply and explicit mode choice persists",async()=>{
  const now=240_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true}, {}, {realDefaultPanel:true,fakeClock:true,now,replyActive:true});
  assert.equal(page.popup("tr-v19-timing-get").mode,"reply");
  popupTiming(page,"reply",15);
  assert.equal(savedQueues(page)[route].planBEnabled,undefined);
  assert.equal(savedQueues(page)[route].planAWaitSeconds,15);
  assert.equal(savedQueues(page)[route].modeConfigured,true);
  assert.equal(page.popup("tr-v19-timing-get").mode,"reply");
  assert.equal(page.sendButton.clickCount,0);

});

test("legacy queue without explicit choice migrates once to safe Plan A",async()=>{
  const now=250_000_000;
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{
    [route]:{routeKey:route,planBEnabled:false,items:[{id:"legacy",prompt:"Existing unsent message",
      routeKey:route,queuedAt:now-1000,repeatRemaining:1,repeatTotal:1}]}
  }})};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,{realDefaultPanel:true,fakeClock:true,now,replyActive:true});
  const saved=savedQueues(page)[route];
  assert.equal(saved.planBEnabled,undefined,"legacy timed mode is removed");
  assert.equal(saved.modeConfigured,true,"migration is persisted exactly once");
  assert.equal(saved.items[0].repeatRemaining,1);
  assert.equal(saved.items[0].planBNextAt,undefined,"no timed dispatch of unconfigured queue");
  page.composer.textContent="";runQueueIntervals(page);
  const panel=page.document.getElementById("tr-inline-composer-queue");
  assert.match(panel.querySelector(".tr-inline-summary").getAttribute("aria-label"),/Waiting for reply|Antwort abwarten|detecting reply end|reply running|Antwort läuft/);
  page.advanceTime(2000);runQueueIntervals(page);
  assert.match(panel.querySelector(".tr-inline-summary").getAttribute("aria-label"),/Waiting for reply|Antwort abwarten|detecting reply end|reply running|Antwort läuft/);
  assert.equal(savedQueues(page)[route].items[0].planBNextAt,undefined,"no implicit interval across scans");
  assert.equal(page.sendButton.clickCount,0);
});

test("collapsed queue control still shows live countdown (and retains explicit Plan A)",async()=>{
  const now=260_000_000;
  const state={routeKey:route,planBEnabled:true,modeConfigured:true,planBDefaultMinutes:1,planBActivatedAt:now,
    items:[{id:"one",prompt:"Soon",routeKey:route,queuedAt:now-1000,planBEnabled:true,planBMinutes:1,
      planBNextAt:now+45000,repeatRemaining:2,repeatTotal:2}]};
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:state}}),
    "cgptLongChatLoader.nextPromptPanelCollapsed.v3":"true"};
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,{realDefaultPanel:true,fakeClock:true,now,replyActive:true});
  page.composer.textContent="";runQueueIntervals(page);
  assert.equal(nativeQueue(page).querySelectorAll(".tr-v19-row").length,0,"collapsed rows are hidden");
  const button=nativeSummary(page);
  assert.match(button.getAttribute("aria-label"),/00:45/,"countdown remains visible in collapsed header");
  assert.equal(button.textContent,"","routine countdown text removed");
  assert.equal(button.dataset.state,"countdown","ring status active");
  const ring=button.querySelector(".tr-status-progress");
  const before=Number(ring.getAttribute("stroke-dasharray").split(" ")[0]);
  assert.equal(before,75,"45 seconds of 60-second interval remaining");
  page.advanceTime(1000);runQueueIntervals(page);
  assert.match(button.getAttribute("aria-label"),/00:44/,"collapsed header updates without opening panel");
  assert.ok(Number(ring.getAttribute("stroke-dasharray").split(" ")[0])<before,"ring decreases from the same deadline");
  assert.equal(page.sendButton.clickCount,0);
});

test("Plan B popup and inline status show effective interval and live countdown",async()=>{
 const now=280_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
   {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:{
     routeKey:route,planBEnabled:true,modeConfigured:true,planBActivatedAt:now,
     planBDefaultMinutes:10,items:[{id:"ten",prompt:"Send after ten minutes",routeKey:route,
       queuedAt:now-1000,planBEnabled:true,planBMinutes:10,planBNextAt:now+600000,
       repeatRemaining:1,repeatTotal:1}]}}})},
   {realDefaultPanel:true,fakeClock:true,now,replyActive:true});
 page.composer.textContent="";runQueueIntervals(page);
 assert.equal(page.popup("tr-v19-timing-get").seconds,600);
 assert.match(nativeSummary(page).getAttribute("aria-label"),/10:00/);
 page.advanceTime(1000);runQueueIntervals(page);
 assert.match(nativeSummary(page).getAttribute("aria-label"),/09:59/);
 assert.equal(page.sendButton.clickCount,0);
});

test("a due Plan B item shows why a user-authored draft prevents native send",async()=>{
 const now=290_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
   {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:{
     routeKey:route,planBEnabled:true,modeConfigured:true,planBDefaultMinutes:1,planBActivatedAt:now-60000,
     items:[{id:"draft",prompt:"Queued message",routeKey:route,queuedAt:now-60000,
       planBEnabled:true,planBMinutes:1,planBNextAt:now-1000,repeatRemaining:1,repeatTotal:1}]}}})},
   {realDefaultPanel:true,fakeClock:true,now,replyActive:false});
 page.composer.textContent="My unsent work";
 runQueueIntervals(page);
 const panel=page.document.getElementById("tr-inline-composer-queue");
 assert.match(panel.querySelector(".tr-inline-summary").textContent,/Entwurf|draft/i);
 assert.equal(page.sendButton.clickCount,0,"must protect the user's draft");
 assert.equal(page.composer.textContent,"My unsent work");
});

test("Plan B explicit test mode maps one minute to one second and sends a real UI-queued message",async()=>{
 const now=310_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,fakeClock:true,now,replyActive:false});
 assert.equal(page.v19.state().planBTestMode,false);
 page.v19.planBMode(true);page.v19.planBTest(true);page.v19.planBDefault(2);
 page.v19.enqueue("Safe fixture test message",1);
 assert.equal(savedQueues(page)[route].items[0].planBNextAt,now+2000);
 page.composer.textContent="";
 page.sendButton.addEventListener("click",()=>{
   page.main.append(makeTurn("test-mode-ack-"+page.sendButton.clickCount,"user",page.composer.textContent));
   page.composer.textContent="";
 });
 page.advanceTime(1000);runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,0,"not due at one second when 2 units configured");
 page.advanceTime(1000);runQueueIntervals(page);page.runQueueRetryTimeouts();
 runQueueIntervals(page);runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"native Send occurs at due time with user turn ACK");
 const saved=savedQueues(page)[route];
 assert.equal((saved?.items||[]).length,0,"one-shot removed only after confirmed user turn");
 assert.equal(page.sendButton.clickCount,1,"no duplicate Send");
});

test("turning off fast test mode restores full minute deadlines without immediate send",async()=>{
 const now=320_000_000;
 const state={routeKey:route,modeConfigured:true,planBEnabled:true,planBDefaultMinutes:5,planBActivatedAt:now,
   items:[{id:"restore",prompt:"Keep for normal timer",routeKey:route,queuedAt:now-1000,planBMinutes:5,
   repeatRemaining:2,repeatTotal:2,planBNextAt:now+300000}]};
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:state}})},
   {realDefaultPanel:true,fakeClock:true,now,replyActive:false});
 page.v19.planBTest(true);
 assert.equal(savedQueues(page)[route].items[0].planBNextAt,now+5000);
 page.v19.planBTest(false);
 assert.equal(savedQueues(page)[route].items[0].planBNextAt,now+300000);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,2);
 assert.equal(page.sendButton.clickCount,0);
});

test("Plan B retries a non-responsive Stop in bounded cycles without ever sending during active generation",async()=>{
 const now=350_000_000;
 const state={routeKey:route,modeConfigured:true,planBEnabled:true,planBDefaultMinutes:1,
   items:[{id:"stop-retry",prompt:"Send after Stop",routeKey:route,queuedAt:now-10000,
     planBEnabled:true,planBMinutes:1,planBNextAt:now-1000,repeatRemaining:1,repeatTotal:1}]};
 const page=await loadContent({nextPromptQueueEnabled:true},{"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:state}})},
   {realDefaultPanel:true,fakeClock:true,now,replyActive:true});
 const stop=new ElementMock("button");stop.setAttribute("data-testid","stop-button");stop.setAttribute("aria-label","Stop generating");
 page.main.append(stop);
 page.composer.textContent="";
 page.sendButton.disabled=true; // native Send is unavailable, so only Stop retry is allowed
 const scan=()=>runQueueIntervals(page);
 scan();page.advanceTime(1600);scan();
 assert.equal(stop.clickCount,1);
 page.advanceTime(16000);scan();assert.equal(stop.clickCount,2);
 page.advanceTime(16000);scan();
 assert.equal(stop.clickCount,2,"bounded click batch");
 assert.equal(page.sendButton.clickCount,0,"no send during active generation");
 page.advanceTime(59000);scan();
 assert.equal(stop.clickCount,2,"still no click storm before retry cycle");
 page.advanceTime(2000);scan();page.advanceTime(1600);scan();
 assert.equal(stop.clickCount,3,"a new bounded retry cycle eventually attempts Stop again");
 assert.equal(page.sendButton.clickCount,0);
});

test("Send now manually attempts Stop and submits via independent Send without waiting for end marker",async()=>{
 const now=360_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["Manual proof"]),
   {realDefaultPanel:true,fakeClock:true,now,replyActive:true});
 page.composer.textContent="";
 const stop=new ElementMock("button");stop.setAttribute("data-testid","stop-button");stop.setAttribute("aria-label","Stop generating");
 page.main.append(stop);
 findManualSendButton(page).click();
 page.advanceTime(1700);runQueueIntervals(page);
 assert.equal(stop.clickCount,1,"real native stop is attempted");
 runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"native send follows without waiting for Stop to disappear");
 assert.equal(savedQueues(page)[route].items[0].manualSendRequestedAt,0,"manual request consumed on native click");
 runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"no duplicate immediate send");
});

test("Send now after previous confirmed queue submission bypasses its awaiting-complete assistant flight",async()=>{
 const now=380_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["One", "Two"]),
   {replyActive:false,realDefaultPanel:true,fakeClock:true,now});
 page.composer.textContent="";
 page.sendButton.addEventListener("click",()=>{
   const message=page.composer.textContent;
   page.main.append(makeTurn("manual-ack-"+page.sendButton.clickCount,"user",message));
   page.composer.textContent="";
 });
 findManualSendButton(page,0).click();
 assert.equal(page.sendButton.clickCount,1);
 runQueueIntervals(page); // acknowledgement: the first flight remains awaiting-complete
 assert.equal(savedQueues(page)[route].items[0].prompt,"Two");
 findManualSendButton(page,0).click();
 assert.equal(page.sendButton.clickCount,2,"second manual button bypasses acknowledged prior assistant flight");
});

test("confirmed native composer clear removes one-shot queue entry when latest user turn is virtualized",async()=>{
 const now=400_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["Virtualized acceptance"]),
   {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 page.composer.textContent="";
 page.sendButton.addEventListener("click",()=>{page.composer.textContent="";});
 findManualSendButton(page).click();
 assert.equal(page.sendButton.clickCount,1);
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items.length,1,"single scan cannot consume queued item");
 page.advanceTime(800);runQueueIntervals(page);
 assert.equal((savedQueues(page)[route]?.items||[]).length,0,"two confirmed empty scans consume the queue item");
 runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"no duplicate sends");
});

test("native click without editor clearing does not falsely delete queued message",async()=>{
 const now=410_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(["Unconfirmed click"]),
   {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 page.composer.textContent="";
 findManualSendButton(page).click();
 page.advanceTime(900);runQueueIntervals(page);runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].prompt,"Unconfirmed click");
 assert.equal(page.sendButton.clickCount,1);
});

test("repeat x3 counts down after each confirmed manual send and removes only after third",async()=>{
 const now=430_000_000;
 const state={routeKey:route,modeConfigured:true,planBEnabled:false,items:[{id:"repeat-3",prompt:"Repeat proof",routeKey:route,queuedAt:now-1000,repeatRemaining:3,repeatTotal:3}]};
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:state}})},
   {realDefaultPanel:true,fakeClock:true,now,replyActive:false});
 page.composer.textContent="";
 page.sendButton.addEventListener("click",()=>{
  page.main.append(makeTurn("repeat-proof-"+page.sendButton.clickCount,"user",page.composer.textContent));
  page.composer.textContent="";
 });
 for(let n=2;n>=0;n--){
  findManualSendButton(page).click();
  runQueueIntervals(page);
  const saved=savedQueues(page)[route];
  if(n) {
   assert.equal(saved.items[0].repeatRemaining,n,`repeat decrements to ${n}`);
   assert.equal(page.document.getElementById("tr-inline-composer-queue").querySelector(".tr-v19-count").value,String(n));
  } else assert.equal((saved?.items||[]).length,0,"last repetition disappears");
  page.advanceTime(11000);
 }
 assert.equal(page.sendButton.clickCount,3);
});

test("seconds selected persist with x2 repeated queue and second due time is 1-second unit",async()=>{
 const now=440_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,fakeClock:true,now,replyActive:false});
 popupTiming(page,"interval",3);
 page.v19.enqueue("Seconds proof",2);
 const state=savedQueues(page)[route];
 assert.equal(state.planBTestMode,false);
 assert.equal(state.items[0].repeatRemaining,2);
 assert.equal(state.items[0].planBNextAt,now+3000);
 assert.equal(page.popup("tr-v19-timing-get").seconds,3);
});

test("5-second Plan B on active thinking attempts Stop and native Send, counting down x2 after ACK",async()=>{
 const now=470_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,fakeClock:true,now,replyActive:true});
 popupTiming(page,"interval",5);
 page.v19.enqueue("Active seconds test",2);
 assert.equal(savedQueues(page)[route].items[0].planBNextAt,now+5000);
 page.composer.textContent="";
 const stop=new ElementMock("button");stop.setAttribute("data-testid","stop-button");stop.setAttribute("aria-label","Stop generating");
 page.main.append(stop);
 page.sendButton.addEventListener("click",()=>{
  page.main.append(makeTurn("ack-active-test","user",page.composer.textContent));
  page.composer.textContent="";
 });
 page.advanceTime(5000);runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,0,"Stop stability before hard Send");
 page.advanceTime(1700);runQueueIntervals(page);
 assert.equal(stop.clickCount,1);
 runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"native send while the old Stop remains");
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1,"confirmed send decrements x2 to x1");
});

test("Plan A ACK after reload consumes the sent item without replaying prior identical turns", async () => {
  const now=201_000_000, prompt="Delivered after reload";
  const oldTurns=[makeTurn("u-prior", "user", prompt),makeTurn("a-prior", "assistant", "Finished")];
  const first=await loadContent({nextPromptQueueEnabled:true},
    testQueues({[route]:[["ack-after-reload",prompt]]}),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,turns:oldTurns});
  first.composer.textContent="";
  runQueueIntervals(first);first.advanceTime(7000);runQueueIntervals(first);
  assert.equal(first.sendButton.clickCount,1,"native send clicked once");
  const pending=savedQueues(first)[route].items[0];
  assert.ok(pending.sendPendingAt>0,"checkpoint stored before Send");
  assert.ok(pending.sendBaselineSignatures.includes("u-prior"),"old identical text is baselined");
  const persisted=Object.fromEntries(first.sessionValues);
  const reloaded=await loadContent({nextPromptQueueEnabled:true},persisted,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now:now+12000,
      turns:[...oldTurns,makeTurn("u-fresh","user",prompt)]});
  reloaded.composer.textContent="";
  runQueueIntervals(reloaded);
  assert.ok(!savedQueues(reloaded)[route] ||
    !savedQueues(reloaded)[route].items.some(i=>i.id==="ack-after-reload"),
    "genuine new user turn permanently dequeues Plan A");
  assert.equal(reloaded.sendButton.clickCount,0,"reload never submits a duplicate");
  const checkpoint=JSON.parse(reloaded.sessionValues.get("cgptLongChatLoader.nextPromptQueues.v2"));
  assert.ok(checkpoint.removedItems.some(x=>x.includes("ack-after-reload")),
    "persistent tombstone blocks handoff restoration");
});

test("Unconfirmed Plan A click survives reload without automatic replay, then reconciles delayed ACK", async () => {
  const now=202_000_000,prompt="Unconfirmed until late";
  const first=await loadV19NativeContent({nextPromptQueueEnabled:true},
    testQueues({[route]:[["pending-a",prompt]]}),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  first.composer.textContent="";
  runQueueIntervals(first);first.advanceTime(7000);runQueueIntervals(first);
  assert.equal(first.sendButton.clickCount,1);
  const persisted=Object.fromEntries(first.sessionValues);
  const second=await loadV19NativeContent({nextPromptQueueEnabled:true},persisted,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now:now+15000});
  second.composer.textContent="";
  second.advanceTime(120000);runQueueIntervals(second);
  assert.equal(second.sendButton.clickCount,0,"unconfirmed accepted click cannot fire twice");
  assert.ok(savedQueues(second)[route].items[0].sendPendingAt>0);
  const panel=second.document.getElementById("tr-inline-composer-queue");
  assert.ok(nativeRows(second)[0]?.querySelector(".tr-v19-remove"),
    "discard-only control remains visible in Plan A");
  assert.equal(nativeRows(second)[0]?.querySelector(".tr-v19-send").disabled,true,"no manual replay");
  second.main.append(makeTurn("u-late-ack","user",prompt));
  runQueueIntervals(second);
  assert.ok(!savedQueues(second)[route] || savedQueues(second)[route].items.length===0,
    "late user turn removes the message despite the vanished flight");
  assert.equal(second.sendButton.clickCount,0);
});

test("Plan B pending ACK after reload decrements only one configured repetition",async()=>{
  const now=203_000_000,prompt="Timed repeat after reload";
  const seed={"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{
    [route]:{routeKey:route,modeConfigured:true,planBEnabled:true,
      planBDefaultMinutes:1,planBActivatedAt:now-120000,items:[{
        id:"pending-b",prompt,routeKey:route,queuedAt:now-120000,
        repeatRemaining:2,repeatTotal:2,planBEnabled:true,planBMinutes:1,
        planBNextAt:now-1000
      }]}
  }})};
  const first=await loadContent({nextPromptQueueEnabled:true},seed,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  first.composer.textContent="";
  runQueueIntervals(first);first.runQueueRetryTimeouts();runQueueIntervals(first);
  assert.equal(first.sendButton.clickCount,1);
  assert.ok(savedQueues(first)[route].items[0].sendPendingAt);
  const persisted=Object.fromEntries(first.sessionValues);
  const second=await loadContent({nextPromptQueueEnabled:true},persisted,
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now:now+5000,
      turns:[makeTurn("u-old","user","Another message"),
        makeTurn("a-old","assistant","Done"),makeTurn("u-ack-b","user",prompt)]});
  second.composer.textContent="";
  runQueueIntervals(second);
  const item=savedQueues(second)[route].items[0];
  assert.equal(item.repeatRemaining,1,"only confirmed execution is consumed");
  assert.equal(item.sendPendingAt,0,"next intentional repetition gets a clean checkpoint");
  assert.equal(item.planBPendingAt,0,"Plan B pending marker is cleared");
  assert.equal(second.sendButton.clickCount,0,"next repeat is not fired by the reload");
});

test("Popup interval bridge switches real durations without diagnostic mode",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,replyActive:false});
 popupTiming(page,"interval",60);
 assert.equal(page.popup("tr-v19-timing-get").seconds,60);
 popupTiming(page,"interval",1);
 assert.equal(page.popup("tr-v19-timing-get").seconds,1);
 popupTiming(page,"interval",60);
 assert.equal(page.popup("tr-v19-timing-get").seconds,60);

});

test("changing after-reply delay preserves the same queued messages and panel scroll",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,replyActive:false});
 page.v19.enqueue("One shared queue",3);
 const original=savedQueues(page)[route].items.map(item=>item.id);
 const panel=nativeQueue(page);panel.scrollTop=117;
 popupTiming(page,"reply",3);
 assert.deepEqual(savedQueues(page)[route].items.map(item=>item.id),original);
 assert.equal(nativeQueue(page).scrollTop,117);
 assert.equal(nativeRows(page).length,1);
 popupTiming(page,"reply",60);
 assert.deepEqual(savedQueues(page)[route].items.map(item=>item.id),original);
 assert.equal(nativeQueue(page).scrollTop,117);
 assert.equal(nativeRows(page).length,1);

});


function backgroundQueueFixture(initial=null) {
 const calls=[];let revision=0,stored=initial,claim=null;
 return {
  calls,
  get stored(){return stored;},
  send(message,callback) {
   calls.push(message.type);
   const success=extra=>callback({ok:true,...extra});
   if (message.type==='cgpt-bg-hydrate') {
    if (!stored) {stored=message.state;revision=1;}
    success({revision,state:stored,pendingToken:claim?.token,pendingItemId:claim?.itemId});
   } else if (message.type==='cgpt-bg-update') {
    if (message.revision!==revision) return callback({ok:false,error:'revision-conflict'});
    if (claim && !message.state.items.some(item=>item.id===claim.itemId && item.sendPendingAt))
      return callback({ok:false,error:'locked'});
    stored=message.state;success({revision:++revision});
   } else if (message.type==='cgpt-bg-claim') {
    if (claim || message.revision!==revision) return callback({ok:false,error:'already-claimed-or-missing'});
    claim={itemId:message.itemId,token:'local-proof-token'};
    stored.items.find(item=>item.id===message.itemId).sendPendingAt=Date.now();
    success({token:claim.token,revision:++revision});
   } else if (message.type==='cgpt-bg-complete') {
    if (!claim || message.token!==claim.token) return callback({ok:false,error:'claim-mismatch'});
    stored=message.state;claim=null;success({revision:++revision});
   } else if (message.type==='cgpt-bg-release') {
    claim=null;success({revision:++revision});
   } else if (message.type==='cgpt-bg-review-release') {
    claim=null;stored.items[0].sendPendingAt=0;success({revision:++revision});
   } else callback({ok:false,error:'unsupported'});
  }
 };
}

test('background queue restore makes a conversation queue visible in another tab',async()=>{
 const now=600_000_000;
 const queued={routeKey:route,modeConfigured:true,planBEnabled:true,planBDefaultMinutes:30,
  items:[{id:'shared',prompt:'Message preserved beyond tab closure',routeKey:route,queuedAt:now-1,
   planBEnabled:true,planBMinutes:30,planBNextAt:now+30000,repeatRemaining:2,repeatTotal:2}]};
 const bridge=backgroundQueueFixture(queued);
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{
  realDefaultPanel:true,fakeClock:true,now,replyActive:false,backgroundHandler:bridge.send});
 assert.equal(savedQueues(page)[route].items[0].prompt,queued.items[0].prompt);
 assert.equal(page.document.getElementById('tr-inline-composer-queue')
  .querySelectorAll('.tr-v19-row').length,0);
 assert.match(nativeQueue(page).querySelector('.tr-v19-head-preview').textContent,/Message preserved beyond tab closure/);
 assert.equal(nativeRows(page).length,1);
 assert.ok(bridge.calls.includes('cgpt-bg-hydrate'));
});

test('background claim gates a native send and confirmed repeat persists to central queue',async()=>{
 const now=610_000_000;
 const queued={routeKey:route,modeConfigured:true,planAWaitSeconds:3,
  items:[{id:'exclusive',prompt:'Guarded queued message',routeKey:route,queuedAt:now-60000,
   repeatRemaining:2,repeatTotal:2}]};
 const bridge=backgroundQueueFixture(queued);
 const page=await loadContent({nextPromptQueueEnabled:true},{},{
  realDefaultPanel:true,fakeClock:true,now,replyActive:false,backgroundHandler:bridge.send});
 page.composer.textContent='';
 page.sendButton.addEventListener('click',()=>{
  page.main.append(makeTurn('ack-background-send','user',page.composer.textContent));
  page.composer.textContent='';
 });
 for(let scan=0;scan<20;scan++) {
  page.advanceTime(1000);runQueueIntervals(page);page.runQueueRetryTimeouts();
  for(let n=0;n<20;n++) await Promise.resolve();
  if (bridge.calls.includes('cgpt-bg-complete')) break;
 }
 assert.equal(page.sendButton.clickCount,1,'only one native click');
 assert.ok(bridge.calls.includes('cgpt-bg-claim'),'exclusive background claim before click');
 assert.ok(bridge.calls.includes('cgpt-bg-complete'),'delivery receipt finalized');
 assert.equal(bridge.stored.items[0].repeatRemaining,1,'repeat remaining centrally decremented');
});

// Hard-deadline Plan B regression: do not confuse user activity markers,
// lagging native controls, or a portal-rendered Send button with a reason to
// permanently strand a due message. All tests still require native UI ACK.
function aggressivePlanBSeed(now,prompt="Due Plan B work") {
 const state={routeKey:route,modeConfigured:true,planBEnabled:true,
  planBDefaultMinutes:30,planBActivatedAt:now-30*60_000,
  items:[{id:"aggressive-plan-b",prompt,routeKey:route,source:"repeat-ui",
   queuedAt:now-30*60_000,repeatRemaining:2,repeatTotal:2,
   planBEnabled:true,planBMinutes:30,planBNextAt:now-1_000}]};
 return {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify({schemaVersion:2,queues:{[route]:state}})};
}

function nativeAckOnClick(page) {
 page.sendButton.addEventListener("click",()=>{
  page.main.append(makeTurn("ack-lag-"+page.sendButton.clickCount,"user",page.composer.textContent));
  page.composer.textContent="";
 });
}

test("due Plan B ignores false human-typing marker but still sends only the queued text",async()=>{
 const now=510_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 page.composer.textContent="";
 nativeAckOnClick(page);
 page.document.dispatchEvent(createKeyEvent("a",page.composer));
 runQueueIntervals(page);
 runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"due Plan B must bypass typing idle gate");
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1);
 assert.equal(page.main.querySelector('[data-message-id="ack-lag-1"]').textContent.includes("Due Plan B work"),true);
});

test("due Plan B recovers when native Send toolbar appears after missed retries",async()=>{
 const now=520_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now,deferQueueRetry:true});
 page.composer.textContent="";
 page.sendButton.style.display="none";
 nativeAckOnClick(page);
 for(let n=0;n<3;n++){runQueueIntervals(page);page.advanceTime(1600);}
 assert.equal(page.sendButton.clickCount,0,"cannot send without a real control");
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,2);
 page.sendButton.style.display="";
 for(let n=0;n<3;n++){runQueueIntervals(page);page.advanceTime(1600);}
 assert.equal(page.sendButton.clickCount,1,"recovered after DOM remount without timer callback");
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1);
});

test("due Plan B may use unique native Send portaled outside the composer form",async()=>{
 const now=530_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 const form=new ElementMock("form");
 page.body.append(form);page.composer.remove();form.append(page.composer);
 page.composer.textContent="";
 nativeAckOnClick(page);
 // The native Send toolbar remains a sibling outside the form.
 runQueueIntervals(page);runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"portal Send control is still a native send");
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1);
});

test("due Plan B falls back to native form submission when Send toolbar is missing",async()=>{
 const now=540_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 const form=new ElementMock("form");
 page.body.append(form);page.composer.remove();form.append(page.composer);
 page.sendButton.style.display="none";
 page.composer.textContent="";
 let submits=0;
 form.requestSubmit=()=>form.dispatchEvent({type:"submit",cancelable:true,
  preventDefault(){this.defaultPrevented=true;}});
 form.addEventListener("submit",()=>{
  submits++;
  page.main.append(makeTurn("form-ack-"+submits,"user",page.composer.textContent));
  page.composer.textContent="";
 });
 runQueueIntervals(page);
 page.advanceTime(1900);runQueueIntervals(page);runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,0,"never click nonexistent native toolbar");
 assert.equal(submits,1,"dispatch native form submit once");
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1);
});

test("due Plan B with false typing warning still preserves an unrelated human draft",async()=>{
 const now=550_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 page.composer.textContent="My private unsent draft";
 page.document.dispatchEvent(createKeyEvent("a",page.composer));
 for(let n=0;n<5;n++) runQueueIntervals(page);
 assert.equal(page.composer.textContent,"My private unsent draft");
 assert.equal(page.sendButton.clickCount,0);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,2);
});

test("due Plan B dispatches if Thinking is visible but Stop control is not",async()=>{
 const now=560_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:true,fakeClock:true,now});
 page.composer.textContent="";
 nativeAckOnClick(page);
 runQueueIntervals(page);runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,"due timer wins over stale busy without Stop");
 runQueueIntervals(page);
 assert.equal(savedQueues(page)[route].items[0].repeatRemaining,1);
});

function multiConversationBackend(queues) {
 const entries=JSON.parse(JSON.stringify(queues));
 const revision=Object.fromEntries(Object.keys(entries).map(key=>[key,1]));
 const calls=[];
 return {calls,entries,send(message,callback){
  calls.push({type:message.type,route:message.route});
  const route=message.route;
  if(message.type==='cgpt-bg-hydrate') {
   if(!entries[route]) {entries[route]=message.state;revision[route]=1;}
   callback({ok:true,state:entries[route],revision:revision[route]});
  } else if(message.type==='cgpt-bg-update') {
   if(message.revision!==revision[route])return callback({ok:false,error:'revision-conflict'});
   entries[route]=message.state;revision[route]++;
   callback({ok:true,revision:revision[route]});
  } else callback({ok:false,error:'not-needed-for-navigation-test'});
 }};
}

test('background queues remain conversation-scoped across SPA switches in one ChatGPT tab',async()=>{
 const now=650_000_000,routeB='https://chatgpt.com/c/same-tab-background-b';
 const makeState=(r,id,prompt)=>({routeKey:r,modeConfigured:true,planBEnabled:true,
  planBDefaultMinutes:30,items:[{id,prompt,routeKey:r,queuedAt:now,
    repeatRemaining:2,repeatTotal:2,planBEnabled:true,planBMinutes:30,planBNextAt:now+60_000}]});
 const a=makeState(route,'item-a','Conversation A only');
 const b=makeState(routeB,'item-b','Conversation B only');
 const backend=multiConversationBackend({[route]:a,[routeB]:b});
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{
  realDefaultPanel:true,replyActive:false,fakeClock:true,now,backgroundHandler:backend.send});
 const panel=()=>page.document.getElementById('tr-inline-composer-queue');
 const visiblePrompt=()=>panel()?.querySelector('.tr-v19-head-preview')?.textContent || '';
 assert.match(visiblePrompt(),/Conversation A only$/);
 // Same tab, SPA route changes; emulate the destination conversation replacing
 // its rendered transcript, rather than creating a separate browser tab.
 page.context.location.pathname='/c/same-tab-background-b';
 page.context.location.href=routeB;
 page.context.window.dispatchEvent({type:'popstate'});
 while(page.main.children.length) page.main.children[0].remove();
 page.main.append(makeTurn('b-user','user','B conversation user'),
   makeTurn('b-assistant','assistant','B conversation answer'));
 for(let i=0;i<35;i++) await Promise.resolve();
 runQueueIntervals(page);
 for(let i=0;i<35;i++) await Promise.resolve();
 assert.match(visiblePrompt(),/Conversation B only$/);
 assert.equal(page.sendButton.clickCount,0);
 page.context.location.pathname='/c/example';
 page.context.location.href=route;
 page.context.window.dispatchEvent({type:'popstate'});
 while(page.main.children.length) page.main.children[0].remove();
 page.main.append(makeTurn('a-user','user','A conversation user'),
   makeTurn('a-assistant','assistant','A conversation answer'));
 for(let i=0;i<35;i++) await Promise.resolve();
 runQueueIntervals(page);
 for(let i=0;i<35;i++) await Promise.resolve();
 assert.match(visiblePrompt(),/Conversation A only$/);
 assert.equal(page.sendButton.clickCount,0);
 assert.equal(backend.entries[route].items[0].prompt,'Conversation A only');
 assert.equal(backend.entries[routeB].items[0].prompt,'Conversation B only');
 assert.ok(backend.calls.some(call=>call.type==='cgpt-bg-hydrate'&&call.route===routeB));
});

test('queue polling persists after chat tab becomes hidden and background wake remains available',async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},{realDefaultPanel:true,replyActive:false});
 const old=page.intervals.length;
 page.document.hidden=true;
 page.document.dispatchEvent({type:'visibilitychange'});
 assert.ok(page.intervals.length>old,'hidden tab re-arms polling rather than stopping it');
 assert.equal(page.document.getElementById('tr-inline-composer-queue'),null,'empty queue stays hidden');
});

test('Plan B is FIFO: later countdowns wait for confirmed predecessor, not enqueue time',async()=>{
 const now=910_000_000;
 const items=['One','Two','Three'].map((prompt,i)=>({id:'fifo-'+i,prompt,routeKey:route,
  queuedAt:now-1000,repeatRemaining:1,repeatTotal:1,
  planBEnabled:true,planBMinutes:3,planBNextAt:now+3000}));
 const seed={'cgptLongChatLoader.nextPromptQueues.v2':JSON.stringify({schemaVersion:2,
  queues:{[route]:{routeKey:route,modeConfigured:true,planBEnabled:true,
   planBTestMode:true,planBDefaultMinutes:3,planBActivatedAt:now,items}}})};
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 page.composer.textContent='';
 page.sendButton.addEventListener('click',()=>{
  page.main.append(makeTurn('fifo-ack-'+page.sendButton.clickCount,'user',page.composer.textContent));
  page.composer.textContent='';
 });
 const rowLabels=()=>page.v19.state().items.map((_,i)=>page.v19.label(i));
 assert.match(rowLabels()[0],/00:03/);
 assert.match(rowLabels()[1],/wart|wait|danach|then/i,'second timer is not running');
 assert.match(rowLabels()[2],/wart|wait|danach|then/i,'third timer is not running');
 page.advanceTime(3000);runQueueIntervals(page);page.runQueueRetryTimeouts();runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,1,'only first item may send');
 runQueueIntervals(page);
 const state=savedQueues(page)[route];
 assert.deepEqual(state.items.map(x=>x.prompt),['Two','Three']);
 assert.ok(state.items[0].planBNextAt>=now+6000,'second countdown starts AFTER first ACK');
 assert.match(rowLabels()[1],/wart|wait|danach|then/i,'third must still wait after first ACK');
});

test('after-reply automation does not force native form submission while Send is missing',async()=>{
 const now=920_000_000;
 const page=await loadContent({nextPromptQueueEnabled:true},aggressivePlanBSeed(now),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 const form=new ElementMock('form');page.body.append(form);
 page.composer.remove();form.append(page.composer);
 page.sendButton.style.display='none';page.composer.textContent='';
 let canceled=false;let fired=0;
 form.requestSubmit=()=>form.dispatchEvent({type:'submit',cancelable:true,
  defaultPrevented:false,preventDefault(){this.defaultPrevented=true;canceled=true;}});
 form.addEventListener('submit',()=>{
  fired++;
  page.main.append(makeTurn('fallback-native-'+fired,'user',page.composer.textContent));
  page.composer.textContent='';
 });
 runQueueIntervals(page);page.advanceTime(1900);runQueueIntervals(page);runQueueIntervals(page);
 assert.equal(fired,0,'no forced submit while native Send is missing');
 assert.equal(canceled,false);
 assert.equal(savedQueues(page)[route].items.length,1,'queued prompt remains available');
});


test('uncertain first message blocks second and third even after all deadlines expire',async()=>{
 const now=930_000_000;
 const items=['first','second','third'].map((prompt,i)=>({id:'blocked-'+i,prompt,routeKey:route,
  queuedAt:now-6000,repeatRemaining:1,repeatTotal:1,planBEnabled:true,
  planBMinutes:1,planBNextAt:now-3000,
  sendPendingAt:i===0?now-4000:0,planBPendingAt:i===0?now-4000:0,
  sendPendingRoute:i===0?route:''}));
 const seed={'cgptLongChatLoader.nextPromptQueues.v2':JSON.stringify({schemaVersion:2,queues:{[route]:{
  routeKey:route,modeConfigured:true,planBEnabled:true,planBTestMode:true,
  planBDefaultMinutes:1,planBActivatedAt:now-4000,items}}})};
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,{realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 page.advanceTime(25000);runQueueIntervals(page);page.runQueueRetryTimeouts();runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,0,'later overdue messages cannot overtake unconfirmed first');
 assert.match(nativeSummary(page).textContent,/unbestätigt|unconfirmed|prüfen|check|review/i);
 assert.deepEqual(savedQueues(page)[route].items.map(i=>i.prompt),["first","second","third"]);
 assert.ok(nativeRows(page)[0]?.querySelector(".tr-v19-remove"),"uncertain item retains discard control");
  assert.equal(nativeRows(page)[0]?.querySelector(".tr-v19-send").disabled,true,"uncertain item cannot be resent");

});

test('Send now with missing toolbar uses native form after safe hydration delay',async()=>{
 const now=940_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(['Manual fallback']),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 const form=new ElementMock('form');page.body.append(form);page.composer.remove();form.append(page.composer);
 page.sendButton.style.display='none';page.composer.textContent='';
 let submits=0;
 form.requestSubmit=()=>form.dispatchEvent({type:'submit',cancelable:true,preventDefault(){}});
 form.addEventListener('submit',()=>{
  submits++;page.main.append(makeTurn('manual-form-'+submits,'user',page.composer.textContent));
  page.composer.textContent='';
 });
 findManualSendButton(page).click();
 page.advanceTime(1900);runQueueIntervals(page);page.runQueueRetryTimeouts();runQueueIntervals(page);
 assert.equal(submits,1,'explicit manual send is not stranded when Send button is portaled or missing');
});

test('removing queued head starts a fresh Plan B interval for the next item',async()=>{
 const now=950_000_000;
 const items=['Remove me','Wait afterward'].map((prompt,i)=>({id:'remove-fifo-'+i,prompt,
  routeKey:route,queuedAt:now-5000,repeatRemaining:1,repeatTotal:1,
  planBEnabled:true,planBMinutes:4,planBNextAt:now-1000}));
 const seed={'cgptLongChatLoader.nextPromptQueues.v2':JSON.stringify({schemaVersion:2,
  queues:{[route]:{routeKey:route,modeConfigured:true,planBEnabled:true,
   planBTestMode:true,planBDefaultMinutes:4,planBActivatedAt:now-5000,items}}})};
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},seed,
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 clickRemove(page);
 const stored=savedQueues(page)[route];
 assert.equal(stored.items.length,1);
 assert.equal(stored.items[0].prompt,'Wait afterward');
 assert.equal(stored.items[0].planBNextAt,now+4000);
 runQueueIntervals(page);
 assert.equal(page.sendButton.clickCount,0);
});


test('editing after-reply seconds and repeat counters persists without losing editor',async()=>{
 const now=960_000_000;
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},
  queueForManualSend(['Prior item','Second item','Third item']),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
 popupTiming(page,"reply",23);
 assert.equal(savedQueues(page)[route].planAWaitSeconds,23);
 assert.equal(savedQueues(page)[route].items[1].planBMinutes,undefined);
 nativeRepeat(page,2,8);
 assert.equal(savedQueues(page)[route].items[2].repeatRemaining,8);
 const repeat=nativeRows(page)[2].querySelector(".tr-v19-count");
 for(let n=0;n<2;n++)runQueueIntervals(page);
 assert.equal(nativeRows(page)[2].querySelector(".tr-v19-count"),repeat);

});

test('unconfirmed enqueue keeps the composer and journal; explicit retry reuses the same ID',async()=>{
 const now=990_000_000;
 const backend=backgroundQueueFixture({routeKey:route,modeConfigured:true,planAWaitSeconds:3,items:[]});
 const attempted=[];
 const handler2=(message,callback)=>{
  if(message.type==='cgpt-bg-enqueue'){
    attempted.push(message.item.id);
    // The first worker commit succeeds but its reply is lost. No duplicate is allowed on retry.
    if(!backend.stored.items.some(item=>item.id===message.item.id))backend.stored.items.push(message.item);
    if(attempted.length===1)return callback({ok:false,error:'transient-worker-offline'});
    return callback({ok:true,revision:100,state:backend.stored});
  }
  backend.send(message,callback);
 };
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},{},
  {realDefaultPanel:true,replyActive:true,fakeClock:true,now,backgroundHandler:handler2,captureMock:true});
 const text='Must survive temporary MV3 outage';
 await captureDraft(page,text);
 assert.equal(page.composer.textContent,text,'unconfirmed Add must preserve the draft');
 const journal=JSON.parse(page.sessionValues.get('trV19.plainCapture.v1'));
 assert.equal(journal.length,1);assert.equal(journal[0].item.id,attempted[0]);
 assert.equal(page.sendButton.clickCount,0);
 await captureDraft(page,text);
 assert.equal(attempted.length,2);assert.equal(attempted[1],attempted[0]);
 assert.equal(backend.stored.items.length,1,'idempotent retry must not duplicate');
 assert.equal(savedQueues(page)[route].items.length,1);
 assert.equal(page.composer.textContent,'','clear only after acknowledgement');
 assert.equal(page.sendButton.clickCount,0,'Add alone does not accidentally send');
});

test('Send now click stays durable and retries after MV3 worker temporarily fails',async()=>{
 const now=995_000_000;
 const seeded=JSON.parse(queueForManualSend(['Durable manual click'])['cgptLongChatLoader.nextPromptQueues.v2']).queues[route];
 const backend=backgroundQueueFixture(seeded);
 let failures=1;
 const handler=(message,callback)=>{
  if(message.type==='cgpt-bg-request-send-now'){
   if(failures-->0)return callback({ok:false,error:'transient-worker-offline'});
   backend.stored.items[0].manualSendRequestedAt=now;
   return callback({ok:true,revision:200,state:backend.stored});
  }
  backend.send(message,callback);
 };
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},queueForManualSend(['Durable manual click']),
  {realDefaultPanel:true,replyActive:false,fakeClock:true,now,backgroundHandler:handler});
 page.composer.textContent="";
 const button=findManualSendButton(page);
 button.click();
 assert.equal(JSON.parse(page.sessionValues.get('cgptLongChatLoader.pendingSendNow.v1')).length,1,
  'intent saved synchronously before asking worker');
 for(let i=0;i<64;i++)await Promise.resolve();
 assert.equal(JSON.parse(page.sessionValues.get('cgptLongChatLoader.pendingSendNow.v1')).length,1,
  'failed worker request leaves durable intent for retry');
 for(let n=0;n<8;n++){
  runQueueIntervals(page);
  for(let i=0;i<48;i++)await Promise.resolve();
  if(backend.stored.items[0].manualSendRequestedAt)break;
 }
 assert.equal(backend.stored.items[0].manualSendRequestedAt,now,'worker eventually accepts exact manual intent');
 assert.equal(page.sessionValues.has('cgptLongChatLoader.pendingSendNow.v1'),false,
  'intent cleared only after authoritative worker acknowledgement');
});

test("Queue sits above native composer and adding preserves collapsed state",async()=>{
 const page=await loadV19NativeContent({nextPromptQueueEnabled:true},testQueues({[route]:[['first','First planned message'],['second','Second planned message']]}),{realDefaultPanel:true,replyActive:true,captureMock:true});
 const root=nativeQueue(page);assert.equal(root.nextElementSibling,page.composer.parentElement);assert.equal(root.querySelectorAll('.tr-v19-row').length,0);assert.equal(root.querySelectorAll('textarea').length,0);
 await captureDraft(page,'Third planned message');assert.equal(savedQueues(page)[route].items.length,3);assert.equal(savedQueues(page)[route].items[2].prompt,'Third planned message');assert.equal(page.sendButton.clickCount,0);assert.equal(nativeQueue(page).querySelectorAll('.tr-v19-row').length,0);assert.equal(nativeRows(page).length,3);
});


test("live DIL search-unit markers identify separate user/assistant messages for Plan A", async () => {
  const turns = [
    makeDilUnit("user-old", "user", "Old question"),
    makeDilUnit("assistant-old", "assistant", "Old answer"),
    makeDilUnit("user-new", "user", "Latest user request"),
    makeDilUnit("assistant-new", "assistant", "Completed latest answer")
  ];
  const page = await loadContent({nextPromptQueueEnabled:true}, {},
    {turns, replyActive:false, exposeTurnEvidence:true, realDefaultPanel:true});
  const evidence = page.context.window.__queueReplyEvidenceForTest();
  assert.equal(evidence.assistantAfterUser, true,
    "last rendered message must be a genuine assistant answer after the last user");
  assert.equal(evidence.assistantId, "assistant-new",
    "stable live search-unit message identity must be used for reply barrier");
  assert.ok(evidence.user.startsWith("user-new:"),
    "last user identity must not collapse into the enclosing user/assistant pair");
  assert.ok(evidence.assistant.startsWith("assistant-new:"),
    "last assistant identity must not be mistaken for the user wrapper");
});


test("Plan A keeps composer blank while reply active and sends immediately after prefill idle proof", async () => {
  const now=610_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Reply test: a 300-word story"]),
    {realDefaultPanel:true,replyActive:true,fakeClock:true,now});
  page.composer.textContent="";
  // In the real ChatGPT React composer the Send button only appears when
  // text is inserted, while Voice is visible on a blank idle composer.
  page.sendButton.style.display="none";
  page.composer.addEventListener("input",()=>{
    page.sendButton.style.display=page.composer.textContent.trim() ? "" : "none";
  });
  runQueueIntervals(page);
  page.advanceTime(12_000);runQueueIntervals(page);
  assert.equal(page.composer.textContent,"",
    "never stage queued text while native generation is active");
  assert.equal(page.sendButton.clickCount,0);
  page.busy.remove();
  runQueueIntervals(page);
  page.advanceTime(4_500);runQueueIntervals(page);
  assert.equal(page.composer.textContent,"",
    "before five-second idle evidence the composer must stay blank");
  assert.equal(page.sendButton.clickCount,0);
  page.advanceTime(2_500);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,
    "first native Send appearance after staged text must dispatch immediately");
  assert.equal(page.composer.textContent,"",
    "extension-owned staged input cleared after click-first dispatch");
  page.advanceTime(10_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,
    "Plan A response barrier blocks duplicates without a fresh assistant reply");
});

test("Plan A aborts dispatch if assistant changes during native Send hydration", async () => {
  const now=620_000_000;
  const page=await loadContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Queue must not interrupt changed answer"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,deferQueueRetry:true});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(7_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"input stage still waits for the short UI hydration retry");
  const latest=page.main.children.at(-1);
  latest.textContent="Assistant started another response";
  runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"new assistant invalidates prefill proof");
  assert.equal(page.composer.textContent,"","clear only staged extension text when answer resumes");
});


test("Plan A visible five-second countdown ticks from completed reply, never from earlier answer",async()=>{
  const now=700_000_000;
  const turns=[makeTurn("u-first","user","Earlier question"),
    makeTurn("a-first","assistant","Earlier completed answer")];
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Repeat after answer"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,turns,persistLocalStorage:true});
  page.composer.textContent="";
  const panel=page.document.getElementById("tr-inline-composer-queue");
  const overview=panel.querySelector(".tr-inline-summary");
  runQueueIntervals(page);
  assert.match(overview.getAttribute("aria-label"),/00:05/,"countdown begins at five real seconds");
  page.advanceTime(2000);runQueueIntervals(page);
  assert.match(overview.getAttribute("aria-label"),/00:03/,"remaining time ticks down");
  assert.equal(page.sendButton.clickCount,0,"nothing fires during countdown");
  page.advanceTime(2900);runQueueIntervals(page);
  assert.match(overview.getAttribute("aria-label"),/00:01/,"last second is visible");
  assert.equal(page.sendButton.clickCount,0,"no early click at 4.9s");
  page.advanceTime(1100);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"first send is allowed only after full hold");
});

test("Plan A after reply barrier requires another full countdown instead of instant repeated send",async()=>{
  const now=710_000_000;
  const queue=queueForManualSend(["Repetition must wait"]);
  const seeded=JSON.parse(queue["cgptLongChatLoader.nextPromptQueues.v2"]);
  seeded.queues[route].items[0].repeatRemaining=2;
  seeded.queues[route].items[0].repeatTotal=2;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seeded)},
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,
      turns:[makeTurn("u-before","user","Before"),makeTurn("a-before","assistant","Answer before")],
      persistLocalStorage:true});
  page.composer.textContent="";
  const overview=()=>page.document.getElementById("tr-inline-composer-queue")
    .querySelector(".tr-inline-summary");
  runQueueIntervals(page);
  page.advanceTime(5200);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"first click after first five-second hold");
  page.main.append(makeTurn("u-second","user","Repetition must wait"));
  page.main.append(makeTurn("a-second","assistant","Fresh assistant reply is now complete"));
  runQueueIntervals(page);
  assert.match(overview().getAttribute("aria-label"),/confirm reply|reply running|detecting|post-reply hold|Waiting for reply/i,"barrier stage is visibly labeled");
  page.advanceTime(5200);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"five-second barrier proof is not enough for instant repeat");
  assert.match(overview().getAttribute("aria-label"),/00:05|00:04/,"new post-completion countdown starts from scratch");
  page.advanceTime(4000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"repeat remains blocked until new countdown completes");
  page.advanceTime(1600);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,2,"second send only after independent post-completion hold");
});


test("Plan A never starts a five-second countdown on a user-only unfinished turn",async()=>{
  const now=720_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Wait for the actual answer"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,
      turns:[makeTurn("u-unanswered","user","Question with no response yet")],
      persistLocalStorage:true});
  page.composer.textContent="";
  const overview=()=>page.document.getElementById("tr-inline-composer-queue")
    .querySelector(".tr-inline-summary").getAttribute("aria-label");
  runQueueIntervals(page);
  page.advanceTime(6000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,
    "the passage of time without a completed assistant turn does not authorize Send");
  assert.match(overview(),/--:--/,"idle countdown remains unarmed until reply is observed");
  page.main.append(makeTurn("a-completed","assistant","Now the actual answer is complete"));
  runQueueIntervals(page);
  assert.match(overview(),/00:05/,"start a fresh, visible five-second hold after answer");
  page.advanceTime(4900);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0,"4.9 seconds after answer is still too early");
  page.advanceTime(1200);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"native Send only after full post-answer hold");
});

test("Plan A EN/DE Stop labels veto countdown regardless of locale", async () => {
  const labels = ["Stop", "Stop generating", "Stop responding", "Stop generation",
    "Stopp", "Stoppen", "Antwort stoppen", "Generierung stoppen"];
  for (const label of labels) {
    const now=760_000_000;
    const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
      queueForManualSend(["No send until finished"]),
      {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
    page.composer.textContent="";
    const stop=new ElementMock("button");
    stop.setAttribute("aria-label",label);
    page.main.append(stop);
    runQueueIntervals(page);
    page.advanceTime(25_000);runQueueIntervals(page);
    const overview=page.document.getElementById("tr-inline-composer-queue")
      .querySelector(".tr-inline-summary").getAttribute("aria-label");
    assert.match(overview,/Stop sichtbar|Stop visible|Waiting for reply|Antwort abwarten/,`Stop ${label} blocks countdown`);
    assert.equal(page.sendButton.clickCount,0,`Stop ${label} forbids native send`);
    stop.remove();runQueueIntervals(page);
    const after=page.document.getElementById("tr-inline-composer-queue")
      .querySelector(".tr-inline-summary").getAttribute("aria-label");
    assert.match(after,/00:05/,`idle starts fresh after ${label} is gone`);
  }
});

test("Plan A recognizes symbol-first Stop in composer but ignores square outside composer", async () => {
  const now=770_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Stop square veto"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  // Actual Chrome composer: the native Stop button shares a FORM with editor.
  const form=new ElementMock("form");
  page.composer.remove();page.sendButton.remove();page.body.append(form);
  form.append(page.composer,page.sendButton);
  const stop=new ElementMock("button");
  const svg=new ElementMock("svg");
  const square=new ElementMock("rect");
  square.setAttribute("width","10");square.setAttribute("height","10");
  square.setAttribute("x","5");square.setAttribute("y","5");
  svg.append(square);stop.append(svg);form.append(stop);
  const unrelated=new ElementMock("button");
  const outsideSvg=new ElementMock("svg");
  const outsideSquare=new ElementMock("rect");
  outsideSquare.setAttribute("width","10");outsideSquare.setAttribute("height","10");
  outsideSvg.append(outsideSquare);unrelated.append(outsideSvg);
  page.main.append(unrelated);
  runQueueIntervals(page);
  page.advanceTime(30_000);runQueueIntervals(page);
  const overview=()=>page.document.getElementById("tr-inline-composer-queue")
    .querySelector(".tr-inline-summary").getAttribute("aria-label");
  assert.match(overview(),/Stop sichtbar|Stop visible|Waiting for reply|Antwort abwarten/);
  assert.equal(page.sendButton.clickCount,0,"square in composer blocks Plan A");
  stop.remove();runQueueIntervals(page);
  assert.match(overview(),/00:05/,"square outside composer is not a Stop");
  page.advanceTime(5_200);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"outside square does not deadlock send");
});

test("Plan A recognizes square SVG path even without EN/DE labels",async()=>{
  const now=780_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Block by SVG path"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now});
  page.composer.textContent="";
  const form=new ElementMock("form");
  page.composer.remove();page.sendButton.remove();page.body.append(form);
  form.append(page.composer,page.sendButton);
  const stop=new ElementMock("button"),svg=new ElementMock("svg"),path=new ElementMock("path");
  path.setAttribute("d","M6 6h8v8h-8z");svg.append(path);stop.append(svg);form.append(stop);
  runQueueIntervals(page);page.advanceTime(20_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0);
  assert.match(page.document.getElementById("tr-inline-composer-queue")
    .querySelector(".tr-inline-summary").getAttribute("aria-label"),/Stop sichtbar|Stop visible|Waiting for reply|Antwort abwarten/);
});

test("After-reply default 3s is configurable and rejects interval mode", async()=>{
  const now=790_000_000;
  const seed=queueForManualSend(["Default 3 seconds"]);
  const parsed=JSON.parse(seed["cgptLongChatLoader.nextPromptQueues.v2"]);
  delete parsed.queues[route].planAWaitSeconds;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(parsed)},
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true});
  page.composer.textContent="";
  const overview=()=>nativeSummary(page).getAttribute("aria-label");
  assert.equal(page.popup("tr-v19-timing-get").seconds,3);
  runQueueIntervals(page);
  assert.match(overview(),/00:03/);
  page.advanceTime(2_000);runQueueIntervals(page);
  assert.match(overview(),/00:01/);
  assert.equal(page.sendButton.clickCount,0);
  popupTiming(page,"reply",30);
  assert.equal(savedQueues(page)[route].planAWaitSeconds,30,"per-chat value saved");
  runQueueIntervals(page);
  assert.match(overview(),/00:30/,"changing value restarts full countdown");
  page.advanceTime(20_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0);
  assert.match(overview(),/00:10/);
  assert.equal(page.popup("tr-v19-timing-get").mode,"reply");
  assert.equal(savedQueues(page)[route].planAWaitSeconds,30);
});

test("Plan A anti-freeze defaults to 30 min; one hard Stop→Send per expired repeat", async()=>{
  const now=850_000_000;
  const queued=queueForManualSend(["Anti-freeze repeated task"]);
  const seed=JSON.parse(queued["cgptLongChatLoader.nextPromptQueues.v2"]);
  seed.queues[route].items[0].repeatRemaining=2;
  seed.queues[route].items[0].repeatTotal=2;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seed)},
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true});
  page.composer.textContent="";
  const stop=new ElementMock("button");
  stop.setAttribute("data-testid","stop-button");
  stop.addEventListener("click",()=>stop.remove());
  page.main.append(stop);
  const anti=()=>page.v19.antiLabel();
  assert.equal(page.popup("tr-v19-timing-get").antiFreezeMinutes,30);
  assert.equal(page.popup("tr-v19-timing-get").antiFreeze,true);
  runQueueIntervals(page);
  assert.match(anti(),/30:00/,"fallback clock starts with a full 30m");
  assert.equal(savedQueues(page)[route].planBEnabled,false);
  page.advanceTime(30*60_000-2000);runQueueIntervals(page);
  assert.equal(stop.clickCount,0,"Stop not clicked before deadline");
  assert.equal(page.sendButton.clickCount,0,"no early send while response is running");
  assert.match(anti(),/00:02/);
  page.advanceTime(2100);runQueueIntervals(page);
  assert.equal(stop.clickCount,1,"fallback interrupts the active reply via native Stop");
  assert.equal(page.sendButton.clickCount,1,"one native Send after Stop attempt");
  const first=savedQueues(page)[route];
  assert.equal(first.planBEnabled,false,"fallback never changes the Plan A mode");
  assert.equal(first.items[0].repeatRemaining,1,"counts exactly one repetition");
  assert.equal(first.items[0].planAAntiFreezeAttemptedAt,0,"next repetition is armed afresh");
  assert.ok(first.items[0].planAAntiFreezeDeadlineAt>now+30*60_000,
    "new deadline is based on this send, not original queuedAt");
  page.advanceTime(20*60_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"no second click before next complete interval");
  page.advanceTime(10*60_000+100);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,2,"next repeat uses its own one-shot 30m timeout");
  page.advanceTime(60*60_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,2,"empty queue cannot fire additional fallback attempts");
});

test("Plan A anti-freeze never overwrites a human draft or retries a failed hard attempt",async()=>{
  const now=860_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Must preserve human draft"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true});
  page.composer.textContent="";
  const stop=new ElementMock("button");stop.setAttribute("aria-label","Stop generating");
  page.main.append(stop);
  runQueueIntervals(page);
  page.composer.textContent="Important unsent personal text";
  page.advanceTime(30*60_000+100);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,0);
  assert.equal(stop.clickCount,0,"do not interrupt a response when human draft blocks Send");
  assert.equal(page.composer.textContent,"Important unsent personal text");
  const checkpoint=savedQueues(page)[route].items[0].planAAntiFreezeAttemptedAt;
  assert.ok(checkpoint>now,"a one-shot attempt is durably recorded");
  assert.match(page.v19.antiLabel(),/einmaliger Versuch|one-shot attempt/i);
  page.advanceTime(120*60_000);runQueueIntervals(page);
  assert.equal(savedQueues(page)[route].items[0].planAAntiFreezeAttemptedAt,checkpoint);
  assert.equal(page.sendButton.clickCount,0,"no repeated forced sends after a failed attempt");
});

test("Plan A anti-freeze configuration persists and resets deadline, without altering Plan B",async()=>{
  const now=870_000_000;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    queueForManualSend(["Custom timeout queue"]),
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true});
  page.composer.textContent="";
  const stop=new ElementMock("button");stop.setAttribute("aria-label","Stoppen");page.main.append(stop);
  const anti=()=>page.v19.antiLabel();
  runQueueIntervals(page);
  page.advanceTime(15*60_000);runQueueIntervals(page);
  assert.match(anti(),/15:00/);
  assert.equal(page.popup("tr-v19-antifreeze-set",{route,enabled:true,seconds:2700}).ok,true);
  assert.equal(savedQueues(page)[route].planAAntiFreezeMinutes,45);
  assert.match(anti(),/45:00/,"editing duration starts a complete fresh 45m window");
  const persisted=Object.fromEntries(page.sessionValues);
  const reloaded=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    persisted,{realDefaultPanel:true,replyActive:false,fakeClock:true,now:now+15*60_000+5*60_000,
      persistLocalStorage:true});
  reloaded.composer.textContent="";
  const stillGenerating=new ElementMock("button");
  stillGenerating.setAttribute("aria-label","Stop generating");
  reloaded.main.append(stillGenerating);
  const after=()=>reloaded.v19.antiLabel();
  runQueueIntervals(reloaded);
  assert.match(after(),/40:00/);
  assert.equal(reloaded.popup("tr-v19-antifreeze-set",{route,enabled:false,seconds:2700}).ok,true);
  assert.equal(savedQueues(reloaded)[route].planAAntiFreezeEnabled,false);
  assert.match(after(),/aus|off/);
  reloaded.advanceTime(5*60*60_000);runQueueIntervals(reloaded);
  assert.equal(reloaded.sendButton.clickCount,0,"disabled fallback remains disabled");
  popupTiming(reloaded,"interval",1800);
  assert.equal(savedQueues(reloaded)[route].planBEnabled,true,"Plan B remains its own mode");
  assert.equal(savedQueues(reloaded)[route].planAAntiFreezeEnabled,false,
    "switching to Plan B does not silently re-enable fallback");
});

test("After-reply setting survives final native queue delivery and reload; old hard-send options removed",async()=>{
  const now=920_000_000;
  const seed=queueForManualSend(["Final configured message"]);
  const parsed=JSON.parse(seed["cgptLongChatLoader.nextPromptQueues.v2"]);
  parsed.queues[route].planAAntiFreezeMinutes=45;
  parsed.queues[route].planAAntiFreezeEnabled=true;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(parsed)},
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(6_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,1,"native Send was used");
  const saved=savedQueues(page)[route];
  assert.ok(saved,"configured empty route must remain persisted");
  assert.equal(saved.items.length,0);
  assert.equal(saved.modeConfigured,true);
  assert.equal(saved.planBEnabled,undefined,"timed mode removed");
  assert.equal(saved.planAAntiFreezeMinutes,undefined,"hard-send option removed");
  assert.equal(saved.planAWaitSeconds,5);
  const reloaded=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    Object.fromEntries(page.sessionValues),{realDefaultPanel:true,replyActive:false,
      fakeClock:true,now:now+10_000,persistLocalStorage:true});
  assert.equal(reloaded.popup("tr-v19-timing-get").mode,"reply");
  assert.equal(reloaded.popup("tr-v19-timing-get").seconds,5);
  assert.equal(reloaded.document.getElementById("tr-inline-composer-queue"),null);
  assert.equal(reloaded.sendButton.clickCount,0,"reload cannot re-send completed item");
});

test("Removing last queued item retains after-reply setting and removes legacy options",async()=>{
  const now=930_000_000;
  const seed=queueForManualSend(["Message cancelled by user"]);
  const parsed=JSON.parse(seed["cgptLongChatLoader.nextPromptQueues.v2"]);
  parsed.queues[route].planAAntiFreezeMinutes=25;
  parsed.queues[route].planAWaitSeconds=30;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(parsed)},
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true});
  nativeRows(page)[0].querySelector(".tr-v19-remove").click();
  const saved=savedQueues(page)[route];
  assert.ok(saved,"empty configured route is not deleted by cancel action");
  assert.equal(saved.items.length,0);
  assert.equal(saved.planBEnabled,undefined);
  assert.equal(saved.planAWaitSeconds,30);
  assert.equal(saved.planAAntiFreezeMinutes,undefined);
  assert.equal(page.sendButton.clickCount,0);
});


test("handoff mode seeded exactly once; changed/new-chat preferences never overridden",async()=>{
  const page=await loadContent({}, {}, {exposeHandoffMode:true});
  const carry=page.context.window.__handoffModeForTest;
  assert.equal(typeof carry,"function");
  const state={savedItems:[{id:"handoff-owned"}]};
  const old={modeConfigured:true,planBEnabled:false,planAWaitSeconds:15,
    planAAntiFreezeEnabled:true,planAAntiFreezeMinutes:30,
    planBDefaultMinutes:30,planBTestMode:false};
  const item={id:"handoff-owned"};
  const fresh={items:[item]};
  carry(state,fresh,old);
  assert.equal(fresh.planBEnabled,false,"new destination inherits old Plan A only once");
  assert.equal(fresh.modeConfigured,true);
  assert.ok(fresh.handoffModeSeed,"one-time migration checkpoint persisted");
  fresh.planBEnabled=true; // user selects timed mode in the new chat
  fresh.planBDefaultMinutes=45;
  carry(state,fresh,old);
  assert.equal(fresh.planBEnabled,true,"stale recovery cannot revert user mode to Plan A");
  assert.equal(fresh.planBDefaultMinutes,45,"stale recovery cannot change new timer");
  const existing={items:[item],modeConfigured:true,planBEnabled:true,planBDefaultMinutes:22};
  carry(state,existing,old);
  assert.equal(existing.planBEnabled,true,"explicit destination mode is authoritative");
  assert.equal(existing.planBDefaultMinutes,22);
  assert.equal(existing.handoffModeSeed,undefined,"no source settings copied over user choice");
  const unrelated={items:[item,{id:"new-chat-user-queue"}],modeConfigured:false,planBEnabled:true};
  carry(state,unrelated,old);
  assert.equal(unrelated.planBEnabled,true,"independently queued destination is isolated");
  assert.equal(unrelated.handoffModeSeed,undefined);
});


test("a stale permanent handoff owns only its source and destination, not an independent chat",async()=>{
  const page=await loadContent({}, {}, {realDefaultPanel:true,exposeHandoffMode:true});
  const owns=page.context.window.__handoffOwnsRouteForTest;
  const old="https://chatgpt.com/c/old",target="https://chatgpt.com/c/new";
  const checkpoint={phase:"handoff-settling",oldRoute:old,targetRoute:target};
  assert.equal(owns(checkpoint,route),false);
  assert.equal(owns(checkpoint,old),true);
  assert.equal(owns(checkpoint,target),true);
  const root={...checkpoint,targetRoute:"https://chatgpt.com/",phase:"handoff-confirm",
    introClickedAt:Date.now(),handoffIntro:"Exact original continuation message"};
  assert.equal(owns(root,old),true,"source remains protected");
  assert.equal(owns(root,root.targetRoute),true,"provisional route remains protected");
  assert.equal(owns(root,target),false,"a different permanent ID cannot be assumed");
  assert.equal(owns(root,route),false,"unrelated visible conversation is independent");
  const user=makeTurn("handoff-intro","user","Exact original continuation message");
  user.setAttribute("data-message-author-role","user");
  user.replaceChildren();
  user.textContent=root.handoffIntro;
  const destination=await loadContent({}, {}, {realDefaultPanel:true,exposeHandoffMode:true,turns:[user]});
  const destinationOwns=destination.context.window.__handoffOwnsRouteForTest;
  assert.equal(destinationOwns(root,route),true,"exact visible intro proves the permanent target");
  assert.equal(destinationOwns({...root,introClickedAt:0},route),false,"no native intro attempt means no transfer");
});
test("Legacy hidden-panel flag never hides pending inline queue; Alt+Q stays native",async()=>{
 const page=await loadV19NativeContent({}, {...queueForManualSend(["Pending"]),"cgptLongChatLoader.nextPromptPanelDismissed.v1":"true"},{realDefaultPanel:true});
 const root=nativeQueue(page);const altQ=createModifiedKeyEvent("q",page.composer,{altKey:true});page.document.dispatchEvent(altQ);
 assert.equal(altQ.defaultPrevented,false);assert.equal(nativeQueue(page),root);assert.equal(page.document.getElementById("cgpt-lb-next-prompt-toggle-v152"),null);
});

test("DL-07 queue help explains repeat bounds, edit and pause without altering user text",async()=>{
 for(const lang of ["en","de"]){
  const prompt="Kiểm tra — Original prompt";
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,languageMode:lang},queueForManualSend([prompt]),{realDefaultPanel:true});
  const row=()=>nativeRows(page)[0];
  const desc=(selector)=>row().querySelector(selector).getAttribute("aria-description");
  const en=lang==="en";
  assert.match(desc(".tr-v19-count"),en?/1 remaining executions/:/Noch 1 Ausführungen/);
  assert.match(desc(".tr-v19-down"),en?/At least one/:/Mindestens eine/);
  assert.match(desc(".tr-v19-edit"),en?/without sending/:/ohne ihn zu senden/);
  nativeRepeat(page,0,50);
  assert.match(desc(".tr-v19-count"),en?/50 remaining executions/:/Noch 50 Ausführungen/);
  assert.match(desc(".tr-v19-up"),en?/Maximum of 50/:/Maximal 50/);
  assert.equal(row().querySelector(".tr-v19-up").disabled,true);
  assert.match(nativeQueue(page).querySelector(".tr-v19-pause").getAttribute("aria-description"),en?/Pause automatic sends/:/Automatischen Versand pausieren/);
  nativeQueue(page).querySelector(".tr-v19-pause").click();
  assert.match(nativeQueue(page).querySelector(".tr-v19-pause").getAttribute("aria-description"),en?/Resume automatic sends/:/fortsetzen/);
  assert.equal(savedQueues(page)[route].items[0].prompt,prompt);
  assert.equal(page.sendButton.clickCount,0);
 }
});

test("repeat cap: 50 reply-gated native sends drain exactly once, no execution 51",async()=>{
  const now=950_000_000;
  const seed=JSON.parse(queueForManualSend(["Repeat 50 QA"])["cgptLongChatLoader.nextPromptQueues.v2"]);
  seed.queues[route].items[0].repeatRemaining=50;
  seed.queues[route].items[0].repeatTotal=50;
  const page=await loadV19NativeContent({nextPromptQueueEnabled:true,queueDeliveryPolicy:"click-first"},
    {"cgptLongChatLoader.nextPromptQueues.v2":JSON.stringify(seed)},
    {realDefaultPanel:true,replyActive:false,fakeClock:true,now,persistLocalStorage:true,
      turns:[makeTurn("repeat-before-u","user","Before"),makeTurn("repeat-before-a","assistant","Answer before")]});
  page.composer.textContent="";
  runQueueIntervals(page);
  page.advanceTime(5200);runQueueIntervals(page);
  for(let n=1;n<=50;n++){
    assert.equal(page.sendButton.clickCount,n,"native attempt "+n);
    assert.equal(savedQueues(page)[route]?.items[0]?.repeatRemaining||0,50-n,"remaining after "+n);
    page.main.append(makeTurn("repeat-user-"+n,"user","Repeat 50 QA"));
    page.advanceTime(6000);runQueueIntervals(page);
    assert.equal(page.sendButton.clickCount,n,"no send before fresh reply "+n);
    page.main.append(makeTurn("repeat-assistant-"+n,"assistant","Reply "+n));
    runQueueIntervals(page);
    page.advanceTime(5200);runQueueIntervals(page);
    assert.equal(page.sendButton.clickCount,n,"no send before post-reply delay "+n);
    page.advanceTime(5600);runQueueIntervals(page);
  }
  page.advanceTime(60_000);runQueueIntervals(page);
  assert.equal(page.sendButton.clickCount,50,"no execution 51");
  assert.equal(savedQueues(page)[route]?.items.length||0,0);
});


test("native edit acquisition owns journal until verification and composer fill complete", async () => {
  const start = contentScript.indexOf("  async function beginNativeEdit(");
  const end = contentScript.indexOf("  function persistNativeEdit(", start);
  assert.ok(start >= 0 && end > start);
  let unblockVerification, verificationEntered;
  const entered = new Promise(resolve => { verificationEntered = resolve; });
  const verified = new Promise(resolve => { unblockVerification = resolve; });
  const editor = {querySelector: () => null, raw: "personal draft"};
  const item = {id: "queued", prompt: "queued prompt", repeatRemaining: 2};
  let journal = null;
  const ctx = vm.createContext({
    nativeEditAcquiring: false, inlineEdit: null, editRecoveryFlight: false,
    editJournal: () => journal, saveEditJournal: j => {journal = j; return true;},
    inlineItemSafe: () => true, requestedCapture: false, plainCaptureFlight: false,
    composerModesFlight: false, imageCaptureFlight: false,
    findComposer: () => editor, currentRouteKey: () => "route",
    readNextPromptQueueState: () => ({items: [item], userPaused: false}),
    nativeDraftRestoreEligible: () => true, inlineReceiptPending: () => false,
    clickFirstDirectFlight: false, backgroundClaimFlight: false,
    nativeCaptureRaw: e => e.raw, editableBoostItem: () => false,
    controllerToken: "test", acquireNativeEditPause: async () => true,
    verifyEditPause: async () => {verificationEntered(); return verified;},
    setExactNativeDraft: (e, text) => {e.raw = text; return true;},
    mountInlineQueue: () => {}, inlineNotice: () => {}, uiText: (_, en) => en
  });
  vm.runInContext(contentScript.slice(start, end), ctx);
  const opened = ctx.beginNativeEdit(item, 0);
  await entered;
  // This is the deterministic scheduling gap in which maybeRecoverNativeEdit
  // would otherwise classify the untouched draft as an abandoned transaction.
  const heldDuringVerification = ctx.nativeEditAcquiring;
  unblockVerification(true);
  await opened;
  assert.equal(heldDuringVerification, true, "recovery must not run between acquisition and verification");
  assert.equal(ctx.nativeEditAcquiring, false, "lock released after opening");
  assert.equal(ctx.inlineEdit.editor, editor);
  assert.equal(editor.raw, "queued prompt");
  assert.equal(journal.item.id, item.id);
});

test("transient lock watchdog times out one stuck owner, not a fresh operation",()=>{
 const source=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","content.js"),"utf8");
 const begin=source.indexOf("  function expiredTransientLock("),end=source.indexOf("  function stopStalledAutomation(",begin);
 const expired=vm.runInNewContext(source.slice(begin,end)+String.fromCharCode(10)+"expiredTransientLock");
 const ages=new Map(),old={},fresh={};
 assert.equal(expired([["capture",old,5000]],ages,1000),"");
 assert.equal(expired([["capture",old,5000]],ages,5999),"");
 assert.equal(expired([["capture",old,5000]],ages,6000),"capture");
 assert.equal(expired([["capture",fresh,5000]],ages,6001),"");
 assert.equal(expired([["capture",false,5000]],ages,7000),"");
 assert.equal(ages.size,0);
});
