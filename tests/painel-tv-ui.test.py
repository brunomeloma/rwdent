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
  p.locator('button',has_text='Painel de chamadas da TV').click()
  d=p.locator('#rw-painel-equipe');d.wait_for(state='visible')
  p.locator('#rwtv-add button[type=submit]').wait_for(state='visible')
  p.wait_for_function("!document.querySelector('#rwtv-add button[type=submit]').disabled")
  p.locator('#rwtv-add button[type=submit]').click()
  p.wait_for_function("document.querySelector('#rwtv-fila').textContent.includes('Senha 001')")
  p.locator('#rwtv-chamar').click()
  p.wait_for_function("document.querySelector('#rwtv-chamada').textContent.includes('Senha 001')")
  p.locator('#rwtv-repetir').click()
  p.wait_for_timeout(250)
  p.locator('#rwtv-limpar').click()
  p.wait_for_function("document.querySelector('#rwtv-chamada').textContent.includes('Nenhuma chamada')")
  p.locator('#rwtv-parear').evaluate("e=>e.closest('details').open=true")
  p.locator('#rwtv-parear').click()
  p.wait_for_function("document.querySelector('#rwtv-chave').value.length===64")
  p.locator('#rwtv-revogar').click()
  p.wait_for_function("document.querySelector('#rwtv-chave').value==='';")
  assert p.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
  assert not errs,errs
  print('PASS TV operador: fila, chamada, repetição, pareamento, revogação e valores intactos',dims,flush=True)
  ctx.close();b.close()
