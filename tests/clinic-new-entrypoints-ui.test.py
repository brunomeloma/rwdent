"""Search navigation and read failure recovery. Synthetic fixture, no API calls."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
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

 p.evaluate("""window.rwPublicStaffCalls=[]; const original=window.fetch;
 window.fetch=async (url,opts)=>{if(url==='/api/agendamento-online'||url==='/api/portal-paciente'){
 const b=JSON.parse(opts.body);rwPublicStaffCalls.push(b.action);
 if(url.includes('agendamento'))return new Response(JSON.stringify({ok:true,owner:true,enabled:false,slots:[],requests:[]}));
 return new Response(JSON.stringify({state:'inativo'}));
 }return original(url,opts)};switchTab('calendario')""")
 p.locator('#tab-calendario').get_by_role('button',name='Agenda online',exact=True).click()
 p.locator('#rw-book-staff[open]').wait_for()
 p.wait_for_function("rwPublicStaffCalls.includes('listar')")
 p.locator('#rw-book-staff').get_by_role('button',name='Fechar').click()
 p.evaluate("switchTab('pacientes');selectPatient(1)")
 p.get_by_role('button',name='Portal do paciente',exact=True).click()
 p.locator('dialog.rwp-staff[open]').wait_for()
 p.wait_for_function("rwPublicStaffCalls.includes('status')")
 p.locator('#rwp-close').click()
 assert p.evaluate("rwPublicStaffCalls.join(',')==='listar,status'&&rwFixtureAudit.writes.length===0")
 assert not errors,errors
 print('PASS entradas do portal e agenda online autenticadas na interface integrada, sem gravações.')
 ctx.close();b.close()
