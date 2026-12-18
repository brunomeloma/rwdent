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

 p.wait_for_function("window.pdfjsLib?.version==='6.5.438' && window.jspdf?.jsPDF")
 result=p.evaluate("""async()=>{
 const {jsPDF}=window.jspdf;
 const file=(doc)=>new File([doc.output('arraybuffer')],'nota-sintetica.pdf',{type:'application/pdf'});
 const textDoc=new jsPDF();textDoc.text('DADOS DOS PRODUTOS',10,10);textDoc.text('Kit teste 3+3',10,20);
 const text=await _pdfLer(file(textDoc),12);
 const scanDoc=new jsPDF();scanDoc.text('Nota ficticia sem tabela',10,10);
 const scan=await _pdfLer(file(scanDoc),12);
 const pages=new jsPDF();pages.addPage();let excessive=false;
 try{await _pdfLer(file(pages),1)}catch(e){excessive=e.message.includes('mais de')}
 return {text:text.texto,images:text.imagens.length,scan:scan.imagens.length,excessive};
 }""")
 assert 'Kit teste 3+3' in result['text'] and result['images']==0 and result['scan']==1 and result['excessive'],result
 assert not errors,errors
 assert p.evaluate('rwFixtureAudit.writes.length===0')
 print('PASS PDF.js corrigido: texto e render da nota fictícia; limite de páginas; nenhum dado real.')
 ctx.close();b.close()
