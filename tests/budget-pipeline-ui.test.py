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
 p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("""vendas.push(
 {id:99010,pacienteId:1,pacienteNome:"Paciente D'Ávila (teste)",data:hoje(),status:'orcamento',origem:'odontograma',validade:'2020-01-01',total:123.45,itens:[]},
 {id:99011,pacienteId:2,pacienteNome:'Paciente Bruno (teste)',data:hoje(),status:'finalizada',origem:'plano_tratamento',total:456.78,itens:[]},
 {id:99012,pacienteId:1,pacienteNome:'Direta (teste)',data:hoje(),status:'finalizada',origem:'venda_rapida',total:999.99,itens:[]});
 window.rwBudgetBefore=JSON.stringify(vendas);switchTab('vendas_fin');vendaSetPeriodo('tudo')""")
 panel=p.locator('#rw-budget-pipeline');panel.wait_for(state='visible')
 for width in [390,1440]:
  p.set_viewport_size({'width':width,'height':900})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  assert panel.locator('.rw-budget-entry').count()==1
  assert '50%' in panel.inner_text() and '123,45' in panel.inner_text()
  panel.get_by_label('Filtrar acompanhamento').select_option('convertido')
  assert 'Paciente Bruno' in panel.locator('.rw-budget-entry').inner_text()
  panel.get_by_label('Filtrar acompanhamento').select_option('vencido')
  panel.get_by_label('Buscar paciente ou número').fill('d\'avila')
  assert panel.locator('.rw-budget-entry').count()==1
  panel.get_by_role('button',name='Ver registro').click()
  p.wait_for_selector('#vendas-tbody tr[data-rw-search-id="99010"].rw-search-highlight')
  panel.get_by_label('Buscar paciente ou número').fill('')
  panel.get_by_role('button',name='Abrir orçamentos do paciente').click()
  p.wait_for_selector('#pac-aba-orcamentos',state='visible')
  assert p.evaluate('selectedPatientId===1')
  p.evaluate("switchTab('vendas_fin')")
  panel.wait_for(state='visible')
  panel.get_by_role('button',name='Preparar agendamento').click()
  p.wait_for_selector('#tab-agendar',state='visible')
  p.wait_for_timeout(350)
  assert p.evaluate("JSON.stringify(vendas)===rwBudgetBefore&&rwFixtureAudit.writes.length===0&&['procs','mats','proc_insumos','estoque','taxas_cfg','vendas'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
  p.evaluate("switchTab('vendas_fin')")
  panel.wait_for(state='visible')
  panel.get_by_label('Filtrar acompanhamento').select_option('aberto')
 assert not errors,errors
 print('PASS CRM nas telas celular/PC, conversão identificada, pesquisa, navegação e agendamento sem gravação.')
 ctx.close();b.close()
