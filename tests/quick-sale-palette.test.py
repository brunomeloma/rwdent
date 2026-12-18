"""Run against the isolated demo only. Every nonlocal request is blocked."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import threading, os, json
root=Path(__file__).resolve().parents[1]
assert (root/'rw-fixture-db.js').is_file()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=1)
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=ctx.new_page(); errs=[]; dialogs=[]
 p.on('pageerror',lambda e:errs.append(str(e)))
 def dialog(d):
  dialogs.append(d.message); d.accept()
 p.on('dialog',dialog)
 p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
 p.locator('#btn-login').click();p.wait_for_url('**/app.html');p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
 p.evaluate("switchTab('venda_rapida')")
 p.locator('#vr-paciente-m').select_option('1')
 p.locator('#vr-prof-m').select_option('1')
 p.locator('#vr-pag-m-cred').click()
 p.locator('#vr-parcelas-m').select_option('1')
 p.evaluate("vrAddItemMobile(5);vrSetQtdMobile(5,0)")
 assert p.evaluate("vrCarrinho.length")==0
 p.evaluate("vrAddItemMobile(5)")
 assert p.evaluate("vrCarrinho[0].preco")==749.18
 p.set_viewport_size({'width':1440,'height':900})
 assert p.locator('#vr-paciente').input_value()=='1'
 assert p.locator('#vr-prof').input_value()=='1'
 assert p.evaluate("vrPagamento==='credito'&&vrPagamentoMobile==='credito'")
 p.set_viewport_size({'width':390,'height':844})
 assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
 p.evaluate("window.scrollTo(0,document.body.scrollHeight)")
 p.locator('.vr-mobile button',has_text='Finalizar Venda').scroll_into_view_if_needed()
 p.evaluate("vrFinalizarMobile()")
 stored=p.evaluate("JSON.parse(rwFixtureAudit.current.vendas)")
 print('sale',stored)
 assert len(stored)==1 and stored[0]['pacienteNome']=='Paciente Ana (teste)' and stored[0]['pacienteId']=='1'
 assert stored[0]['profissional_nome']=='Dentista demonstração' and stored[0]['total']==788.61 and stored[0]['taxaMaquina']==39.43
 assert 'Paciente Ana (teste)' in dialogs[-1]
 assert p.evaluate("document.getElementById('vr-paciente-m').value===''&&document.getElementById('vr-paciente').value===''&&vrCarrinho.length===0")
 assert p.evaluate("['procs','mats','proc_insumos','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
 print('writes',p.evaluate("rwFixtureAudit.writes"))
 assert p.evaluate("rwFixtureAudit.writes.filter(w=>w.table==='atendimentos_odonto').length")==1
 p.evaluate("abrirEditarVenda(1)")
 assert p.locator('#ev-paciente').is_disabled() and p.locator('#ev-desconto').is_disabled()
 p.locator('#ev-obs').fill('Revisão de teste')
 p.evaluate("salvarEdicaoVenda()")
 amended=p.evaluate("JSON.parse(rwFixtureAudit.current.vendas)[0]")
 assert amended.pop('obs')=='Revisão de teste'
 prev=stored[0].copy();prev.pop('obs')
 assert amended==prev
 p.evaluate("vrAddItemMobile(5);document.getElementById('vr-paciente-m').add(new Option('Paciente inválido','9999'));document.getElementById('vr-paciente-m').value='9999'")
 n=p.evaluate("rwFixtureAudit.writes.length");p.evaluate("vrFinalizarMobile()")
 assert p.evaluate("rwFixtureAudit.writes.length")==n
 p.locator('#vr-paciente-m').select_option('2')
 p.evaluate("window.savedFinanceiro=saveFinanceiro;saveFinanceiro=async()=>({message:'simulated failure'});window.stockBefore=JSON.stringify(estoque)")
 p.evaluate("vrFinalizarMobile()")
 assert p.evaluate("rwFixtureAudit.writes.length")==n
 assert p.evaluate("vendas.length===1 && JSON.stringify(estoque)===window.stockBefore && !_financeiroCarregado")
 p.evaluate("saveFinanceiro=window.savedFinanceiro;_financeiroCarregado=true")
 p.set_viewport_size({'width':1440,'height':900})
 p.locator('#vr-paciente').select_option('2')
 p.evaluate("vrPagamentoCompartilhado('pix');vrFinalizar()")
 second=p.evaluate("JSON.parse(rwFixtureAudit.current.vendas)[1]")
 assert second['pacienteNome']=='Paciente Bruno (teste)' and second['total']==749.18 and second['taxaMaquina']==0
 for width in (360,390,1440):
  p.set_viewport_size({'width':width,'height':844})
  for tab in ('home','calendario','pacientes','profissionais','odontograma','financeiro','procedimentos_fin','materiais_fin','estoque_fin','venda_rapida','vendas_fin','lista_espera','resgate','captacao','configuracoes'):
   p.evaluate("(tab)=>{switchTab(tab);window.scrollTo(0,0)}",tab)
   assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), (width,tab)
 print('PASS desktop sale and 45 responsive route/viewport checks')
 assert not errs, errs
 print('PASS quick sale: identity, shared payment, quantity removal, fee, fixed prices, audit order, safeguarded edits, stale patient, simulated failed payment and rollback, viewport.')
 b.close()
