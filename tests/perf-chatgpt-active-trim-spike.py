# Synthetic, isolated-browser performance research; NO real ChatGPT account or conversations.
# This research file is excluded from ChatAutoRun's Chrome Web Store ZIP.
from playwright.sync_api import sync_playwright
from tempfile import TemporaryDirectory
from pathlib import Path
import json,subprocess,ssl,http.server,threading,sys
repo=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(repo/'tests'))
from browser_queue_e2e import HOST,PORT,Handler
nodes={}
prev=None
for i in range(500):
 key='node-'+str(i)
 role='user' if i%2==0 else 'assistant'
 active=i==499
 status='in_progress' if active else 'finished_successfully'
 nodes[key]={'id':key,'parent':prev,'children':[],'message':{'id':key,'author':{'role':role},'status':status,'end_turn':not active,'create_time':1794490000-1000+i,'content':{'content_type':'text','parts':['Active reply test '+str(i)+' '+('Historic content. '*120)]}}}
 if prev:nodes[prev]['children'].append(key)
 prev=key
body={'mapping':nodes,'current_node':prev,'root':'node-0'}
source=(repo/'mainWorld.js').read_text()
experimental=source.replace('if (isLiveTrimBypassActive()) {','if (false && isLiveTrimBypassActive()) {')
old='if (stats.activeGeneration || stats.effectiveCurrentNodeChanged || stats.thinkingOrReasoningActive) {'
assert experimental.count(old)==1
experimental=experimental.replace(old,'if (false && (stats.activeGeneration || stats.effectiveCurrentNodeChanged || stats.thinkingOrReasoningActive)) {')
with TemporaryDirectory(prefix='tr-active-experiment-') as tmp:
 p=Path(tmp)
 subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(p/'key.pem'),'-out',str(p/'cert.pem'),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
 tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(p/'cert.pem'),str(p/'key.pem'));server.socket=tls.wrap_socket(server.socket,server_side=True)
 threading.Thread(target=server.serve_forever,daemon=True).start()
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(__import__('os').environ.get('CHROMIUM_BIN','/home/tamnguyen/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome')),headless=True,args=['--no-sandbox','--host-resolver-rules=MAP chatgpt.com 127.0.0.1','--ignore-certificate-errors'])
   for mode,script in [('production_safe_bypass',source),('isolated_experimental_trim',experimental)]:
    context=browser.new_context(ignore_https_errors=True)
    context.add_init_script(script=script)
    context.route('**/backend-api/conversation/benchmark*',lambda r:r.fulfill(status=200,content_type='application/json',body=json.dumps(body)))
    page=context.new_page();page.goto(HOST,wait_until='domcontentloaded')
    page.evaluate('''()=>window.dispatchEvent(new CustomEvent('cgpt-lb-active-state',{detail:JSON.stringify({active:true,reason:'streaming',ttlMs:90_000,pageUrl:location.href})}))''')
    a=page.evaluate('''async()=>{let start=performance.now();const d=await (await fetch('/backend-api/conversation/benchmark')).json();const m=d.mapping;const current=m[d.current_node];const values=Object.values(m);const active=values.filter(n=>n.message?.status==='in_progress');return {elapsedMs:Math.round(performance.now()-start),keptNodes:values.length,activeNodes:active.length,activeInMapping:!!m['node-499'],currentNode:d.current_node,currentRole:current?.message?.author?.role,activeStatus:m['node-499']?.message?.status,activeContentLength:m['node-499']?.message?.content?.parts?.[0]?.length,chars:JSON.stringify(d).length,allParentReferencesValid:values.every(n=>!n.parent||!!m[n.parent]),allChildrenReferencesValid:values.every(n=>(n.children||[]).every(id=>!!m[id]))}}''')
    print(mode,json.dumps(a),flush=True)
    if mode.endswith('experimental_trim'):
     assert a['keptNodes']<100 and a['activeInMapping'] and a['currentNode']=='node-499' and a['allParentReferencesValid'] and a['allChildrenReferencesValid']
    else:assert a['keptNodes']==500
    context.close()
   browser.close()
 finally:server.shutdown();server.server_close()
