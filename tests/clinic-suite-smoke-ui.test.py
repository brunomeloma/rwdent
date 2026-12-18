from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading,os,pathlib
from functools import partial
root=os.environ['RWDENT_ODONTO_FIXTURE_ROOT']
assert 'fixture.invalid' in (pathlib.Path(root)/'app.html').read_text() and (pathlib.Path(root)/'rw-fixture-db.js').is_file(), 'Exclusivamente dados fictícios'
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 for dims in [(1440,1000),(390,844)]:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
  ctx=b.new_context(viewport={'width':dims[0],'height':dims[1]},device_scale_factor=1,service_workers='block')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) and '/api/' not in r.request.url else r.abort())
  p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('dialog',lambda d:d.dismiss())
  p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
  p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
  p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
  # The PIN is simulated only in this fixture; production auth remains unchanged.
  p.evaluate('_finVerificado=true')
  for tab in ['home','lista','calendario','agendar','pacientes','profissionais','configuracoes','financeiro','vendas_fin','venda_rapida','estoque_fin','materiais_fin','procedimentos_fin','resgate','captacao','lista_espera']:
   p.evaluate(f"switchTab('{tab}')");p.wait_for_timeout(160)
   assert p.locator('#tab-'+tab).is_visible(),tab
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(dims,tab,p.evaluate('document.documentElement.scrollWidth'))
  p.evaluate("switchTab('pacientes');selectPatient(1)")
  for tab in ['info','historico','odonto','plano','orcamentos','procs','financeiro','galeria','timeline']:
   p.evaluate(f"renderPatientDetail('{tab}')");p.wait_for_timeout(150)
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(dims,'paciente '+tab,p.evaluate('document.documentElement.scrollWidth'))
  print('DOM errors',dims,errs,flush=True)
  assert not errs,errs
  assert p.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
  print('PASS navigation and untouched fixed prices/stock',dims,flush=True)
  ctx.close()
  b.close()
