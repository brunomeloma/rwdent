"""Real rendered responsive navigation test; fixture never touches real clinic."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import threading,os
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text() and (root/'rw-fixture-db.js').is_file()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 for width,height in [(1440,1000),(390,844),(320,700)]:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
  ctx=browser.new_context(viewport={'width':width,'height':height},service_workers='block')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
  p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
  p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
  p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
  p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
  p.evaluate('_finVerificado=true')
  price=p.locator('#app .rw-mobile-price')
  assert price.is_visible()==(width<=768)
  if width<=768:
   price.click()
   assert p.locator('#tab-procedimentos_fin').is_visible()
   assert p.locator('#tab-procedimentos_fin').inner_text().strip()
  p.evaluate("switchTab('pacientes');selectPatient(1)")
  p.wait_for_selector('.pac-tabs[data-rw-quick-ready=true]')
  tabs=p.locator('.pac-tabs')
  toggle=tabs.locator('.rw-patient-advanced-toggle')
  def tab(tab_id):
   return tabs.locator(f'button[onclick="renderPatientDetail(\'{tab_id}\')"]')
  assert tabs.locator('button.pac-tab:not(.rw-patient-advanced-toggle)').count()==11
  assert p.locator('#pac-aba-info').is_visible()
  patient_list=p.locator('.rw-patient-list-card')
  assert patient_list.is_visible()==(width>768)
  if width<=768:
   p.locator('#painel-paciente button',has_text='Editar').first.click()
   assert patient_list.is_visible() and p.locator('#form-paciente').is_visible()
   p.locator('#form-paciente button',has_text='Cancelar').click()
   assert not patient_list.is_visible()

  if width>768:
   assert not toggle.is_visible()
   assert all(tab(x).is_visible() for x in ['anamnese','odonto','plano','procs','termo','galeria','timeline'])
  else:
   assert toggle.is_visible() and toggle.get_attribute('aria-expanded')=='false'
   assert all(tab(x).is_visible() for x in ['info','historico','orcamentos','financeiro'])
   assert all(not tab(x).is_visible() for x in ['anamnese','odonto','plano','procs','termo','galeria','timeline'])
   if width==390:
    p.screenshot(path='/tmp/RWDent_mobile_rapido.png',animations='disabled')
   toggle.click();assert toggle.get_attribute('aria-expanded')=='true'
   assert all(tab(x).is_visible() for x in ['anamnese','odonto','plano','procs','termo','galeria','timeline'])
   if width==390:
    p.screenshot(path='/tmp/RWDent_mobile_completo.png',animations='disabled')
  tab('odonto').click()
  p.wait_for_selector('#pac-aba-odonto',state='visible')
  assert tab('odonto').is_visible()
  assert p.locator('[data-dente="16"]').count()>0
  tab('plano').click();assert p.locator('#pac-aba-plano').is_visible()
  tab('orcamentos').click();assert p.locator('#pac-aba-orcamentos').is_visible()
  if width<=768:assert toggle.get_attribute('aria-expanded')=='false'
  assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  # With viewport changes the original desktop set is still fully accessible.
  p.set_viewport_size({'width':1440,'height':1000})
  assert tab('odonto').is_visible() and not toggle.is_visible()
  if width<=768:
   p.set_viewport_size({'width':width,'height':height})
   p.locator('#painel-paciente button',has_text='Voltar').first.click()
   assert patient_list.is_visible() and p.locator('#busca-paciente').is_visible()

  assert p.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg','vendas'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
  assert not errs,errs
  print('PASS phone navigation / desktop intact / fixed prices / all 11 tabs',width,flush=True)
  ctx.close();browser.close()
