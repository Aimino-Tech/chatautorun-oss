#!/usr/bin/env python3
"""Offline ChatAutoRun publisher-page and exact Chrome Store artifact consistency gate.

No network connections or user browser sessions. Uses isolated Playwright Chrome.
"""
from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
import json,re,os

ROOT=Path(__file__).resolve().parents[1]
SITE=ROOT/'docs'/'publisher-site'
VERSION=json.loads((ROOT/'manifest.json').read_text())['version']
PKG=ROOT/'dist'/f'turnrelay-chrome-v{VERSION}.zip'

class Audit(HTMLParser):
 def __init__(self):
  super().__init__();self.scripts=[];self.links=[];self.headings=[];self.languages=[];self.ids=[];self.css=[]
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='script':self.scripts.append(a)
  if tag=='link':self.css.append(a)
  if tag=='a':self.links.append(a)
  if tag in ('h1','h2'):self.headings.append(tag)
  if tag=='section' and a.get('lang'):self.languages.append(a['lang'])
  if 'id' in a:self.ids.append(a['id'])

with ZipFile(PKG) as z:
 assert z.testzip() is None
 manifest=json.loads(z.read('manifest.json'))
 assert 'clipboardWrite' not in manifest['permissions']
 assert manifest['version']==VERSION
 code=z.read('content.js').decode()
 for key in ['apiTrimEnabled','safeNetworkMode','maintenanceEnabled','autoCollapseLoadedMessages','cssContainmentEnabled']:
  assert re.search(re.escape(key)+r'\s*:\s*true',code),key
 for key in ['mathCopyEnabled','mathCopyAutoOnCopy','mathCopyShowSelectionButton','mathCopyPreferPngFallback']:
  assert key+': false' in code
 print('PASS_PRIVACY_MATCHES_EXACT_STORE_PERMISSIONS_AND_DEFAULTS',flush=True)

for filename in ('privacy.html','support.html'):
 path=SITE/filename
 src=path.read_text()
 auditor=Audit();auditor.feed(src)
 assert len(auditor.headings)>2 and auditor.headings[0]=='h1'
 assert set(auditor.languages)=={'en','de'},(filename,auditor.languages)
 assert set(['en','de']) <= set(auditor.ids)
 assert not auditor.scripts,(filename,auditor.scripts)
 assert any(x.get('href')=='site.css' for x in auditor.css)
 assert all(not x.get('href','').startswith('http') for x in auditor.css)
 for item in auditor.links:
  ref=item.get('href','')
  if ref.startswith('http'):assert ref.startswith(('https://aimino.de/','https://chatgpt.com/')),ref
  if ref.startswith(('support.html','privacy.html','site.css')):assert (SITE/ref).is_file(),ref
  if ref.startswith('mailto:'):assert ref.startswith('mailto:hello@aimino.de')
 assert 'ChatAutoRun' in src and 'ChatGPT' in src
 print('PASS_BILINGUAL_A11Y_LINKS_NO_SCRIPTS',filename,flush=True)

with sync_playwright() as pw:
 # Headless is the portable CI default. Local X11 QA may opt into visible
 # Chromium when a GPU/Chrome screenshot backend fails with captureScreenshot.
 browser=pw.chromium.launch(
  executable_path=os.environ.get('CHROMIUM_BIN') or None,
  headless=os.environ.get('AIMINO_PUBLISHER_HEADFUL')!='1',
  args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 try:
  for filename in ('privacy.html','support.html'):
   for width,height,dark in [(320,720,False),(390,780,True),(1024,900,False)]:
    ctx=browser.new_context(viewport={'width':width,'height':height},color_scheme='dark' if dark else 'light')
    pg=ctx.new_page();pg.goto((SITE/filename).as_uri(),wait_until='load')
    metrics=pg.evaluate('''()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
      headings:[...document.querySelectorAll('h1')].map(x=>x.innerText),sections:document.querySelectorAll('main section[lang]').length,
      background:getComputedStyle(document.querySelector('.policy')).backgroundColor,
      font:getComputedStyle(document.body).fontFamily})''')
    assert metrics['scrollWidth']<=width+1,(filename,width,dark,metrics)
    assert metrics['sections']==2,(filename,width,metrics)
    assert metrics['background'].startswith('rgb'),metrics
    assert pg.locator('a[href*="privacy.html"]').count()>0 or filename=='privacy.html'
    if filename=='privacy.html' and width==390 and dark:
     pg.screenshot(path=str(ROOT/'docs/qa/publisher-privacy-dark-synthetic.png'),full_page=True)
    if filename=='support.html' and width==1024:
     pg.screenshot(path=str(ROOT/'docs/qa/publisher-help-light-synthetic.png'),full_page=True)
    print('PASS_LAYOUT',filename,'width',width,'theme','dark' if dark else 'light',flush=True)
    ctx.close()
 finally:browser.close()
print('PUBLISHER_SITE_RELEASE_GATE_PASS',flush=True)
