'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const manifest=JSON.parse(read('manifest.json'));

test('MV3 manifest keeps the reviewed ChatGPT-only runtime and least required permissions',()=>{
 assert.equal(manifest.manifest_version,3);
 assert.deepEqual(new Set(manifest.permissions),new Set(['storage','activeTab','scripting','alarms']));
 assert.deepEqual(new Set(manifest.host_permissions),new Set(['https://chatgpt.com/*','https://chat.openai.com/*']));
 const main=manifest.content_scripts.find(x=>x.js?.includes('mainWorld.js'));
 assert.ok(main);assert.equal(main.world,'MAIN');assert.equal(main.run_at,'document_start');
 assert.ok(manifest.web_accessible_resources.some(x=>x.resources.includes('mainWorld.js')));
 assert.ok(!manifest.permissions.includes('clipboardWrite'));
 assert.ok(!manifest.permissions.includes('cookies'));
 assert.ok(!manifest.permissions.includes('webRequest'));
});

test('long-chat GET optimizer and hash-only receipt recovery remain enabled without POST observation',()=>{
 const content=read('content.js'),page=read('mainWorld.js'),background=read('background.js');
 assert.match(content,/apiTrimEnabled:\s*!0/);
 assert.match(page,/apiTrimEnabled:\s*true/);
 assert.match(page,/responseCache\s*=\s*new Map\(/);
 assert.match(content,/function verifyProviderConversationReceipt\(/);
 assert.match(content,/function syncPendingReceiptIntent\(/);
 assert.match(content,/safeReceiptRefresh:\s*pending\.length\s*>\s*0/);
 assert.match(background,/chrome\.tabs\.reload\(fresh\.id/);
 assert.doesNotMatch(page,/nativeSubmitBody|observeNativeConversationSubmit|userReceiptFromNativeFrame/);
 const start=page.indexOf('if (isConversationMutation(requestUrl, requestMethod))');
 const end=page.indexOf('if (!isConversationGet(requestUrl, requestMethod))',start);
 const mutation=page.slice(start,end);
 assert.match(mutation,/return originalFetch\.call\(this, input, init\)/);
 assert.doesNotMatch(mutation,/\.clone\(|response\.body|request\.body/);
});

test('OSS popup exposes only the queue switch and native after-reply timing controls',()=>{
 const html=read('popup.html'),js=read('popup.js'),help=read('feature-help.js');
 assert.match(html,/id="nextPromptQueueEnabled"/);
 assert.match(html,/id="v19Duration"/);
 assert.match(html,/id="v19Apply"/);
 assert.match(html,/id="languageMode"/);
 assert.doesNotMatch(html,/advanced|metrics|diagnostics|queueBusyEnter/i);
 assert.doesNotMatch(js,/queueBusyEnter|languageModeLabel|\.advanced/);
 assert.match(js,/languageMode/);
 assert.doesNotMatch(help,/queueBusyEnter|\.advanced/);
});

test('deterministic OSS ZIP contains the exact allowlist and no private development material',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chatautorun-oss-build-'));
 const zip=path.join(dir,'release.zip');
 try{
  const result=spawnSync('python3',['tools/build_oss.py','--output',zip],{cwd:root,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
  const script=[
   'import json,sys,zipfile',
   'path,manifest_path=sys.argv[1:]',
   'manifest=json.load(open(manifest_path))',
   'with zipfile.ZipFile(path) as z:',
   ' assert z.testzip() is None',
   ' names=set(z.namelist())',
   " required={'manifest.json','background.js','content.js','content.css','feature-help.js','mainWorld.js','composerQueueGuard.js','security-guard.js','popup.html','popup.js','LICENSE','THIRD_PARTY_NOTICES.md','PRIVACY.md','SECURITY.md','icons/icon16.png','icons/icon32.png','icons/icon48.png','icons/icon128.png'}",
   ' assert names==required,(names-required,required-names)',
   ' assert len(names)==18',
   " assert not any(x.startswith(('tests/','docs/','dist/','account/')) for x in names)",
   " assert all(not x.endswith(('.py','.log','.map','.pem','.key')) for x in names)",
   " assert json.loads(z.read('manifest.json'))==manifest",
   " print('OSS_EXACT_ALLOWLIST_PASS')"
  ].join('\n');
  const verify=spawnSync('python3',['-c',script,zip,path.join(root,'manifest.json')],{encoding:'utf8'});
  assert.equal(verify.status,0,verify.stderr||verify.stdout);
  assert.match(verify.stdout,/OSS_EXACT_ALLOWLIST_PASS/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
