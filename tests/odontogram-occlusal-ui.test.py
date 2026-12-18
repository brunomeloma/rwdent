from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import threading,json,traceback,pathlib,os
root=os.environ['RWDENT_ODONTO_FIXTURE_ROOT'];assert 'fixture.invalid' in (pathlib.Path(root)/'app.html').read_text() and (pathlib.Path(root)/'rw-fixture-db.js').is_file(), 'Use apenas cópia isolada com dados fictícios';srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
def log(*a):print(*a,flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':1440,'height':1000},device_scale_factor=1,service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) and '/api/' not in r.request.url else r.abort())
 p=ctx.new_page();errs=[];dialogs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('dialog',lambda d:(dialogs.append(d.message),d.accept()))
 p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
 p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click();p.wait_for_url('**/app.html')
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("switchTab('pacientes');selectPatient(1);renderPatientDetail('odonto')")
 p.wait_for_selector('[data-dente="16"]')
 p.evaluate("pacOdontoQuadrante('all');document.querySelector('.rw-odonto-shell').scrollIntoView({behavior:'instant',block:'start'})")
 p.wait_for_timeout(200);p.screenshot(path='/tmp/RWDent_vista_oclusal_PC.png')
 p.evaluate("pacOdontoAbrirDente(16)")
 p.locator('#rw-odonto-detail').scroll_into_view_if_needed()
 p.wait_for_timeout(200)
 area='Oclusal mesiovestibular'
 dot=p.locator('#rw-odonto-detail svg [data-rw-area="'+area+'"] circle').first
 n=p.evaluate('rwFixtureAudit.writes.length')
 dot.click();assert p.evaluate("pacFaceStatus['Oclusal mesiovestibular']==='untreated'")
 dot.click();assert p.evaluate("pacFaceStatus['Oclusal mesiovestibular']==='treated' && Object.keys(pacFaceStatus).length===1")
 assert p.evaluate('rwFixtureAudit.writes.length')==n
 p.locator('#pac-d-proc-search').fill('Restauração Resina Composta Posterior');p.locator('[data-dpid="5"]').click()
 assert p.evaluate("pacDenteProcs[0].regions.length===1 && pacDenteProcs[0].regions[0]==='Oclusal mesiovestibular' && pacDenteProcs[0].preco===749.18")
 p.locator('#rw-odonto-detail').scroll_into_view_if_needed();p.wait_for_timeout(250);p.screenshot(path='/tmp/RWDent_oclusal_ponto_PC.png')
 p.locator('#pac-dente-panel button',has_text='Salvar dentes e plano').click()
 p.wait_for_function("!_rwOdontoSaving && pacPlanoList.length===1")
 assert p.evaluate("pacPlanoList[0].face==='Oclusal mesiovestibular' && pacDentesMap[16].obs.includes('Oclusal mesiovestibular=Tratado')")
 assert p.evaluate("pacOdontoOrcList[0].total===749.18 && pacOdontoOrcList[0].qtd===1")
 p.evaluate("pacCarregarOdonto(1)");p.wait_for_function("pacDentesMap[16]?.obs.includes('Oclusal mesiovestibular=Tratado')")
 p.evaluate("pacOdontoAbrirDente(16)")
 assert p.evaluate("pacFaceStatus['Oclusal mesiovestibular']==='treated'")
 assert p.locator('#rw-odonto-detail svg [data-rw-area="Oclusal mesiovestibular"]').get_attribute('data-status')=='treated'
 log('PASS precise treated point persists and reopens in history; procedure linked once at fixed price')
 p.set_viewport_size({'width':390,'height':844})
 p.locator('#rw-odonto-detail').scroll_into_view_if_needed();p.wait_for_timeout(350)
 assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
 p.screenshot(path='/tmp/RWDent_oclusal_ponto_iPhone.png')
 p.evaluate("pacFecharDente();odontogramaSalvarEIrParaPlano(1)");p.wait_for_selector('#pac-aba-plano',state='visible')
 p.evaluate("pacAprovarOrcamentoPlano(1)")
 p.wait_for_function("!_aprovandoOrcamento && JSON.parse(rwFixtureAudit.current.vendas).length===1")
 assert p.evaluate("JSON.parse(rwFixtureAudit.current.vendas)[0].itens[0].faces==='Oclusal mesiovestibular' && JSON.parse(rwFixtureAudit.current.vendas)[0].total===749.18")
 assert p.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
 log('PASS one budget item at fixed price; no price, materials, stock or rate changes; mobile layout')
 assert not errs,errs
 b.close()
