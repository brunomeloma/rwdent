from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import threading,os,pathlib
root=os.environ['RWDENT_ODONTO_FIXTURE_ROOT'];assert 'fixture.invalid' in (pathlib.Path(root)/'app.html').read_text()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':1440,'height':1000},service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) and '/api/' not in r.request.url else r.abort())
 p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('dialog',lambda d:d.dismiss())
 p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
 p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 # Add a sale only to this temporary JS fixture. No save, no real data or card.
 p.evaluate("""_finVerificado=true;vendas.push({id:777,total:120,status:'finalizada',data:hoje(),dataFinal:hoje(),vencimento:'2020-01-01',pacienteId:1,itens:[{procId:5,nome:'Restauração teste',qtd:1,precoUnit:120}],pagamentos:[{valor:70,forma:'debito',parcelas_cartao:1}]});taxasCfg.debito=5;switchTab('financeiro')""")
 p.wait_for_selector('#rw-fin-insights',state='visible')
 s=p.locator('#rw-fin-insights').inner_text()
 for label in ['Resultado estimado por procedimento','Parcelas e saldos a receber','50,00','70,00','3,50']:
  assert label in s,(label,s)
 p.locator('#rw-fin-insights').scroll_into_view_if_needed();p.wait_for_timeout(200);p.screenshot(path='/tmp/RWDent_financeiro_geral_PC.png')
 p.set_viewport_size({'width':390,'height':844});p.locator('#rw-fin-insights').scroll_into_view_if_needed();p.wait_for_timeout(200);p.screenshot(path='/tmp/RWDent_financeiro_geral_iPhone.png')
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 assert p.evaluate("[...document.querySelectorAll('.rw-fin-read-table')].every(e=>e.scrollWidth<=e.clientWidth+1)")
 assert p.evaluate("rwFixtureAudit.writes.length===0&&['procs','mats','proc_insumos','estoque','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
 print('PASS finance read-only, exact synthetic balance, estimated fee, mobile width',flush=True)
 p.evaluate("vendas.push({id:778,total:40,status:'finalizada',data:'2020-01-01',dataFinal:'2020-01-01',pacienteId:2,itens:[{procId:5,nome:'Retorno de teste',qtd:1,precoUnit:40}],pagamentos:[{valor:40,forma:'pix'}]});finSetPeriodo('tudo')")
 assert p.evaluate("document.getElementById('fin-mes').value===''&&document.getElementById('fin-ano').value===''")
 assert '110,00' in p.locator('#rw-fin-insights').inner_text()
 p.evaluate("switchTab('vendas_fin');vendaSetPeriodo('tudo')")
 assert p.evaluate("document.getElementById('venda-mes').value===''&&document.getElementById('venda-ano').value===''")
 print('PASS all-history financial and sales date filters',flush=True)

 p.evaluate("switchTab('pacientes');selectPatient(1);renderPatientDetail('timeline')")
 p.wait_for_selector('.rw-prontuario-content[aria-busy=false]',state='visible')
 p.locator('.rw-prontuario-content').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})");p.wait_for_timeout(150);p.screenshot(path='/tmp/RWDent_prontuario_geral_iPhone.png')
 p.set_viewport_size({'width':1440,'height':1000});p.locator('.rw-prontuario-content').evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})");p.wait_for_timeout(150);p.screenshot(path='/tmp/RWDent_prontuario_geral_PC.png')
 print('PASS patient timeline integrated with fixture sale',flush=True)
 assert not errs,errs
 b.close()
