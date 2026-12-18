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
 def search(term,cat):
  p.evaluate('abrirBuscaGlobal()');p.locator('#search-global-input').fill(term)
  p.locator('#search-global-results .search-result-item').filter(has_text=cat).first.click()
 def highlight(tab,id):
  p.wait_for_function("(v)=>document.querySelector('#tab-'+v[0]+' .rw-search-highlight')?.dataset.rwSearchId===String(v[1])",arg=[tab,id])
  assert p.locator('#tab-'+tab+' .rw-search-highlight').is_visible()
 for dims in [(390,844),(1440,1000)]:
  p.set_viewport_size({'width':dims[0],'height':dims[1]})
  proc=p.evaluate("procs.find(x=>x.id===5)");p.evaluate("document.getElementById('proc-so-recolagem').checked=true")
  search(proc['nome'],proc['nome']);highlight('procedimentos_fin',5)
  assert p.locator('#proc-search').input_value()==proc['nome']
  mat=p.evaluate("mats.find(x=>x.id===5)");search(mat['nome'],mat['nome']);highlight('estoque_fin',5)
  p.evaluate("agendamentos[2].data='2030-12-25';agendamentos[2].procedimento='Consulta única fictícia'")
  search('Consulta única fictícia','Consulta única fictícia');highlight('lista',3)
  assert p.locator('#filtro-data').input_value()=='2030-12-25'
  search('Paciente Ana (teste)','Paciente Ana (teste)');p.wait_for_function('selectedPatientId===1')
  # A sale from an earlier year, in memory only. Search must find the exact row.
  p.evaluate("(nome)=>vendas.push({id:99001,pacienteNome:nome,data:'2020-01-05T12:00:00',status:'orcamento',total:123.45,itens:[]})","Venda fictícia D'Ávila")
  p.evaluate("document.getElementById('venda-status').value='finalizada'")
  search("Venda fictícia D'Ávila","Venda fictícia D'Ávila");highlight('vendas_fin',99001)
  assert p.locator('#venda-mes').input_value()=='' and p.locator('#venda-ano').input_value()=='' and p.locator('#venda-status').input_value()==''
  p.evaluate("vendas=vendas.filter(v=>v.id!==99001)")
  p.evaluate('abrirBuscaGlobal()');p.locator('#search-global-input').fill(proc['nome'])
  p.locator('#search-global-input').press('Enter');highlight('procedimentos_fin',5)
  p.evaluate("abrirBuscaGlobal()");p.locator('.rw-search-close').click();assert not p.locator('#search-overlay').is_visible()
 # Failure is an actual rejected fixture read, not a production connection.
 p.evaluate("""window.rwOriginalFrom=_sb.from.bind(_sb);
 _sb.from=(name)=>name==='financeiro_config'?{select(){return this},eq(){return this},limit(){return Promise.resolve({data:null,error:{message:'fixture: sem rede'}})}}:rwOriginalFrom(name);
 _rwFinInvalidate(clinicaId,currentUser.id)""")
 for tab in ['estoque_fin','procedimentos_fin','materiais_fin','vendas_fin','venda_rapida','financeiro']:
  p.evaluate("(t)=>switchTab(t)",tab)
  panel=p.locator('#tab-'+tab);p.wait_for_function("(t)=>document.getElementById('tab-'+t).dataset.rwFinDisplay==='error'",arg=tab)
  assert panel.locator('.rw-fin-retry').is_visible()
  assert not panel.locator(':scope > :not(.rw-fin-retry)').first.is_visible()
 p.evaluate('abrirBuscaGlobal()');p.locator('#search-global-input').fill(proc['nome'])
 assert 'indisponíveis' in p.locator('#search-global-results').inner_text()
 p.locator('.rw-search-close').click()
 p.evaluate("_sb.from=rwOriginalFrom")
 p.locator('#tab-financeiro .rw-fin-retry button').click()
 p.wait_for_function("_financeiroCarregado&&document.getElementById('tab-financeiro').dataset.rwFinDisplay==='ready'")
 # Network indicator does not make a save claim; returning online clears it.
 ctx.set_offline(True);p.wait_for_function("!document.getElementById('rw-connection-status').hidden")
 ctx.set_offline(False);p.wait_for_function("document.getElementById('rw-connection-status').hidden")
 p.evaluate("showToast('primeiro','success')");p.wait_for_timeout(2000);p.evaluate("showToast('erro mais recente','error')");p.wait_for_timeout(2100)
 assert p.locator('#toast').evaluate("(el)=>el.classList.contains('show')") and p.locator('#toast').inner_text()=='erro mais recente'
 assert p.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg','vendas'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
 assert not errors,errors
 print('PASS busca direta no PC e celular; seis telas financeiras bloqueiam leitura falha, retry confirmado; conexão e aviso preservados; dados intactos.')
 ctx.close();b.close()
