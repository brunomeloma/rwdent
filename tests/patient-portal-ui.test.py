"""Local synthetic portal smoke test. No real cookies, accounts, or API."""
import os, threading
from datetime import datetime, timezone, timedelta
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
code='A'*43
snapshot={'clinica':'Clínica fictícia','paciente':'Ana','secoes':{'consultas':[{'data':'2026-12-19','hora':'09:00','confirmada':True}],'orcamentos':[{'data':'2026-12-18','total':749.18,'itens':[{'nome':'<strong>Texto fictício</strong>','quantidade':1}]}],'termos':[{'data':'2026-12-18','texto':'Termo fictício'}],'pagamentos':[{'data':'2026-12-18','valor':38.17,'forma':'Pix'}]}}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block');page=ctx.new_page()
 state={'used':False,'active':False}
 def route(r):
  if r.request.url==base+'/api/portal-paciente':
   assert r.request.method=='POST' and r.request.headers['x-rwdent-portal']=='1'
   data=r.request.post_data_json
   if data['action']=='redeem' and data.get('code')==code and not state['used']:state.update(used=True,active=True)
   elif data['action']=='logout':
    state['active']=False;r.fulfill(status=200,json={'ok':True});return
   elif data['action']!='read' or not state['active']:
    r.fulfill(status=401,json={'error':'Acesso inválido, expirado ou já utilizado.'});return
   r.fulfill(status=200,json={'snapshot':snapshot,'expiresAt':(datetime.now(timezone.utc)+timedelta(minutes=10)).isoformat()})
  elif r.request.url.startswith(base+'/'):r.continue_()
  else:r.abort()
 ctx.route('**/*',route)
 page.goto(base+'/portal-paciente.html')
 assert not page.get_by_text('Clínica fictícia · Ana').is_visible()
 page.locator('#rwp-code').fill(code);page.get_by_role('button',name='Acessar').click()
 page.get_by_text('Clínica fictícia · Ana').wait_for()
 assert page.get_by_text('<strong>Texto fictício</strong>',exact=True).is_visible()
 assert page.locator('#rwp-data strong').filter(has_text='Texto fictício').count()==0
 assert page.get_by_text('R$ 749,18',exact=False).is_visible()
 assert page.get_by_text('R$ 38,17',exact=False).is_visible()
 page.get_by_text('Termo · 18/12/2026').click()
 assert page.get_by_text('Termo fictício',exact=True).is_visible()
 for w in [320,390,1440]:
  page.set_viewport_size({'width':w,'height':844})
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert page.evaluate('localStorage.length===0&&sessionStorage.length===0&&location.search===""&&location.hash===""')
 page.get_by_role('button',name='Encerrar acesso').click();page.get_by_text('Acesso encerrado.').wait_for()
 assert page.locator('#rwp-data').inner_text()==''
 page.locator('#rwp-code').fill(code);page.get_by_role('button',name='Acessar').click();page.get_by_text('Acesso inválido, expirado ou já utilizado.').wait_for()
 assert not page.get_by_text('Clínica fictícia · Ana').is_visible()
 print('PASS portal com código fictício único, 3 larguras, saída e sem persistência local')
 b.close()
srv.shutdown()
