"""Synthetic public booking page smoke test. No real API, names or phone numbers."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import json, os, threading
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
sid='00000000-0000-0000-0000-000000000010'
code='00000000-0000-0000-0000-000000000020'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
  for width,height in [(320,700),(390,844),(1440,900)]:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process'])
    p=b.new_page(viewport={'width':width,'height':height},service_workers='block')
    calls=[]
    def route(r):
      if not r.request.url.startswith(url+'/'):return r.abort()
      if not r.request.url.endswith('/api/agendamento-online'):return r.continue_()
      obj=r.request.post_data_json;calls.append(obj);act=obj['action']
      if act=='listar': result={'ok':True,'clinic':'Clínica sintética','slots':[{'id':sid,'date':'2030-10-02','time':'08:30'}]}
      elif act=='solicitar':
        if len([c for c in calls if c['action']=='solicitar'])==1:return r.abort()
        result={'ok':True,'status':'pendente','expires':'2030-10-02T10:00:00Z'}
      elif act=='estado':result={'ok':True,'status':'confirmado','expires':'2030-10-02T10:00:00Z'}
      else:return r.abort()
      r.fulfill(status=200,content_type='application/json',body=json.dumps(result))
    p.route('**/*',route)
    p.goto(url+'/agendamento-online.html#'+code);p.wait_for_selector('#bk-form:visible')
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.locator('#bk-slot').select_option(sid);p.locator('#bk-name').fill('Pessoa fictícia');p.locator('#bk-phone').fill('11900000001')
    p.locator('#bk-submit').click()
    p.wait_for_function("document.querySelector('#bk-info').textContent.includes('Envio não confirmado')")
    p.locator('#bk-submit').click()
    p.wait_for_selector('#bk-status:visible')
    assert calls[1]==calls[2]
    assert 'Ainda não' in p.locator('#bk-info').inner_text()
    p.locator('#bk-status').click()
    p.wait_for_function("document.querySelector('#bk-info').textContent.includes('confirmou')")
    assert calls[3]['key']==calls[2]['key']
    assert p.evaluate('localStorage.length')==0 and p.evaluate('sessionStorage.length')==0
    p.close();b.close()
print('PASS Chromium público: 320/390/1440, solicitação não confirmada, repetição de chave e consulta de estado.')
