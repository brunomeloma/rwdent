"""Inventory rendered controls; no destructive clicks or external requests.
Run only with synthetic fixture. This is link-handler/UI validation, not a proof
that every business action is correct; domain tests exercise mutations separately.
"""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import threading,os,json,pathlib
root=pathlib.Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text() and (root/'rw-fixture-db.js').is_file()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
inventory=[]
js="""(screen)=>{
 const all=[...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button]')];
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
 const control=e=>({tag:e.tagName.toLowerCase(),id:e.id||'',label:(e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText||e.textContent||e.getAttribute('placeholder')||e.getAttribute('name')||'').trim().slice(0,180),type:e.getAttribute('type')||'',handler:e.getAttribute('onclick')||e.getAttribute('onchange')||e.getAttribute('onsubmit')||'',disabled:!!e.disabled,bounds:[Math.round(e.getBoundingClientRect().width),Math.round(e.getBoundingClientRect().height)]});
 const refs=[];const missing=[];const syntax=[];const keywords=new Set(['if','for','while','return','switch','function','catch','else','typeof']);
 for(const e of document.querySelectorAll('*')){
   for(const a of e.attributes)if(a.name.startsWith('on')&&a.value){
     try{new Function('event',a.value);}catch(err){syntax.push({event:a.name,code:a.value.slice(0,160),error:String(err)});}
     for(const m of a.value.matchAll(/(?:^|[;{}]|\)\s*)\s*([A-Za-z_$][\w$]*)\s*\(/g)){
       const name=m[1];if(keywords.has(name))continue;
       try{if(eval('typeof '+name)==='undefined')missing.push({name,event:a.name,code:a.value.slice(0,160)});else refs.push(name);}catch{}
     }
   }
 }
 const unique=v=>[...new Map(v.map(x=>[JSON.stringify(x),x])).values()];
 const ids=[...document.querySelectorAll('[id]')].map(e=>e.id).filter(Boolean),duplicates=[...new Set(ids.filter((id,i)=>ids.indexOf(id)!==i))];
 return {screen,width:innerWidth,pageWidth:document.documentElement.scrollWidth,controls:all.filter(visible).map(control),missing:unique(missing),syntax:unique(syntax),duplicates,handlerRefs:[...new Set(refs)]};
}"""
with sync_playwright() as pw:
 for dims in [(1440,1000),(390,844)]:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
  ctx=b.new_context(viewport={'width':dims[0],'height':dims[1]},service_workers='block')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
  p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('dialog',lambda d:d.dismiss())
  p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
  p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
  p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
  p.evaluate('_finVerificado=true')
  def scan(name):
   p.wait_for_timeout(120)
   result=p.evaluate(js,name);result['viewport']=dims;inventory.append(result)
  for tab in ['home','lista','calendario','agendar','pacientes','profissionais','configuracoes','financeiro','vendas_fin','venda_rapida','estoque_fin','materiais_fin','procedimentos_fin','resgate','captacao','lista_espera']:
   p.evaluate(f"switchTab('{tab}')");p.wait_for_selector('#tab-'+tab,state='visible');scan(tab)
  p.evaluate("switchTab('venda_rapida')")
  for sub in ['aparelhos','clareamento','vr','alinhador']:
   p.evaluate(f"vendasSubTab('{sub}')");scan('vendas/'+sub)
  p.evaluate("_isRhaizaClinic=true;switchTab('invisalign_apresentacao')");scan('apresentacao_exclusiva_fixture')
  p.evaluate("switchTab('pacientes');selectPatient(1)")
  for sub in ['info','anamnese','historico','odonto','plano','orcamentos','procs','financeiro','termo','galeria','timeline']:
   p.evaluate(f"renderPatientDetail('{sub}')");scan('paciente/'+sub)
  p.evaluate("renderPatientDetail('odonto');pacOdontoQuadrante('1');pacOdontoAbrirDente(16)");scan('paciente/odontograma_dente')
  p.evaluate("pacFecharDente();_siteAdminAllowed=true;switchTab('admin')");scan('admin_fixture')
  # Legacy is not offered in navigation; inspect its rendered controls only in fixture.
  p.evaluate("switchTab('home');document.getElementById('tab-home').style.display='none';document.getElementById('tab-odontograma').style.display='block';renderOdontogramaTab();onOdontoPacChange(1)")
  p.wait_for_selector('#odonto-main',state='visible');scan('odontograma_legado_somente_leitura_fixture')
  p.evaluate("switchTab('home')");assert not p.locator('#tab-odontograma').is_visible()

  print('SCREEN INVENTORY',dims,len([x for x in inventory if x['viewport']==dims]),'DOM errors',errs,flush=True)
  for v in inventory[-35:]:
   if v['syntax'] or v['missing'] or v['duplicates'] or v['pageWidth']>dims[0]+1:print('CHECK',v['screen'],v['pageWidth'],v['syntax'][:3],v['missing'][:3],v['duplicates'][:8],flush=True)
  assert not errs,errs
  ctx.close();b.close()
pathlib.Path(os.environ.get('RW_CONTROL_INVENTORY_OUT','/tmp/rwdent-control-inventory.json')).write_text(json.dumps(inventory,ensure_ascii=False,indent=2))
print('Visible controls across measured states:',sum(len(x['controls']) for x in inventory),flush=True)
print('Unique handler names:',len(set(y for x in inventory for y in x['handlerRefs'])),flush=True)
