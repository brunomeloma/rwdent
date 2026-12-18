"""Owner entry point and frozen-data test. Uses only the synthetic fixture."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os, threading
from playwright.sync_api import sync_playwright

root=Path(os.environ['RWDENT_ODONTO_FIXTURE_ROOT'])
assert 'fixture.invalid' in (root/'app.html').read_text() and (root/'rw-fixture-db.js').is_file()
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'

def load(browser,profile,width):
    ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and '/api/' not in r.request.url else r.abort())
    p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(base+'/index.html?perfil='+profile)
    p.locator('#login-email').fill('secretaria@example.test' if profile=='secretaria' else 'demo@example.test')
    p.locator('#login-pass').fill('fixture-only-password');p.locator('#btn-login').click()
    p.wait_for_url('**/app.html')
    p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
    p.evaluate("switchTab('configuracoes')")
    return ctx,p,errors

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
    ctx,p,errors=load(b,'titular',1440)
    panel=p.locator('#rw-setup-panel');panel.wait_for(state='visible')
    for key in ('cfg-nome-cli','cfg-cor-marca','sec-email'):
        panel.locator('[data-step="'+key+'"]').click()
        assert p.evaluate('document.activeElement.id')==key
    panel.locator('summary').click()
    with p.expect_download() as out: panel.get_by_role('button',name='Baixar modelo').click()
    assert out.value.suggested_filename=='rwdent-modelo-pacientes.csv'
    p.evaluate("""window.__imp=[];window.__impMode='success';
    const f=_sb.rpc.bind(_sb);_sb.rpc=async (name,args)=>{
      if(name!=='rwdent_importar_pacientes_csv') return f(name,args);
      __imp.push(args);
      await new Promise(r=>setTimeout(r,120));
      if(__impMode==='fail')return {data:null,error:{code:'PGRST202'}};
      return {data:{inseridos:1,duplicados:0},error:null};
    };""")
    file=panel.locator('input[type=file]');check=panel.locator('input[type=checkbox]');ok=panel.locator('[data-act=commit]')
    csv='nome;nascimento;telefone;email;cpf;plano\nPaciente teste;1980-01-01;;;;\nPaciente teste;1980-01-01;;;;\nMenor;2020-01-01;;;;'
    def set_csv():
        file.set_input_files({'name':'sintetico.csv','mimeType':'text/csv','buffer':csv.encode()})
        p.wait_for_function("document.querySelector('#rw-setup-panel [data-status]').textContent.includes('1 de 3 prontas')")
    set_csv();assert ok.is_disabled()
    assert 'Duplicada no CSV' in panel.locator('tbody').inner_text() and 'Menor' in panel.locator('tbody').inner_text()
    assert p.evaluate('__imp.length')==0
    check.check()
    # A second click before RPC returns cannot enqueue a second request.
    ok.evaluate('e=>{e.click();e.click()}')
    p.wait_for_function("document.querySelector('#rw-setup-panel [data-status]').textContent.includes('1 incluído')")
    assert p.evaluate("__imp.length===1&&__imp[0].p_linhas.length===1&&__imp[0].p_linhas[0].nome==='Paciente teste'")
    assert not panel.locator('.rw-setup-preview').is_visible()
    p.set_viewport_size({'width':320,'height':740})
    set_csv()
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    p.evaluate("__impMode='fail'");check.check();ok.click()
    p.wait_for_function("document.querySelector('#rw-setup-panel [data-status]').textContent.includes('indisponível')")
    assert ok.is_disabled() and not panel.locator('.rw-setup-preview').is_visible()
    set_csv();p.evaluate("switchTab('home');switchTab('configuracoes')")
    # Mutation observers may coalesce synchronous hide/show; real separate clicks do not.
    p.evaluate("switchTab('home')");p.wait_for_timeout(50);p.evaluate("switchTab('configuracoes')")
    assert not panel.locator('.rw-setup-preview').is_visible()
    assert p.evaluate("rwFixtureAudit.writes.length===0&&['procs','mats','proc_insumos','estoque','taxas_cfg','vendas'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
    assert not errors,errors
    ctx.close();b.close()
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
    ctx,p,errors=load(b,'secretaria',390)
    assert not p.locator('#rw-setup-panel').is_visible() and not errors,errors
    ctx.close();b.close()
    print('PASS: passos, modelo, prévia, confirmação única, erro, papel da equipe, 320px, dados financeiros intactos.')
