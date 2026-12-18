(() => {
 'use strict';
 const $=k=>document.getElementById('bk-'+k),uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const code=location.hash.slice(1),tell=t=>{$('info').textContent=t;};
 let draft=null,busy=false;
 const show=(k,on)=>{$(k).hidden=!on;};
 async function request(action,fields={}){
  const res=await fetch('/api/agendamento-online',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({mode:'public',action,code,...fields})});
  const b=await res.json();
  if(!res.ok||!b?.ok){const e=Error(b?.error||'Pedido não confirmado.');e.status=res.status;throw e;}
  return b;
 }
 async function load(){
  if(busy)return;
  if(!uuid.test(code)){tell('Link incompleto. Peça o endereço correto à clínica.');return;}
  busy=true;$('slot').disabled=$('name').disabled=$('phone').disabled=false;
  show('form',false);show('pedido',false);show('refresh',false);tell('Consultando horários…');
  try{
   const b=await request('listar');$('clinica').textContent=b.clinic||'Solicite um horário';
   const s=$('slot');s.replaceChildren(new Option('Escolha um horário',''));
   for(const h of b.slots||[])if(uuid.test(h.id)&&/^\d{4}-\d{2}-\d{2}$/.test(h.date)&&/^\d{2}:\d{2}$/.test(h.time))
    s.append(new Option(h.date.split('-').reverse().join('/')+' às '+h.time,h.id));
   const loaded=s.options.length>1;show('form',loaded);show('refresh',!loaded);tell(loaded?'Escolha um horário disponível.':'Nenhum horário disponível agora.');
  }catch(e){tell(e.message);show('refresh',true);}
  finally{busy=false;}
 }
 function status(b){
  const waiting=b.status==='pendente';
  let expiry='';
  try{expiry=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Fortaleza',dateStyle:'short',timeStyle:'short'}).format(new Date(b.expires));}catch{}
  show('form',false);show('pedido',waiting);show('refresh',!waiting);
  const labels={pendente:'Pedido recebido. Ainda não é consulta confirmada. Consulte a situação nesta página até '+expiry+' (Brasília).',
   confirmado:'A clínica confirmou seu horário.',recusado:'O pedido não foi confirmado pela clínica.',expirado:'O pedido expirou sem confirmação.'};
  tell(labels[b.status]||'Situação indisponível.');
  if(!waiting)draft=null;
 }
 $('form').addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  if(!draft)draft={key:crypto.randomUUID(),slot:$('slot').value,name:$('name').value.trim(),phone:$('phone').value};
  busy=true;$('slot').disabled=$('name').disabled=$('phone').disabled=$('submit').disabled=true;
  try{status(await request('solicitar',draft));$('name').value=$('phone').value='';}
  catch(err){
   if([400,404,409].includes(err.status)){
    draft=null;$('slot').disabled=$('name').disabled=$('phone').disabled=false;tell(err.message);
    if(err.status!==400){show('form',false);show('refresh',true);}
   }else tell('Envio não confirmado. Toque em Solicitar horário novamente para conferir o mesmo pedido.');
  }finally{busy=false;$('submit').disabled=false;}
 });
 $('status').addEventListener('click',async()=>{
  if(!draft||busy)return;busy=true;$('status').disabled=true;
  try{status(await request('estado',{key:draft.key}));}catch(e){tell(e.message);}
  finally{busy=false;$('status').disabled=false;}
 });
 $('refresh').addEventListener('click',load);load();
})();
