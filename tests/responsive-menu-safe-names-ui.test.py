"""Exercise UI with synthetic data; no real messages, patient or sale writes."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import os,threading
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
 p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado');p.evaluate('_finVerificado=true')
 more=p.locator('#mobile-mais-btn');drawer=p.locator('#mobile-more-overlay');close=p.locator('.rw-more-close')
 for dims in [(320,700),(390,844),(768,400)]:
  p.set_viewport_size({'width':dims[0],'height':dims[1]})
  more.click();assert drawer.is_visible() and more.get_attribute('aria-expanded')=='true'
  assert close.is_visible() and close.evaluate('(e)=>document.activeElement===e')
  p.keyboard.press('Escape');assert not drawer.is_visible() and more.get_attribute('aria-expanded')=='false'
  assert more.evaluate('(e)=>document.activeElement===e')
  more.click();close.click();assert not drawer.is_visible()
 more.click();p.set_viewport_size({'width':1024,'height':768});p.wait_for_function("!document.getElementById('mobile-more-overlay').classList.contains('show')")
 assert not drawer.is_visible()
 p.set_viewport_size({'width':390,'height':844});assert not drawer.is_visible()
 p.locator('.mobile-nav-item[data-tab="venda_rapida"]').click();p.wait_for_timeout(350)
 assert p.evaluate('document.activeElement.id')!='vr-search-m'
 p.locator('#vr-search-m').click();assert not p.locator('#vr-dropdown').is_visible()
 p.locator('#vr-search-m').fill('canal');assert p.locator('#vr-dropdown').is_visible()
 p.evaluate("vrAddItemMobile(5)")
 p.locator('#vr-paciente-m').select_option('1')
 p.locator('#vr-prof-m').select_option('1')
 p.locator('#vr-desc-tipo-m').select_option('pct')
 p.locator('#vr-desc-val-m').fill('5')
 p.locator('#vr-pag-m-cred').click()
 p.locator('#vr-parcelas-m').select_option('3')
 p.locator('#vr-entrada-m').fill('10')
 p.locator('#vr-obs-m').fill('Rascunho fictício')
 total=p.locator('#vr-tot-m').inner_text()
 p.set_viewport_size({'width':1440,'height':1000})
 p.wait_for_function("document.getElementById('vr-obs').value==='Rascunho fictício'")
 assert p.locator('#vr-count').inner_text()=='1'
 assert p.locator('#vr-total').inner_text()==total
 assert p.locator('#vr-paciente').input_value()=='1' and p.locator('#vr-prof').input_value()=='1'
 assert p.evaluate("vrPagamento==='credito'") and p.locator('#vr-parcelas').input_value()=='3'
 p.set_viewport_size({'width':390,'height':844})
 p.wait_for_function("document.getElementById('vr-tot-m').textContent===document.getElementById('vr-total').textContent")
 assert p.locator('#vr-count-m').inner_text()=='1' and p.locator('#vr-tot-m').inner_text()==total
 p.evaluate("vrCarrinho=[];vrRenderCarrinhoMobile();vrRenderCarrinho()")
 # Category with apostrophe, double quotes and ampersand, in memory only.
 p.set_viewport_size({'width':1440,'height':1000})
 cat='D\'Água & "Teste"';p.evaluate("(cat)=>{window.__oldGroup=procs[0].grupo;procs[0].grupo=cat;vrRenderCats()}",cat)
 p.locator('#vr-cats button').filter(has_text=cat).click()
 assert p.evaluate('vrCatAtiva')==cat and p.locator('#vr-lista .vr-proc-item').count()==1
 p.evaluate("procs[0].grupo=window.__oldGroup;vrSetCat('')")
 # Stub only the contact entry points; never send a message, even to fake numbers.
 name='Paciente D\'Ávila "Teste"';procedure='Revisão d\'água & "Teste"'
 p.evaluate("""([name,proc])=>{window.captured=[];window.enviarConfirmacaoWpp=(...args)=>captured.push(args);
 window.abrirResgateModalFalta=(...args)=>captured.push(args);
 pacientes[0].nome=name;agendamentos[0].nome=name;agendamentos[0].telefone='00000000000';agendamentos[0].procedimento=proc;
 agendamentos[0].obs='<!--AGSTATUS:faltou:AGSTATUS-->';switchTab('home');renderHomeStats()}""",[name,procedure])
 p.locator('#home-today-list button[title="Lembrar via WhatsApp"]').first.click()
 got=p.evaluate('captured[0]');assert got[1]==name and got[4]==procedure,got
 p.evaluate("switchTab('resgate');renderResgateFaltas()")
 p.locator('#resgate-faltas-tbody button').first.click()
 assert p.evaluate('captured[1]')==[name,'00000000000',procedure]
 assert p.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg','vendas'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
 assert not errors,errors
 print('PASS: menu/resize/keyboard, category and patient name with apostrophe, unchanged persisted fixture values.')
 ctx.close();b.close()
