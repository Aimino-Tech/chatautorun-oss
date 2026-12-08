const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const background = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');

function harness({active = false, failOnce = false} = {}) {
  const callbacks = {};
  const scripts = [];
  let enabled = active;
  let failures = 0;
  const tabs = [
    {id: 10, url: 'https://chatgpt.com/c/open-before-install'},
    {id: 11, url: 'https://chat.openai.com/c/older-host'},
    {id: 12, url: 'https://example.com/private'}
  ];
  const chrome = {
    runtime: {
      getManifest: () => ({version:'1.8.20',host_permissions: ['https:'+'//chatgpt.com/*', 'https:'+'//chat.openai.com/*']}),
      onInstalled: {addListener(cb){callbacks.installed = cb;}},
      onStartup: {addListener(cb){callbacks.startup = cb;}},
      lastError: null
    },
    storage: { local: {
      get(_keys, cb){cb({cgptLongChatLoader: true});},
      set(){}
    }},
    tabs: {
      sendMessage(tabId, message, callback){
        scripts.push([tabId,'probe']);
        if(message.type!=='cgpt-bg-ui-ping')return callback();
        const version=enabled === true ? '1.8.20' :
          (typeof enabled==='string' ? enabled : '1.8.19');
        callback({ok: Boolean(enabled),version,composerGuard:enabled===true?13:0});
      },
      query(_query, callback){callback(tabs.slice(0,2));},
      get(id, callback){callback(tabs.find(tab => tab.id === id));},
      onActivated: {addListener(cb){callbacks.activated = cb;}}
    },
    scripting: {
      async executeScript({target, func, files, world}) {
        if (func) {scripts.push([target.tabId, 'probe']);return [{result: enabled}];}
        if (failOnce && failures++ === 0) throw new Error('temporary navigation');
        for (const file of files) scripts.push([target.tabId, file, world]);
        return [{result: true}];
      },
      async insertCSS({target, files}) {scripts.push([target.tabId, files[0]]);}
    }
  };
  vm.runInNewContext(background, {chrome, URL, console,
    setTimeout: (fn,ms) => {if(ms===1800)fn();return 1;},clearTimeout:()=>{}});
  return {callbacks, scripts, setEnabled(v){enabled=v;}, setTabStatus(id,status){tabs.find(tab=>tab.id===id).status=status;}};
}
async function tick() {for(let i=0;i<24;i++) await Promise.resolve();}

test('install/update initializes existing ChatGPT tabs without refresh and in security-first order', async () => {
  const h = harness();
  h.callbacks.installed();
  await tick();
  for (const id of [10,11]) assert.deepEqual(h.scripts.filter(x=>x[0]===id).map(x=>x[1]), [
    'probe','security-guard.js','mainWorld.js','composerQueueGuard.js','content.css','feature-help.js','content.js'
  ]);
  assert.equal(h.scripts.filter(x=>x[0]===12).length,0,'never inject outside allowed hosts');
});

test('startup skips already booted ChatGPT tabs', async () => {
  const h=harness({active:true});
  h.callbacks.startup(); await tick();
  assert.deepEqual(h.scripts.map(x=>x[1]), ['probe','probe']);
});

test('tab activation repairs a completed tab, but never races a loading document',async()=>{
  const h=harness();h.setTabStatus(10,'loading');
  h.callbacks.activated({tabId:10});await tick();
  assert.equal(h.scripts.filter(x=>x[0]===10).length,0);
  h.setTabStatus(10,'complete');h.callbacks.activated({tabId:10});await tick();
  assert.deepEqual(h.scripts.filter(x=>x[0]===10).map(x=>x[1]),[
    'probe','security-guard.js','mainWorld.js','composerQueueGuard.js','content.css','feature-help.js','content.js'
  ]);
});


test('a stale live controller from an old extension version is replaced',async()=>{
  const h=harness({active:'1.8.19'});
  h.callbacks.startup();await tick();
  for(const id of [10,11])
    assert.deepEqual(h.scripts.filter(x=>x[0]===id).map(x=>x[1]),
      ['probe','security-guard.js','mainWorld.js','composerQueueGuard.js','content.css','feature-help.js','content.js'],
      'old-version heartbeat must not prevent reinstalling current controller');
});
