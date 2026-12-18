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
 modal=p.locator('#rw-budget-followup-dialog')
 p.evaluate("""window.acompRow=null;
 const fromReal=_sb.from.bind(_sb),rpcReal=_sb.rpc.bind(_sb);
 _sb.from=(table)=>table!=='rwdent_orcamento_acompanhamento'?fromReal(table):{
 select(){return this},eq(){return this},async maybeSingle(){return window.acompMissing?{error:{code:'42P01'}}:{data:acompRow,error:null}}};
 _sb.rpc=(name,args)=>name!=='rwdent_orcamento_acomp_salvar'?rpcReal(name,args):Promise.resolve(
  args.p_revisao!==(acompRow?.revisao||0)?{error:{code:'40001'}}:
  {data:(window.acompRow={etapa:args.p_etapa,lembrete:args.p_lembrete,revisao:args.p_revisao+1}).revisao,error:null});
 window.acompMissing=true;""")
 p.get_by_role('button',name='Acompanhamento',exact=True).click()
 modal.get_by_text('Acompanhamento compartilhado indisponível.',exact=False).wait_for()
 assert not modal.get_by_role('button',name='Salvar acompanhamento').is_enabled()
 modal.get_by_role('button',name='Fechar').click()
 p.evaluate('window.acompMissing=false')
 p.get_by_role('button',name='Acompanhamento',exact=True).click()
 modal.get_by_text('Sem notificações automáticas.').wait_for()
 modal.get_by_label('Etapa').select_option('aguardando')
 modal.get_by_label('Data para conferir de novo').fill('2026-12-28')
 modal.get_by_role('button',name='Salvar acompanhamento').click()
 modal.get_by_text('Acompanhamento salvo.').wait_for()
 modal.get_by_role('button',name='Fechar').click()
 p.get_by_role('button',name='Acompanhamento',exact=True).click()
 modal.get_by_text('Sem notificações automáticas.').wait_for()
 assert modal.get_by_label('Etapa').input_value()=='aguardando'
 assert modal.get_by_label('Data para conferir de novo').input_value()=='2026-12-28'
 p.evaluate('window.acompRow.revisao+=1')
 modal.get_by_role('button',name='Salvar acompanhamento').click()
 modal.get_by_text('Gravação não confirmada.',exact=False).wait_for()
 assert p.evaluate("JSON.stringify(vendas)===rwBudgetBefore&&rwFixtureAudit.writes.length===0")
 assert not errors,errors
 print('PASS acompanhamento simulado no celular: migration indisponível, persistência isolada, conflito e preservação da venda.')
 ctx.close();b.close()
