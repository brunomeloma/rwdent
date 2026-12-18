"""Browser smoke test: synthetic data only, zero external requests."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import threading
from playwright.sync_api import sync_playwright

root = Path(os.environ["RWDENT_ODONTO_FIXTURE_ROOT"])
assert "fixture.invalid" in (root / "app.html").read_text()
assert (root / "rw-fixture-db.js").is_file()
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None,
                                args=["--no-sandbox", "--disable-dev-shm-usage", "--single-process", "--no-zygote"])
    context = browser.new_context(viewport={"width":1440,"height":1000}, service_workers="block")
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") and "/api/" not in route.request.url else route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/index.html?perfil=titular", wait_until="domcontentloaded")
    page.locator("#login-email").fill("demo@example.test")
    page.locator("#login-pass").fill("fixture-only-password")
    page.locator("#btn-login").click()
    page.wait_for_url("**/app.html")
    page.wait_for_function("rwFixtureAudit.initial!=null && _financeiroCarregado")
    page.evaluate("""() => {
      window.packet=[];
      window.timelineListFail=false;
      const original=_sb.from.bind(_sb), tables=['atendimentos_odonto','procedimentos_dentes'];
      _sb.from=(table)=>{
        if(!tables.includes(table))return original(table);
        const rec={table,filters:{}};
        const b={select(){return this},eq(k,v){rec.filters[k]=v;return this},order(){return this},limit(){return this},
          then(resolve){packet.push(rec);const p=Number(rec.filters.paciente_id);const data=p!==1?[]:
            table==='atendimentos_odonto'?[{paciente_id:1,data:'2026-11-03',procedimentos:'Retorno fictício',dentes_tratados:'[{"dente":16}]'}]:
            [{paciente_id:1,data:'2026-11-02',dente:16,condicao:'restaurado',procedimento:'Restauração fictícia'}];
            return Promise.resolve({data,error:null}).then(resolve);}};
        return b;
      };
      _sb.storage={from(bucket){
        return {list(path){packet.push({bucket,path});
          if(window.timelineListFail)return Promise.resolve({data:null,error:{message:'Falha simulada'}});
          const data=path.endsWith('/1')?[{id:'rx-1',name:'radiografia__privada.png',created_at:'2026-11-04'}]:[];
          return new Promise(resolve=>setTimeout(()=>resolve({data,error:null}),window.timelineSlow?150:0));},
          createSignedUrls(){throw Error('A timeline não deve assinar arquivos');}};
      }};
      switchTab('pacientes');selectPatient(1);
    }""")
    page.get_by_role("button", name="Prontuário", exact=True).click()
    page.wait_for_selector(".rw-prontuario-content[aria-busy=false]")
    assert page.get_by_text("Radiografia adicionada", exact=True).count()==1
    assert page.get_by_text("Retorno fictício", exact=True).count()==1
    assert page.get_by_text("Odontograma · dente 16", exact=True).count()==1
    assert page.evaluate("""packet.filter(x=>x.filters).length===2 && packet.filter(x=>x.filters).every(x=>x.filters.clinica_id===clinicaId&&x.filters.paciente_id===1)
      && packet.some(x=>x.bucket==='galeria'&&x.path===clinicaId+'/1')""")
    page.locator('[data-rw-prontuario-group="imagens"]').click()
    assert page.get_by_text("Retorno fictício", exact=True).count()==0
    assert page.get_by_text("Radiografia adicionada", exact=True).count()==1
    assert "radiografia__privada.png" not in page.locator("#pac-timeline-body").inner_text()
    page.set_viewport_size({"width":390,"height":844})
    assert page.locator(".rw-prontuario").evaluate("(el)=>el.scrollWidth<=el.clientWidth+1")
    page.evaluate("window.timelineListFail=true;renderTimeline(1)")
    page.wait_for_selector(".rw-prontuario-warning")
    assert page.get_by_text("Retorno fictício", exact=True).count()==1
    page.evaluate("window.timelineListFail=false")
    page.get_by_role("button",name="Tentar novamente").click()
    page.wait_for_selector(".rw-prontuario-content[aria-busy=false]")
    assert page.get_by_text("Radiografia adicionada",exact=True).count()==1
    page.evaluate("window.timelineSlow=true;renderTimeline(1);selectPatient(2);renderPatientDetail('timeline')")
    page.wait_for_selector(".rw-prontuario-content[aria-busy=false]")
    assert page.get_by_text("Retorno fictício",exact=True).count()==0
    assert page.get_by_text("Radiografia adicionada",exact=True).count()==0
    assert page.evaluate("rwFixtureAudit.writes.length===0")
    assert not errors, errors
    print("PASS: timeline desktop e iPhone, filtros, isolamento no mock, falha parcial, troca de paciente e nenhuma gravação")
    browser.close()
