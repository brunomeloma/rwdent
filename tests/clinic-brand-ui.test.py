from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os, threading
from playwright.sync_api import sync_playwright
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text() and (root/'rw-fixture-db.js').is_file()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':1440,'height':1000},service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
 p.goto(base+'/index.html?perfil=titular')
 p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("""window.__perms=[];_secApi=async args=>{if(args.action==='listar')return {ok:true,json:{secretarias:[{userId:'00000000-0000-4000-8000-000000000012',email:'equipe@example.test',profissionaisSomenteLeitura:false}]}};if(args.action==='permissao-profissionais'){__perms.push(args);return {ok:true,json:{profissionaisSomenteLeitura:args.somenteLeitura}}}return {ok:false,json:{error:'Bloqueado fixture'}}};switchTab('configuracoes')""")
 p.wait_for_selector('[data-rw-brand="#b18b45"]',state='visible')
 p.locator('[data-rw-brand="#b18b45"]').click()
 assert p.evaluate("document.documentElement.style.getPropertyValue('--rose')==='#b18b45' && !clinicaData.cor_marca && rwFixtureAudit.writes.length===0")
 p.get_by_role('button',name='Cancelar prévia').click()
 assert p.evaluate("document.documentElement.style.getPropertyValue('--rose')==='' && rwFixtureAudit.writes.length===0")
 p.locator('[data-rw-brand="#b18b45"]').click()
 p.get_by_role('button',name='Salvar cor').click()
 p.wait_for_function("clinicaData.cor_marca==='#b18b45'")
 p.locator('#cfg-nome-cli').fill('Clínica Marfim (teste)')
 p.get_by_role('button',name='Salvar nome da clínica').click()
 p.wait_for_function("clinicaData.nome_cli==='Clínica Marfim (teste)'")
 assert p.evaluate("rwFixtureAudit.writes.every(w=>w.table==='clinicas') && ['procs','mats','proc_insumos','estoque','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
 p.locator('.rw-brand-presets').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
 p.wait_for_timeout(200);p.screenshot(path='/tmp/RWDent_personalizacao_PC.png')
 p.set_viewport_size({'width':390,'height':844});p.locator('.rw-brand-presets').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})");p.wait_for_timeout(200)
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 p.screenshot(path='/tmp/RWDent_personalizacao_iPhone.png')
 p.locator('[data-rw-restringir-prof]').check()
 p.wait_for_function("window.__perms.length===1 && window.__perms[0].somenteLeitura===true")
 assert p.evaluate("rwFixtureAudit.writes.every(w=>w.table==='clinicas')")
 p.evaluate("_papelUsuario='secretaria';_equipeProfissionaisSomenteLeitura=true;switchTab('profissionais')")
 assert p.evaluate("!_podeEditarProfissional({principal:false})&&!_podeEditarProfissional({principal:true})")
 assert not errors,errors
 print('PASS marca prévia/cancelar/salvar, nome, decisão de equipe e iPhone: só dados fictícios, financeiro intacto')
 b.close()
