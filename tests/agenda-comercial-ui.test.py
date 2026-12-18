from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
import os
import threading

from playwright.sync_api import sync_playwright

root = Path(os.environ["RWDENT_ODONTO_FIXTURE_ROOT"])
assert "fixture.invalid" in (root / "app.html").read_text() and (root / "rw-fixture-db.js").is_file(), "Use somente a cópia isolada com dados fictícios"
srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{srv.server_port}"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None, args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--single-process", "--no-zygote"])
    ctx = b.new_context(viewport={"width": 1440, "height": 1000}, service_workers="block")
    attempted = []
    def local_only(route):
        if route.request.url.startswith(base + "/") and "/api/" not in route.request.url:
            route.continue_()
        else:
            if "wa.me" in route.request.url:
                attempted.append(route.request.url)
            route.abort()
    ctx.route("**/*", local_only)
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.goto(base + "/index.html?perfil=titular")
    p.locator("#login-email").fill("demo@example.test")
    p.locator("#login-pass").fill("fixture-only-password")
    p.locator("#btn-login").click()
    p.wait_for_url("**/app.html")
    p.wait_for_function("rwFixtureAudit.initial!=null && _financeiroCarregado")
    p.evaluate("""() => {
      const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
      const a=agendamentos.find(x=>x.paciente_id===3);a.data=calISO(tomorrow);a.obs='';a.telefone='(55) 99111-2222';a.procedimento='DADO CLÍNICO QUE NÃO PODE IR NA MENSAGEM';
      const cancelled=agendamentos.find(x=>x.paciente_id===4);cancelled.data=calISO(tomorrow);cancelled.obs=agBuildObs('', 'cancelado');
      vendas.push({id:8901,pacienteId:1,data:new Date().toISOString(),status:'orcamento',total:123.45,itens:[{nome:'Avaliação',qtd:1,precoUnit:123.45}]});
      vendas.push({id:8902,pacienteId:4,data:new Date().toISOString(),status:'finalizada',total:50,itens:[{nome:'Outra',qtd:1,precoUnit:50}]});
      switchTab('calendario');
    }""")
    original_writes = p.evaluate("rwFixtureAudit.writes.length")
    panel = p.locator(".rw-cal-followup")
    agenda = panel.locator("[data-queue=agenda]")
    agenda.click()
    camila = panel.locator(".rw-cal-follow-row").filter(has_text="Paciente Camila")
    assert camila.count() == 1
    assert panel.locator(".rw-cal-follow-row").filter(has_text="Paciente Daniel").count() == 0
    camila.get_by_role("button", name="Preparar confirmação").click()
    assert camila.get_by_text("Rascunho · não enviado").is_visible()
    href = camila.get_by_role("link", name="Abrir WhatsApp para revisar").get_attribute("href")
    assert urlsplit(href).path == "/5555991112222"
    assert all(s not in unquote(href) for s in ("Camila", "DADO CLÍNICO", "procedimento"))
    assert not attempted
    p.set_viewport_size({"width":390,"height":844})
    assert panel.evaluate("(e)=>e.getBoundingClientRect().right <= innerWidth + 1")
    assert camila.get_by_role("button", name="Abrir atendimento").evaluate("(e)=>e.getBoundingClientRect().height >= 44")
    panel.locator("[data-queue=orc]").click()
    ana = panel.locator(".rw-cal-follow-row").filter(has_text="Paciente Ana")
    assert ana.count() == 1
    assert panel.locator(".rw-cal-follow-row").filter(has_text="Paciente Daniel").count() == 0
    assert "123,45" not in panel.inner_text()
    ana.get_by_role("button", name="Ver orçamentos").click()
    p.wait_for_selector("#pac-aba-orcamentos", state="visible")
    assert p.evaluate("selectedPatientId === 1")
    p.evaluate("switchTab('calendario');_papelUsuario='secretaria';renderCalendario()")
    assert panel.locator("[data-queue=orc]").count() == 0
    assert panel.locator("[data-queue=agenda]").count() == 1
    assert p.evaluate("rwFixtureAudit.writes.length") == original_writes
    assert not attempted and not errors, errors
    b.close()
    print("PASS agenda comercial PC/iPhone: confirmações, rascunho mínimo e orçamento sem escritas")
