from playwright.sync_api import sync_playwright, expect
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import threading, os, pathlib
root=os.environ['RWDENT_ODONTO_FIXTURE_ROOT']
assert 'fixture.invalid' in (pathlib.Path(root)/'app.html').read_text() and (pathlib.Path(root)/'rw-fixture-db.js').is_file()
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
    ctx=b.new_context(viewport={'width':1440,'height':1000},service_workers='block')
    external=[]
    def route(r):
        if r.request.url.startswith(base) and '/api/' not in r.request.url:
            r.continue_()
        else:
            if '/api/chat' in r.request.url:
                external.append(r.request.url)
            r.abort()
    ctx.route('**/*',route)
    p=ctx.new_page()
    errs=[]
    p.on('pageerror',lambda e:errs.append(str(e)))
    p.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded')
    p.locator('#login-email').fill('demo@example.test')
    p.locator('#login-pass').fill('fixture-only-password')
    p.locator('#btn-login').click()
    p.wait_for_url('**/app.html')
    p.wait_for_function('rwFixtureAudit.initial!=null && _financeiroCarregado')
    p.evaluate("switchTab('estoque_fin')")
    open_fixture="async ()=>nfAbrirRevisao([{produto_nota:'Promoção clareamento (fixture)',quantidade_nota:2,unidade_nota:'CX',kit_sem_composicao:true}],{assinatura:await RW_INVOICE.assinaturaArquivos([new Blob(['nota fictícia 2 caixas'])],clinicaId)})"
    modal=p.locator('.rw-receipt')
    def select_kit():
        p.evaluate(open_fixture)
        expect(modal.locator('[data-include]')).not_to_be_checked()
        modal.locator('[data-split]').click()
        for i, value in enumerate(('901','902')):
            component=modal.locator('[data-component]').nth(i)
            component.locator('[data-mat]').select_option(value)
            component.locator('[data-per]').fill('3')
        modal.locator('[data-include]').check()
    select_kit()
    modal.locator('[data-review]').click()
    expect(modal.locator('[data-apply]')).to_be_hidden()
    modal.locator('[data-no-key]').check()
    modal.locator('[data-review]').click()
    expect(modal.locator('[data-preview]')).to_contain_text('6 + 6 = 12')
    expect(modal.locator('[data-preview]')).to_contain_text('7 + 6 = 13')
    assert p.evaluate('rwFixtureAudit.writes.length===0')
    p.set_viewport_size({'width':390,'height':844})
    assert p.evaluate('document.querySelector(".rw-receipt").scrollWidth<=document.querySelector(".rw-receipt").clientWidth+1')
    if os.getenv('RW_TEST_SCREENSHOT'):
        p.screenshot(path=os.environ['RW_TEST_SCREENSHOT'])
    modal.locator('[data-apply]').click()
    expect(modal).to_have_count(0)
    assert p.evaluate("JSON.parse(rwFixtureAudit.current.estoque)[901].atual===12 && JSON.parse(rwFixtureAudit.current.estoque)[902].atual===13")
    assert p.evaluate("['procs','mats','proc_insumos','vendas','taxas_cfg'].every(k=>rwFixtureAudit.initial[k]===rwFixtureAudit.current[k])")
    assert p.evaluate('rwFixtureAudit.writes.length===1')
    select_kit()
    modal.locator('[data-no-key]').check()
    modal.locator('[data-review]').click()
    expect(modal.locator('[data-preview]')).to_contain_text('12 + 6 = 18')
    modal.locator('[data-apply]').click()
    expect(modal).to_have_count(0)
    expect(p.locator('body')).to_contain_text('Esta nota já foi recebida nesta clínica')
    assert p.evaluate("rwFixtureAudit.writes.length===1 && JSON.parse(rwFixtureAudit.current.estoque)[901].atual===12")
    p.evaluate("aiToggle(); aiChip('Pendências de hoje')")
    expect(p.locator('#ai-msgs')).to_contain_text('Consultas hoje')
    expect(p.locator('#ai-msgs')).to_contain_text('Orçamentos em aberto')
    assert not external
    p.on('dialog',lambda d:d.dismiss())
    p.locator('#ai-input').fill('Como usar o sistema?')
    p.get_by_role('button',name='Perguntar à IA (ajuda geral)').click()
    assert not external, 'cancelar o aviso não pode enviar a pergunta'
    assert p.evaluate('rwFixtureAudit.writes.length===1')
    assert not errs,errs
    print('PASS browser: manual 3+3 kit on two boxes; no write before confirmation; only stock; duplicate RPC rejected; mobile width; local assistant without network or writes')
