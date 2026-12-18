from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from functools import partial
import threading,os
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text() and (root/'rw-fixture-db.js').is_file()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.dismiss())
 p.goto(base+'/index.html?perfil=titular');p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("""async()=>{await _sb.from('anamneses').insert({clinica_id:clinicaId,paciente_id:1,dados:{profissionalId:1,queixa:'Queixa fictícia'}});await _sb.from('atendimentos_odonto').insert({id:900,clinica_id:clinicaId,paciente_id:1,data:hoje(),procedimentos:'Atendimento fictício',profissional_id:1,profissional_nome:'Dentista demonstração',obs:'',dentes_tratados:'[]'}); }""")
 def reload_to(tab):
  p.reload();p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
  p.evaluate(f"switchTab('pacientes');selectPatient(1);renderPatientDetail('{tab}')")
 def sign(scope,role):
  p.locator(scope+' button[onclick*="abrirAssinatura'+role+'"]').first.click()
  p.locator('#sign-overlay').wait_for(state='visible');p.wait_for_timeout(180)
  r=p.locator('#sign-canvas').bounding_box();assert r
  p.mouse.move(r['x']+20,r['y']+20);p.mouse.down();p.mouse.move(r['x']+100,r['y']+65,steps=8);p.mouse.up()
  p.locator('#sign-overlay button',has_text='Confirmar').click()
 reload_to('anamnese')
 sign('#pac-aba-anamnese','ProfissionalAnamnese')
 p.wait_for_function("pacientes.find(x=>x.id===1).anamnese?.assinaturas?.profissional")
 before=p.evaluate("pacientes.find(x=>x.id===1).anamnese.assinaturas.profissional")
 reload_to('anamnese')
 sign('#pac-aba-anamnese','PacienteAnamnese')
 p.wait_for_function("pacientes.find(x=>x.id===1).anamnese?.assinaturas?.paciente")
 assert p.evaluate("pacientes.find(x=>x.id===1).anamnese.assinaturas.profissional")==before
 n=p.evaluate('rwFixtureAudit.writes.length')
 p.evaluate("anamneseSalvar(1)");p.wait_for_timeout(100)
 assert p.evaluate('rwFixtureAudit.writes.length')==n
 reload_to('procs')
 p.wait_for_selector('#pac-proc-lista .atend-card')
 sign('#pac-proc-lista','Paciente')
 p.wait_for_function("assinaturasAtend[getSignKey(1,900)]?.paciente")
 before=p.evaluate("assinaturasAtend[getSignKey(1,900)].paciente")
 reload_to('procs')
 p.wait_for_selector('#pac-proc-lista .atend-card')
 sign('#pac-proc-lista','Profissional')
 p.wait_for_function("assinaturasAtend[getSignKey(1,900)]?.profissional")
 assert p.evaluate("assinaturasAtend[getSignKey(1,900)].paciente")==before
 assert not errors,errors
 print('PASS assinaturas de anamnese e atendimento nas duas ordens, reload, preservação de primeira assinatura e anamnese assinada não sobrescrita')
 b.close()
