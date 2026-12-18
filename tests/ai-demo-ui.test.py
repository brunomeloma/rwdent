from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright
import threading, json, os, tempfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
assert (root/'rw-fixture-db.js').exists(), 'Run only against the isolated demo branch.'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
P=server.server_address[1]
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{P}'
with sync_playwright() as pw:
 b=pw.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'])
 ctx=b.new_context(viewport={'width':390,'height':844})
 net=[]
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else (net.append(r.request.url),r.abort())[-1])
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(base+'/index.html?perfil=titular',wait_until='domcontentloaded');page.locator('#btn-login').click();page.wait_for_url('**/app.html');page.locator('#ai-btn').wait_for(state='visible');page.wait_for_function('rwFixtureAudit.initial!=null')
 before=page.evaluate('rwFixtureAudit.current')
 page.locator('#ai-btn').click();page.locator('#ai-box').wait_for(state='visible')
 def check_layout(width,height):
  box=page.locator('#ai-box').bounding_box(); comp=page.locator('#ai-input').bounding_box(); close=page.locator('#ai-close').bounding_box()
  assert box and comp and close
  assert box['x']>=-1 and box['y']>=-1 and box['x']+box['width']<=width+1 and box['y']+box['height']<=height+1,(width,height,box)
  assert comp['x']>=-1 and comp['y']+comp['height']<=height+1,(width,height,comp)
  assert close['y']>=-1 and close['y']+close['height']<=height+1
 for w,h in [(390,844),(360,780),(360,420),(1440,900)]:
  page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(120);check_layout(w,h);print('Layout',w,h,'OK')
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(100)
 page.screenshot(path=str(Path(tempfile.gettempdir())/'rwdent-ai-mobile.png'))
 page.locator('#ai-price').click()
 page.locator('#ai-box').get_by_label('Nome do procedimento',exact=True).fill('Restauração Resina Composta Posterior')
 page.locator('#ai-box').get_by_role('button',name='Consultar',exact=True).click()
 page.locator('.ai-result').filter(has_text='Preço cadastrado').last.wait_for();assert '749,18' in page.locator('.ai-result').filter(has_text='Preço cadastrado').last.inner_text()
 page.locator('#ai-stock').click();page.locator('#ai-box').get_by_role('button',name='Consultar',exact=True).last.click()
 page.locator('.ai-result').filter(has_text='Estoque consultado').last.wait_for();assert 'Agulha Curta' in page.locator('.ai-result').filter(has_text='Estoque consultado').last.inner_text()
 page.locator('#ai-budget').click()
 page.locator('#ai-box').get_by_label('Procedimento',exact=True).fill('Restauração Resina Composta Posterior')
 page.locator('#ai-box').get_by_label('Dentes (FDI, separados por vírgula)').fill('16, 26')
 page.locator('#ai-box').get_by_label('Pagamento (opcional)').select_option('credito')
 page.get_by_role('button',name='Calcular simulação').click();page.locator('.ai-result').filter(has_text='Subtotal:').last.wait_for()
 out=page.locator('.ai-result').filter(has_text='Subtotal:').last.inner_text()
 assert '1.498,36' in out and '1.577,22' in out and '5%' in out,out
 page.screenshot(path=str(Path(tempfile.gettempdir())/'rwdent-ai-budget.png'))
 page.locator('#ai-patient').click();page.locator('#ai-box').get_by_label('Nome do paciente',exact=True).fill('Ana');page.locator('#ai-box').get_by_role('button',name='Buscar',exact=True).last.click()
 page.locator('.ai-result').filter(has_text='Pacientes encontrados').last.wait_for()
 assert 'Ana' in page.locator('.ai-result').filter(has_text='Pacientes encontrados').last.inner_text()
 page.locator('#ai-birthdays').click();page.locator('.ai-result').filter(has_text='Aniversariantes do mês').last.wait_for()
 assert 'dia 15' in page.locator('.ai-result').filter(has_text='Aniversariantes do mês').last.inner_text()
 page.locator('#ai-returns').click()
 page.get_by_role('button',name='Confirmar e abrir').last.wait_for()
 page.locator('#ai-box').get_by_role('button',name='Cancelar',exact=True).last.click()
 assert page.locator('.ai-result').filter(has_text='Atalho cancelado').count()
 page.locator('#ai-input').fill('Agendar paciente fictício amanhã');page.locator('#ai-send').click()
 page.get_by_role('button',name='Confirmar e abrir').last.wait_for();page.get_by_role('button',name='Confirmar e abrir').last.click()
 page.locator('#ai-box').wait_for(state='hidden')
 assert page.locator('#tab-calendario').is_visible()
 assert page.evaluate('rwFixtureAudit.current')==before
 assert not [w for w in page.evaluate('rwFixtureAudit.writes') if w['table']=='financeiro_config']
 assert not errors,errors
 assert not any('/api/chat' in req for req in net),net
 print('PASS mobile/desktop layout, price, stock, exact two-tooth budget and machine fee, patient search, birthdays, cancelled/confirmed navigation, no financial writes or external AI requests.')
 b.close()
