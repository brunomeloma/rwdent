"""Browser fixture: agenda-followup; no production data, external network or message."""
from functools import partial
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import os, threading
from playwright.sync_api import sync_playwright

root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
 for width in [390,1440]:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote'])
  ctx=b.new_context(viewport={'width':width,'height':844},service_workers='block')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
  p=ctx.new_page(); errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
  p.locator('#login-email').fill('demo@example.test');p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click()
  p.wait_for_url('**/app.html');p.wait_for_function('rwFixtureAudit.initial!=null&&_financeiroCarregado')
  p.evaluate("""() => {
    const plus=n=>{const d=new Date();d.setDate(d.getDate()+n);return calISO(d)};
    const row=(id,n,horario,nome,stat,extra={})=>({clinica_id:clinicaId,id,nome,data:plus(n),horario,prof_id:1,duracao:30,telefone:'99990000000',obs:agBuildObs('',stat), ...extra});
    agendamentos=[row(7001,1,'10:00','Pessoa Fictícia',''),
      row(7002,-1,'11:00','Pessoa Ausente','faltou'),
      row(7003,2,'12:00','Paciente Cancelado','cancelado'),
      row(7004,2,'12:00','Clínica Alheia','',{clinica_id:'other'}),
      row(7005,2,'15:00','Número Ruim','',{telefone:'123'})];
    listaEspera=[{id:9,clinica_id:clinicaId,nome:'Pessoa Espera',telefone:'99990000001',profissional_id:1},
      {id:10,clinica_id:'other',nome:'Espera Alheia',telefone:'99990000002'}];
    window.afBefore=JSON.stringify({agendamentos,listaEspera});
    window.afWrites=rwFixtureAudit.writes.length;
    window.afLinks=[]; window.open=(url,...args)=>{afLinks.push(url);return null};
    switchTab('calendario');
  }""")
  p.locator('#tab-calendario').get_by_role('button',name='Acompanhar pendências').click()
  d=p.get_by_role('dialog',name='Acompanhamento da agenda')
  assert d.is_visible() and 'Clínica Alheia' not in d.inner_text()
  assert 'Telefone com DDD necessário.' in d.inner_text()
  d.get_by_role('button',name='Revisar confirmação').click()
  d=p.get_by_role('dialog',name='Revisar rascunho')
  go=d.get_by_role('button',name='Abrir rascunho no WhatsApp')
  assert go.is_disabled() and p.evaluate('afLinks.length')==0
  d.get_by_role('checkbox').check();go.click()
  assert p.evaluate('afLinks.length')==1
  assert p.evaluate('afLinks[0].startsWith("https://wa.me/5599990000000?text=")')
  d=p.get_by_role('dialog',name='Acompanhamento da agenda')
  assert 'Abertura solicitada' in d.inner_text()
  d.get_by_role('button',name='Faltas').click()
  d.get_by_role('button',name='Revisar remarcação').click()
  d=p.get_by_role('dialog',name='Revisar rascunho')
  assert 'novo horário' in d.locator('textarea').input_value()
  d.get_by_role('button',name='Voltar às pendências').click()
  d=p.get_by_role('dialog',name='Acompanhamento da agenda')
  d.get_by_role('button',name='Encaixes').click()
  assert 'Espera Alheia' not in d.inner_text()
  d.get_by_role('button',name='Revisar oferta').click()
  d=p.get_by_role('dialog',name='Revisar rascunho')
  assert 'não está reservado' in d.locator('textarea').input_value()
  assert 'Paciente Cancelado' not in d.inner_text()
  p.evaluate("agendamentos.push({...agendamentos[2],id:7999,obs:''})")
  d.get_by_role('checkbox').check()
  d.get_by_role('button',name='Abrir rascunho no WhatsApp').click()
  assert 'mudou' in d.get_by_role('status').inner_text()
  assert p.evaluate("afLinks.length===1")
  p.evaluate("agendamentos=agendamentos.filter(x=>x.id!==7999)")
  p.keyboard.press('Escape')
  assert not d.is_visible()
  assert p.evaluate("JSON.stringify({agendamentos,listaEspera})===afBefore")
  assert p.evaluate("rwFixtureAudit.writes.length===afWrites")
  assert not errors,errors
  ctx.close();b.close()
print('PASS acompanhamento: desktop e celular; contato manual, falta, lista de espera, escopo, reocupação, zero gravações/entregas.')
