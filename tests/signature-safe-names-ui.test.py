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

 marker="""Paciente D'Ávila & <teste> "fictício" """
 r=p.evaluate("""name=>{
   const area=document.createElement('div');area.id='rw-sign-security-fixture';
   area.innerHTML=renderSignArea(1,900,name,'Profissional fictício','',{})+renderAnamneseSignArea(1,name,'Profissional fictício','',{});
   document.getElementById('tab-home').append(area);
   window.rwSeenSign=[];
   for(const key of ['abrirAssinaturaPaciente','abrirAssinaturaProfissional','abrirAssinaturaPacienteAnamnese','abrirAssinaturaProfissionalAnamnese'])window[key]=(...args)=>rwSeenSign.push(args.at(-1));
   const buttons=[...area.querySelectorAll('button')];
   for(const b of buttons){if(b.dataset.rwSignName!==name)throw Error('nome alterado');b.click()}
   return window.rwSeenSign;
 }""",marker)
 assert r==[marker]*4,r
 assert not errors,errors
 assert p.evaluate('rwFixtureAudit.writes.length===0')
 print('PASS quatro botões de assinatura tratam texto fictício especial como dado, sem executar texto nem gravar assinatura.')
 ctx.close();b.close()
