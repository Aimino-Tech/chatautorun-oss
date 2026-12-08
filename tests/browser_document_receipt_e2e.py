"""Document cards with separate type labels, truncated names and exact title evidence."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,hashlib
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_v19_controller,assert_equal,assert_packaged_version
from browser_image_queue_e2e import FIXTURE,state,wait_items,wait_clean

def exercise(ctx,w,name,wrong=False,generic=False,renamed=False,delayed=False,opaque=False,thumbnail=False):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/doc-receipt-"+name.split('.')[-1]+("-wrong" if wrong else "")+("-generic" if generic else "")+("-renamed" if renamed else "")+("-delayed" if delayed else "")+("-opaque" if opaque else "")+("-thumbnail" if thumbnail else ""));wait_v19_controller(page);page.locator("#tr-native-capture").wait_for();page.evaluate(FIXTURE)
 page.evaluate("opts=>{window.documentCardReceipt=true;window.wrongDocumentReceipt=opts[0];window.genericDocumentCard=opts[1];window.renamedDocumentReceipt=opts[2];window.delayedDocumentReceipt=opts[3];window.opaqueDocumentReceipt=opts[4];window.pdfThumbnailPreview=opts[5]}",[wrong,generic,renamed,delayed,opaque,thumbnail])
 data=b"document receipt fixture";(w/name).write_bytes(data)
 page.locator("#upload-image-input").set_input_files(str(w/name))
 editor=page.locator("#prompt-textarea");editor.fill("/queue can you read this file");editor.press("Enter") if not thumbnail else page.locator("#tr-native-capture").click();wait_items(page,1);wait_clean(page)
 page.evaluate("finishGeneration()")
 page.wait_for_function("window.fixtureImages[0]?.hashes?.length===1",timeout=30000)
 assert_equal(page.evaluate("window.fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"exact file bytes sent")
 if wrong:
  page.wait_for_timeout(3500)
  assert_equal(len(state(page)),1,"wrong filename cannot confirm delivery")
  assert_equal(bool(state(page)[0]["sendPendingAt"]),True,"uncertain receipt stays protected")
 else:
  wait_items(page,0)
  assert_equal(page.locator(".tr-v19-row").count(),0,"confirmed document disappears from queue")
  page.reload();wait_v19_controller(page);wait_items(page,0)
  assert_equal(page.evaluate("window.sentMessages.length"),0,"no replay after reload")
 assert_equal(page.evaluate("window.fixtureImages?.length||0"),1 if wrong else 0,"no duplicate submission")
 page.close()

def run(group="opaque"):
 with tempfile.TemporaryDirectory(prefix="sb11-doc-receipt-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     assert_packaged_version(ctx)
     if group=="opaque":
       exercise(ctx,w,"asvin_partner_long_document.pdf",generic=True,opaque=True,thumbnail=True)
       exercise(ctx,w,"Aimino Test Speech Findings 1 (1).pdf",generic=True,renamed=True,opaque=True)
       exercise(ctx,w,"Aimino Test Speech Findings 1 (1).docx",generic=True,opaque=True)
       exercise(ctx,w,"Aimino Test Speech Findings 1 (1).pdf",wrong=True,generic=True,opaque=True)
     elif group=="named":
       exercise(ctx,w,"SB11_OSS_Base_und_MCP_Roadmap.pdf")
       exercise(ctx,w,"Long_document_filename.docx")
       exercise(ctx,w,"Long_document_filename.docx",True)
       exercise(ctx,w,"SB11_OSS_Base_und_MCP_Roadmap.pdf",generic=True,renamed=True)
     elif group=="generic":
       exercise(ctx,w,"Long_document_filename.docx",generic=True)
       exercise(ctx,w,"Long_document_filename.docx",wrong=True,generic=True)
       exercise(ctx,w,"SB11_OSS_Base_und_MCP_Roadmap.pdf",generic=True,renamed=True,delayed=True)
     else:raise ValueError(group)
     print("DOCUMENT_RECEIPT_"+group.upper()+"_ALL_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
