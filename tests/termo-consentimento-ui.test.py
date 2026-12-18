from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from functools import partial
import threading,os
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text() and (root/'rw-fixture-db.js').is_file(), 'Só dados de teste'
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=1,service_workers='block',accept_downloads=True)
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.dismiss())
 p.goto(base+'/index.html?perfil=titular');p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("switchTab('pacientes');selectPatient(1);renderPatientDetail('termo')")
 p.locator('#rw-termo-plano').fill('Caso fictício: restauração simulada; alternativas e riscos discutidos em avaliação de teste.')
 p.locator('#rw-termo-riscos').fill('Riscos apresentados no caso fictício, sem orientação clínica.')
 p.locator('#rw-termo-alternativas').fill('Alternativas e dúvidas discutidas no atendimento fictício.')
 p.locator('#termo-profissional').select_option('1')
 p.locator('#rw-termo-revisado').check()
 p.locator('[data-rw-termo-start]').click()
 overlay=p.locator('#sign-overlay');overlay.wait_for(state='visible')
 p.wait_for_timeout(150)
 canvas=p.locator('#sign-canvas')
 canvas.click();p.locator('#sign-overlay button',has_text='Confirmar').click()
 assert overlay.is_visible() and p.evaluate('rwFixtureAudit.writes.length===0')
 def trace():
  r=canvas.bounding_box();assert r and r['width']>100
  p.mouse.move(r['x']+14,r['y']+32);p.mouse.down();p.mouse.move(r['x']+88,r['y']+74,steps=7);p.mouse.move(r['x']+145,r['y']+23,steps=7);p.mouse.up()
  p.locator('#sign-overlay button',has_text='Confirmar').click()
 trace()
 p.wait_for_function("pacientes.find(x=>x.id===1).termo_consentimento?.rwVersoes?.[0]?.signatures?.paciente?.image")
 first=p.evaluate("pacientes.find(x=>x.id===1).termo_consentimento.rwVersoes[0]")
 assert first['patient']['nome']=='Paciente Ana (teste)' and first['professional']['cro'] and all(t in first['plan'] for t in ['Caso fictício: restauração simulada','Riscos apresentados','Alternativas e dúvidas discutidas'])
 p.reload();p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("switchTab('pacientes');selectPatient(1);renderPatientDetail('termo')")
 p.locator('[data-rw-termo-sign=profissional]').click();overlay.wait_for(state='visible')
 p.wait_for_timeout(150);trace()
 p.wait_for_function("pacientes.find(x=>x.id===1).termo_consentimento?.rwVersoes?.[0]?.signatures?.profissional?.image")
 final=p.evaluate("pacientes.find(x=>x.id===1).termo_consentimento.rwVersoes[0]")
 assert final['signatures']['paciente']==first['signatures']['paciente'] and final['text']==first['text'] and final['date']==first['date']
 assert final['signatures']['profissional']['name']==first['professional']['nome']
 p.locator('#rw-termo-versoes').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
 p.wait_for_timeout(200);p.screenshot(path='/tmp/RWDent_Termo_Assinado_iPhone.png')
 p.set_viewport_size({'width':1440,'height':1000})
 p.locator('#rw-termo-versoes').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
 p.screenshot(path='/tmp/RWDent_Termo_Assinado_PC.png')
 if p.evaluate("!!window.jspdf?.jsPDF"):
  with p.expect_download() as dl:p.locator('[data-rw-termo-pdf]').click()
  dl.value.save_as('/tmp/RWDent_Termo_Ficticio.pdf')
  assert Path('/tmp/RWDent_Termo_Ficticio.pdf').read_bytes().startswith(b'%PDF')
 else: print('PDF: pulei pois falta jsPDF local de teste',flush=True)
 assert not errors,errors
 print('PASS modal visível, rejeição de toque vazio, duas assinaturas separadas após reload, TCLE preservado, cópia PDF sem dados reais.',flush=True)
 b.close()
