(() => {
'use strict';
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,run,cls='rw-book-secondary')=>{const e=n('button',text,cls);e.type='button';e.addEventListener('click',run);return e;};
const current=()=>typeof clinicaId!=='undefined'&&!!clinicaId&&typeof currentUser!=='undefined'&&!!currentUser?.id&&
 (typeof _ehAdminGeral!=='function'||!_ehAdminGeral());
const same=s=>s&&current()&&s.clinic===clinicaId&&s.uid===currentUser.id;
const day=v=>v.split('-').reverse().join('/');
const pro=id=>(typeof profissionais!=='undefined'?profissionais:[]).find(p=>String(p.id)===String(id))?.nome||'Profissional';
async function api(s,action,extra={}){
 const {data}=await _sb.auth.getSession();
 if(!same(s)||!data?.session?.access_token)throw Error('Sessão não confirmada.');
 const r=await fetch('/api/agendamento-online',{method:'POST',cache:'no-store',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
  body:JSON.stringify({mode:'staff',clinic:s.clinic,action,...extra})});
 const b=await r.json();
 if(!r.ok||!b?.ok||!same(s))throw Error(b?.error||'Solicitação não confirmada.');
 return b;
}
async function refreshAgenda(s,id){
 if(!same(s)||typeof id!=='string'||!/^\d{1,18}$/.test(id))return false;
 try{
  const r=await _sb.from('agendamentos').select('*').eq('clinica_id',s.clinic).eq('id',id).maybeSingle();
  if(r.error||!r.data||!same(s)||r.data.clinica_id!==s.clinic)return false;
  if(!agendamentos.some(a=>String(a.id)===id))agendamentos.push(r.data);
  agendamentos.sort((a,b)=>(a.data+a.horario).localeCompare(b.data+b.horario));
  renderLista();renderCalendario();renderHomeStats();return true;
 }catch{return false;}
}
function init(){
 const anchors=[document.querySelector('#cal-card .rw-cal-heading'),document.querySelector('#tab-lista .section-header')].filter(Boolean);
 if(!anchors.length||typeof HTMLDialogElement==='undefined')return;
 const d=n('dialog',null,'rw-book-dialog');d.id='rw-book-staff';d.setAttribute('aria-labelledby','rw-book-staff-title');
 const top=n('div',null,'rw-book-title'),title=n('h2','Agendamento online'),info=n('p'),body=n('div');
 title.id='rw-book-staff-title';info.setAttribute('role','status');top.append(title,btn('Fechar',()=>d.close()));
 d.append(top,n('p','Libere avaliações de 30 minutos. Pedidos só entram na agenda após confirmação da equipe; nenhuma mensagem é enviada.'),info,body);
 document.body.append(d);let scope=null,busy=false;
 const tell=t=>{info.textContent=t;};
 const togg=v=>body.querySelectorAll('button,input,select').forEach(x=>x.disabled=v);
 d.addEventListener('close',()=>{scope=null;body.replaceChildren();tell('');});
 async function act(action,extra={},msg=''){
  if(busy||!same(scope))return;
  const s=scope;busy=true;togg(true);tell('Conferindo…');
  try{
   const r=await api(s,action,extra);
   if(action==='confirmar'&&!(await refreshAgenda(s,r.appointment)))msg='Pedido confirmado. Atualize a agenda para ver o registro.';
   const state=action==='listar'?r:await api(s,'listar');
   if(d.open&&s===scope){draw(state);tell(msg||(state.enabled?'Agendamento online ativo.':'Agendamento online pausado.'));}
  }catch(e){
   if(d.open&&s===scope){if(!body.childElementCount)body.append(btn('Tentar novamente',()=>act('listar')));tell(e.message);togg(false);}
  }finally{busy=false;}
 }
 function draw(data){
  body.replaceChildren();
  const tools=n('div',null,'rw-book-actions');tools.append(btn('Atualizar',()=>act('listar')));
  if(data.owner)tools.append(data.enabled?
    btn('Pausar link',()=>{if(confirm('Retirar o link público e recusar os pedidos pendentes?'))act('pausar',{},'Link pausado e revogado.');}):
    btn('Ativar link',()=>{if(confirm('Ativar um link público apenas com os horários que você escolher?'))act('ativar',{},'Link público ativado.');},'rw-book-primary'));
  body.append(tools);
  if(!data.enabled){body.append(n('p','Nenhum horário é oferecido enquanto o link estiver pausado.'));return;}
  if(data.owner&&data.link){
   const a=n('a',null,'rw-book-link');a.href=new URL('agendamento-online.html#'+data.link,location.href).href;a.textContent=a.href;
   a.rel='noopener noreferrer';a.target='_blank';
   body.append(n('h3','Link público'),a,btn('Copiar link',async()=>{try{await navigator.clipboard.writeText(a.href);tell('Link copiado.');}catch{tell('Selecione o endereço acima para copiar.');}}));
   const f=n('form',null,'rw-book-grid'),p=n('select'),date=n('input'),hour=n('select'),sub=n('button','Liberar horário','rw-book-primary rw-book-wide');
   p.id='rw-book-prof';date.id='rw-book-day';hour.id='rw-book-hour';date.type='date';p.required=date.required=hour.required=true;
   p.append(new Option('Selecione',''));hour.append(new Option('Selecione',''));
   for(const x of profissionais)if(x.clinica_id===scope.clinic&&Number.isSafeInteger(Number(x.id)))p.append(new Option(x.nome,String(x.id)));
   for(let h=0;h<24;h++)for(const m of ['00','30']){const v=String(h).padStart(2,'0')+':'+m;hour.append(new Option(v,v));}
   const label=(t,e,w)=>{const a=n('div',null,w),l=n('label',t);l.htmlFor=e.id;a.append(l,e);return a;};
   f.append(label('Profissional',p,'rw-book-wide'),label('Data (Brasília)',date),label('Horário',hour),sub);
   f.addEventListener('submit',e=>{e.preventDefault();act('publicar',{prof:Number(p.value),date:date.value,time:hour.value},'Horário liberado.');});
   body.append(n('h3','Liberar horário'),f);
  }
  body.append(n('h3','Solicitações pendentes'));
  if(!data.requests.length)body.append(n('p','Nenhuma solicitação pendente.'));
  for(const r of data.requests){
   const row=n('div',null,'rw-book-item'),desc=n('div'),choices=n('div',null,'rw-book-actions');
   desc.append(n('strong',r.name),n('div',day(r.date)+' às '+r.time+' · '+pro(r.professional)),n('div','Telefone: '+r.phone));
   choices.append(btn('Confirmar',()=>{if(confirm('Gravar o horário na agenda da clínica?'))act('confirmar',{item:r.id},'Pedido confirmado.');},'rw-book-primary'),
    btn('Recusar',()=>{if(confirm('Recusar este pedido?'))act('recusar',{item:r.id},'Pedido recusado.');}));
   row.append(desc,choices);body.append(row);
  }
  body.append(n('h3','Horários liberados'));
  if(!data.slots.length)body.append(n('p','Nenhum horário publicado.'));
  for(const s of data.slots){
   const row=n('div',null,'rw-book-item');row.append(n('span',day(s.date)+' às '+s.time+' · '+pro(s.professional)));
   if(data.owner)row.append(btn('Retirar',()=>{if(confirm('Retirar o horário e recusar seu pedido pendente, se existir?'))act('retirar',{item:s.id},'Horário retirado.');}));
   body.append(row);
  }
 }
 for(const a of anchors)a.append(btn('Agenda online',()=>{
   if(!current()||busy||d.open)return;scope={clinic:clinicaId,uid:currentUser.id};d.showModal();act('listar');
 },'btn-secondary rw-book-entry'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
