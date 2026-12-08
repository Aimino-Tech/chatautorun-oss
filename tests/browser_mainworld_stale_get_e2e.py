"""Verify exact mainWorld code against delayed synthetic GETs (including A-B-A)."""
import json,pathlib,tempfile,ssl,http.server,threading,subprocess,os
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,CHROMIUM
ROOT=pathlib.Path(os.environ.get("CHATGPT_EXTENSION_ROOT",str(pathlib.Path(__file__).resolve().parents[1])))
def run():
    with tempfile.TemporaryDirectory(prefix="stale-get-") as tmp:
        w=pathlib.Path(tmp);cert=w/"cert.pem";key=w/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=CHROMIUM,headless=True,args=["--no-sandbox","--host-resolver-rules=MAP chatgpt.com 127.0.0.1","--ignore-certificate-errors"])
                ctx=browser.new_context(ignore_https_errors=True)
                # Stub only native transport. The real shipped wrapper, URL checks,
                # trim logic, response reconstruction and history patch run unchanged.
                ctx.add_init_script(script="""window.__pendingGet=[];window.fetch=(input,init)=>new Promise(resolve=>{window.__pendingGet.push(resolve);});"""+(ROOT/"mainWorld.js").read_text())
                pg=ctx.new_page();pg.goto(HOST)
                data={}
                for i in range(240):
                    id=f"node-{i}";data[id]={"id":id,"parent":f"node-{i-1}" if i else None,"children":[f"node-{i+1}"] if i<239 else [],"message":{"id":id,"author":{"role":"assistant" if i%2 else "user"},"status":"finished_successfully","end_turn":True,"create_time":1700000000+i,"content":{"content_type":"text","parts":["Synthetic code "+"x"*4096]}}}
                body=json.dumps({"mapping":data,"current_node":"node-239","root":"node-0","title":"Synthetic"})
                result=pg.evaluate("""async body=>{const url='/backend-api/conversation/test-queue';
                  const response=()=>new Response(body,{status:200,headers:{'content-type':'application/json'}});
                  const start=()=>fetch(url);
                  const counts=[];
                  let a=start();history.pushState({},'','/c/destination');window.__pendingGet.shift()(response());counts.push(Object.keys((await(await a).json()).mapping).length);
                  if(document.documentElement.hasAttribute('data-cgpt-lb-api-stats'))throw Error('stale trim stats');
                  history.pushState({},'','/c/test-queue');
                  a=start();history.pushState({},'','/c/destination');history.pushState({},'','/c/test-queue');window.__pendingGet.shift()(response());counts.push(Object.keys((await(await a).json()).mapping).length);
                  if(document.documentElement.hasAttribute('data-cgpt-lb-api-stats'))throw Error('ABA trim stats');
                  a=start();window.__pendingGet.shift()(response());const fresh=await(await a).json();counts.push(Object.keys(fresh.mapping).length);
                  if(!document.documentElement.hasAttribute('data-cgpt-lb-api-stats'))throw Error('positive control did not trim');
                  history.pushState({},'','/c/destination');history.pushState({},'','/c/test-queue');
                  a=start();const mutation=fetch('/backend-api/conversation',{method:'POST'});
                  window.__pendingGet.shift()(response());window.__pendingGet.shift()(new Response('{}',{status:200}));await mutation;
                  counts.push(Object.keys((await(await a).json()).mapping).length);
                  return counts; }""",body)
                assert result[0]==240 and result[1]==240 and result[2]<240 and result[3]==240,result
                print("STALE_GET_PASS",result,flush=True)
                ctx.close();browser.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
