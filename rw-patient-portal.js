(() => {
 if(location.search||location.hash)history.replaceState(null,'',location.pathname);
 const get=id=>document.getElementById(id),form=get('rwp-entry'),code=get('rwp-code'),view=get('rwp-session'),msg=get('rwp-status'),data=get('rwp-data'),clinic=get('rwp-clinic');
 let generation=0,expires,check;
 function clear(text=''){
  generation++;clearTimeout(expires);clearTimeout(check);view.hidden=true;form.hidden=false;code.value='';clinic.textContent='';data.replaceChildren();msg.textContent=text;
 }
 function show(r){
  const remaining=Date.parse(r.expiresAt)-Date.now();
  if(!r.snapshot||!Number.isFinite(remaining)||remaining<=0){clear('O acesso expirou. Solicite um novo código.');return;}
  clearTimeout(expires);clearTimeout(check);form.hidden=true;view.hidden=false;msg.textContent='';
  clinic.textContent=r.snapshot.clinica+(r.snapshot.paciente?' · '+r.snapshot.paciente:'');RWPatientPortal.render(data,r.snapshot);
  expires=setTimeout(()=>clear('O acesso expirou. Solicite um novo código.'),remaining);
  check=setTimeout(()=>read(false),30000);
 }
 async function read(initial){
  const n=generation;
  try{const r=await RWPatientPortal.call({action:'read'});if(n===generation)show(r);}
  catch(e){if(n===generation&&(!initial||e.status!==401))clear('O acesso não pôde ser confirmado. Fale com a clínica se precisar de outro código.');}
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();const access=code.value.trim(),button=form.querySelector('button');
  if(button.disabled||!/^[A-Za-z0-9_-]{43}$/.test(access))return;
  button.disabled=true;code.value='';msg.textContent='Verificando o código…';const n=++generation;
  try{const r=await RWPatientPortal.call({action:'redeem',code:access});if(n===generation)show(r);}
  catch(err){if(n===generation)clear(err.message);}finally{button.disabled=false;}
 });
 get('rwp-logout').addEventListener('click',async()=>{
  clear('Encerrando acesso…');try{await RWPatientPortal.call({action:'logout'});msg.textContent='Acesso encerrado.';}
  catch{msg.textContent='A tela foi limpa, mas o encerramento não foi confirmado. Se necessário, solicite a revogação à clínica.';}
 });
 window.addEventListener('pagehide',()=>clear());
 window.addEventListener('pageshow',e=>{if(e.persisted)read(true)});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){if(!view.hidden)clear();}else read(true);});
 read(true);
})();
