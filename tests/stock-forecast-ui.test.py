"""Stock forecast in the app entry point; local synthetic fixture only."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as p:
 for width in [390,1440]:
  b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
  c=b.new_context(viewport={'width':width,'height':844},service_workers='block')
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
  page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  page.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
  page.locator('#login-email').fill('demo@example.test');page.locator('#login-pass').fill('fixture-only-password');page.locator('#btn-login').click()
  page.wait_for_url('**/app.html')
  page.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
  page.evaluate("""()=>{
    const from=_sb.from.bind(_sb), rows=[];
    window.rwStockFixture={readFail:true,writeFail:false};
    _sb.from=(name)=>{
      if(name!=='estoque_lotes')return from(name);
      let data=null,mode='', filters={};
      return {
        eq(k,v){filters[k]=v;return this},select(){return this},order(){return this},
        limit(){return Promise.resolve(rwStockFixture.readFail?{error:{code:'42501'}}:{data:rows.filter(r=>r.clinica_id===filters.clinica_id&&!r.arquivado).map(r=>({...r}))})},
        insert(p){data=p;mode='insert';return this},update(p){data=p;mode='update';return this},
        single(){
          if(rwStockFixture.writeFail)return Promise.resolve({error:{code:'PGRST116'}});
          if(mode==='insert'){const r={...data,id:'fixture-id',arquivado:false,revisao:1};rows.push(r);return Promise.resolve({data:{...r}});}
          const row=rows.find(r=>r.id===filters.id&&r.clinica_id===filters.clinica_id&&r.revisao===filters.revisao&&!r.arquivado);
          if(!row)return Promise.resolve({error:{code:'PGRST116'}});
          Object.assign(row,data);row.revisao++;return Promise.resolve({data:{...row}});
        }
      };
    };
    for(let i=0;i<3;i++){
      const dt=new Date();dt.setDate(dt.getDate()-i);
      vendas.push({id:9830+i,status:'finalizada',dataFinal:dt.toISOString(),consumo:[{matId:5,qtd:25}]});
    }
    switchTab('estoque_fin');
  }""")
  card=page.locator('#rw-stock-forecast')
  card.locator('summary').click()
  card.get_by_text('Cadastro de lotes indisponível.',exact=False).wait_for()
  assert not card.get_by_role('button',name='Cadastrar lote').is_visible()
  assert card.get_by_text('Consumo registrado 75',exact=False).first.is_visible()
  page.evaluate('rwStockFixture.readFail=false')
  card.get_by_role('button',name='Atualizar lotes').click()
  card.get_by_label('Material',exact=True).select_option('5')
  card.get_by_label('Número do lote').fill('LOT-TESTE')
  card.get_by_label('Validade').fill('2020-01-01')
  card.get_by_role('button',name='Cadastrar lote').click()
  card.get_by_text('Lote confirmado.',exact=False).wait_for()
  assert card.get_by_text('Vencido',exact=True).is_visible()
  page.evaluate('rwStockFixture.writeFail=true')
  card.get_by_role('button',name='Editar',exact=True).click()
  card.get_by_label('Número do lote').fill('NAO CONFIRMADO')
  card.get_by_role('button',name='Salvar edição').click()
  card.get_by_text('Não foi possível confirmar a gravação.',exact=False).wait_for()
  assert not card.get_by_text('NAO CONFIRMADO',exact=True).is_visible()
  page.evaluate('rwStockFixture.writeFail=false')
  card.get_by_role('button',name='Atualizar lotes').click()
  card.get_by_role('button',name='Arquivar lote').click()
  card.get_by_text('Lote arquivado.',exact=False).wait_for()
  assert not card.get_by_text('Vencido',exact=True).is_visible()
  assert page.evaluate("['procs','mats','proc_insumos','estoque','taxas_cfg','vendas'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  assert not errors,errors
  b.close()
print('PASS previsão e lotes em 390/1440px')
