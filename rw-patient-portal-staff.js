(() => {
 const get=id=>document.getElementById(id);
 const owner=()=>typeof _titularDaClinica==='function'&&_titularDaClinica()&&!_ehAdminGeral();
 let modal,context,review,version=0,busy=false;
 const valid=s=>s&&owner()&&s.cid===String(clinicaId)&&s.uid===currentUser?.id&&s.pid===String(selectedPatientId);
 const tell=s=>{get('rwp-staff-status').textContent=s;};
 function resetPreview(){version++;review=null;get('rwp-preview').replaceChildren();get('rwp-confirm').hidden=true;get('rwp-consent').checked=false;get('rwp-issue').disabled=true;}
 function hideCode(){get('rwp-result').hidden=true;get('rwp-access-code').value='';}
 async function request(action,params={}){
  const ctx=context;if(!valid(ctx))throw Error('A sessão ou ficha mudou.');
  const {data:{session}={}}=await _sb.auth.getSession();
  if(!session?.access_token||!valid(ctx)||ctx!==context)throw Error('A sessão ou ficha mudou.');
  const r=await RWPatientPortal.call({action,clinicId:ctx.cid,patientId:ctx.pid,...params},session.access_token);
  if(!valid(ctx)||ctx!==context||!modal.open)throw Error('A sessão ou ficha mudou.');
  return r;
 }
 const selected=()=>[...modal.querySelectorAll('[data-rwp-section]:checked')].map(c=>c.value);
 function create(){
  modal=document.createElement('dialog');modal.className='rwp-staff';modal.setAttribute('aria-labelledby','rwp-staff-title');
  modal.innerHTML='<div class="rwp-actions"><h2 id="rwp-staff-title">Portal do paciente</h2><button id="rwp-close" class="rwp-secondary" type="button">Fechar</button></div><p id="rwp-staff-patient"></p>'+
   '<p>Escolha o que pode ser consultado. Confira quem receberá o código, inclusive o responsável legal quando aplicável. Código de uso único válido por até 24 h. Após entrar, a sessão dura até 15 min.</p>'+
   '<p id="rwp-staff-status" role="status" aria-live="polite"></p><fieldset><legend>Compartilhar somente</legend>'+
   [['consultas','Próximas consultas'],['orcamentos','Orçamentos'],['termos','Termos assinados, sem imagens de assinatura'],['pagamentos','Pagamentos registrados, sem criar cobrança']].map(([k,v])=>'<label><input data-rwp-section type="checkbox" value="'+k+'"> '+v+'</label>').join('')+'</fieldset>'+
   '<div class="rwp-actions"><button id="rwp-check" type="button" class="rwp-primary">Conferir prévia</button><button id="rwp-revoke" type="button" class="rwp-secondary">Revogar acesso</button></div>'+
   '<div id="rwp-preview"></div><div id="rwp-confirm" hidden><label><input id="rwp-consent" type="checkbox"> Conferi a prévia e confirmei o destinatário. Gerar novo código encerra o acesso anterior.</label><button id="rwp-issue" type="button" class="rwp-primary" disabled>Gerar código de uso único</button></div>'+
   '<div id="rwp-result" hidden class="rwp-card"><label for="rwp-access-code">Código de uso único</label><input id="rwp-access-code" type="text" readonly autocomplete="off" spellcheck="false"><div class="rwp-actions"><button id="rwp-copy" type="button" class="rwp-primary">Copiar código</button><a href="/portal-paciente.html" target="_blank" rel="noopener noreferrer">Abrir endereço do portal</a></div><p>O endereço não contém o código. Nenhuma mensagem é enviada automaticamente.</p></div>';
  document.body.append(modal);
  modal.addEventListener('close',()=>{context=null;resetPreview();hideCode();});
  get('rwp-close').addEventListener('click',()=>modal.close());
  modal.querySelector('fieldset').addEventListener('change',resetPreview);
  get('rwp-consent').addEventListener('change',e=>{get('rwp-issue').disabled=!review||!e.target.checked||busy;});
  const run=async fn=>{
   if(busy)return;
   const s=context;busy=true;for(const id of ['rwp-check','rwp-revoke','rwp-issue'])get(id).disabled=true;
   modal.querySelector('fieldset').disabled=true;
   try{await fn();}
   catch(e){if(s===context&&modal.open){resetPreview();tell(e.message);}}
   finally{busy=false;modal.querySelector('fieldset').disabled=false;get('rwp-check').disabled=false;get('rwp-revoke').disabled=false;get('rwp-issue').disabled=!review||!get('rwp-consent').checked;}
  };
  get('rwp-check').addEventListener('click',()=>run(async()=>{
   resetPreview();const ver=version,chosen=selected();
   if(!chosen.length){tell('Escolha ao menos uma seção.');return;}
   tell('Conferindo os registros…');const x=await request('preview',{selected:chosen});if(ver!==version)return;
   review=x.review;RWPatientPortal.render(get('rwp-preview'),x.snapshot);get('rwp-confirm').hidden=false;tell('Confira a cópia antes de gerar o código.');
  }));
  get('rwp-issue').addEventListener('click',()=>{
   if(!review||!get('rwp-consent').checked)return;
   run(async()=>{const ver=version;hideCode();tell('Gerando o código…');
    const x=await request('issue',{selected:selected(),review});if(ver!==version)return;
    resetPreview();get('rwp-access-code').value=x.code;get('rwp-result').hidden=false;tell('Código gerado. Nenhuma mensagem foi enviada.');
   });
  });
  get('rwp-revoke').addEventListener('click',()=>{
   if(busy||!confirm('Encerrar o código e qualquer sessão desta ficha?'))return;
   run(async()=>{await request('revoke');resetPreview();hideCode();tell('Acesso revogado.');});
  });
  get('rwp-copy').addEventListener('click',async()=>{
   const field=get('rwp-access-code');if(!valid(context)||!field.value)return;
   try{await navigator.clipboard.writeText(field.value);tell('Código copiado.');}
   catch{field.select();tell('Selecione e copie manualmente.');}
  });
 }
 async function open(){
  const p=pacientes.find(x=>x.id===selectedPatientId);if(!owner()||!p||p.arquivado)return;
  if(!modal)create();
  resetPreview();hideCode();context={uid:currentUser.id,cid:String(clinicaId),pid:String(p.id)};
  [...modal.querySelectorAll('[data-rwp-section]')].forEach(c=>c.checked=false);
  get('rwp-staff-patient').textContent='Ficha: '+p.nome;
  modal.showModal();tell('Consultando o portal…');const s=context;
  try{const r=await request('status');tell(({inativo:'Nenhum acesso ativo.',aguardando:'Código aguardando uso.',aberto:'Acesso em andamento.',encerrado:'Sessão anterior encerrada.'})[r.state]);}
  catch(e){if(s===context&&modal.open)tell(e.message);}
 }
 function init(){
  const panel=get('painel-paciente');if(!panel)return;
  function hook(){
   if(modal?.open&&!valid(context))modal.close();
   if(!owner()||panel.style.display==='none'||panel.querySelector('[data-rwp-opener]'))return;
   const p=pacientes.find(x=>x.id===selectedPatientId);const bar=panel.querySelector('.section-header > div:last-child');
   if(!p||p.arquivado||!bar)return;
   const b=document.createElement('button');b.type='button';b.className='btn-secondary dono-only';b.dataset.rwpOpener='1';b.textContent='Portal do paciente';b.addEventListener('click',open);bar.prepend(b);
  }
  new MutationObserver(hook).observe(panel,{childList:true});window.addEventListener('pagehide',()=>{if(modal?.open)modal.close();});hook();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
