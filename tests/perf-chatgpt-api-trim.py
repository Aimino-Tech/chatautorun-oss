# Synthetic, isolated-browser performance research; NO real ChatGPT account or conversations.
# This research file is excluded from ChatAutoRun's Chrome Web Store ZIP.
from playwright.sync_api import sync_playwright
import json,subprocess,ssl,http.server,threading,tempfile,pathlib,sys
repo=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(repo/'tests'))
from browser_queue_e2e import PORT,HOST,Handler
now=1794490000
mapping={}
prev=None
for i in range(500):
 key='node-'+str(i)
 mapping[key]={'id':key,'parent':prev,'children':[],'message':{'id':key,'author':{'role':'user' if i%2==0 else 'assistant'},'status':'finished_successfully','end_turn':True,'create_time':now-1000+i,'content':{'content_type':'text','parts':['Benchmark old message '+str(i)+' '+('Long historical context. '*130)]}}}
 if prev: mapping[prev]['children'].append(key)
 prev=key
DATA={'mapping':mapping,'current_node':prev,'root':'node-0','title':'Synthetic benchmark'}
with tempfile.TemporaryDirectory(prefix='tr-net-bench-') as tmp:
 p=pathlib.Path(tmp)
 subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(p/'key.pem'),'-out',str(p/'cert.pem'),'-days','1','-subj','/CN=chatgpt.com'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
 server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
 tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(p/'cert.pem'),str(p/'key.pem'));server.socket=tls.wrap_socket(server.socket,server_side=True)
 threading.Thread(target=server.serve_forever,daemon=True).start()
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(__import__('os').environ.get('CHROMIUM_BIN','/home/tamnguyen/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome')),headless=True,args=['--no-sandbox','--host-resolver-rules=MAP chatgpt.com 127.0.0.1','--ignore-certificate-errors'])
   context=browser.new_context(ignore_https_errors=True)
   context.add_init_script(path=str(repo/'mainWorld.js'))
   context.route('**/backend-api/conversation/benchmark*',lambda rt:rt.fulfill(status=200,content_type='application/json',body=json.dumps(DATA)))
   pg=context.new_page();pg.goto(HOST,wait_until='domcontentloaded')
   result=pg.evaluate('''async()=>{const url='/backend-api/conversation/benchmark';const t=performance.now();const body=await (await fetch(url)).json();const stats=JSON.parse(document.documentElement.getAttribute('data-cgpt-lb-api-stats')||'{}');return {elapsedMs:Math.round(performance.now()-t),mappingNodes:Object.keys(body.mapping||{}).length,currentNode:body.current_node,trimmed:stats.trimmed,kept:stats.keptMappingNodes,originalChars:stats.originalChars,trimmedChars:stats.trimmedChars,mainWorld:document.documentElement.getAttribute('data-cgpt-lb-main-version')}}''')
   print('COMPLETED_GET',json.dumps(result),flush=True)
   assert result['mainWorld']=='1.5.3'
   assert result['trimmed'] and result['mappingNodes']<100
   pg.evaluate('''()=>window.dispatchEvent(new CustomEvent('cgpt-lb-active-state',{detail:JSON.stringify({active:true,reason:'stop-control',ttlMs:90_000,timestamp:Date.now(),pageUrl:location.href})}))''')
   result2=pg.evaluate('''async()=>{const t=performance.now();const body=await(await fetch('/backend-api/conversation/benchmark')).json();return{elapsedMs:Math.round(performance.now()-t),mappingNodes:Object.keys(body.mapping||{}).length,bypassUntil:document.documentElement.getAttribute('data-cgpt-lb-live-trim-bypass-until'),bypassReason:document.documentElement.getAttribute('data-cgpt-lb-live-trim-bypass-reason')}}''')
   print('ACTIVE_GET',json.dumps(result2),flush=True)
   assert result2['mappingNodes']==500
   browser.close()
 finally:server.shutdown();server.server_close()
