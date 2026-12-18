"""Checks rendered public/static routes in an isolated copy, not real credentials/traffic."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import os,threading
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 for dims in [(1440,1000),(390,844)]:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
  ctx=b.new_context(viewport={'width':dims[0],'height':dims[1]},service_workers='block')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
  p=ctx.new_page()
  for route in ['index.html','landing.html','comercial.html','rhaiza.html','termos.html','privacidade.html','painel-tv.html','anamnese.html','admin.html']:
   errors=[]
   listener=lambda e:errors.append(str(e))
   p.on('pageerror',listener)
   res=p.goto(base+'/'+route,wait_until='domcontentloaded');p.wait_for_timeout(100)
   assert res and res.status==200,route
   overflow=p.evaluate('document.documentElement.scrollWidth>innerWidth+1')
   # Authenticated standalone forms have no real authorization in this fixture;
   # do not mistake an intentionally denied access flow for a successful login.
   print(dims,route,'overflow',overflow,'JS errors',errors,flush=True)
   p.remove_listener('pageerror',listener)
  ctx.close();b.close()
