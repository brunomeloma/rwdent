/* RWDent • Agenda 2026. Apresentação, navegação e filtros. As rotinas
 * existentes de cadastro, edição e presença continuam responsáveis pelos dados. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const statusLabels={agendado:'A confirmar',confirmado:'Confirmado',compareceu:'Compareceu',faltou:'Faltou',remarcado:'Remarcado',cancelado:'Cancelado'};
  const icon=(name)=>{const i=document.createElement('i');i.className='ti ti-'+name;i.setAttribute('aria-hidden','true');return i};
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e};
  const button=(cls,text,handler)=>{const e=node('button',cls,text);e.type='button';e.addEventListener('click',handler);return e};
  const dateAt=(iso)=>new Date(iso+'T12:00:00');
  function offset(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
  function dateText(d,opts){return new Intl.DateTimeFormat('pt-BR',opts).format(d)}
  function capitalize(s){return s.charAt(0).toUpperCase()+s.slice(1)}
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function time(a){return String(a.horario||'--:--').slice(0,5)}
  function state(a){return agStatusInfo(a).k}
  function week(d){const start=calWeekStart(d);return Array.from({length:7},(_,n)=>offset(start,n))}
  function byDate(list,iso){return list.filter(a=>a.data===iso).sort((a,b)=>time(a).localeCompare(time(b))||String(a.nome||'').localeCompare(String(b.nome||''),'pt-BR'))}
  function chosenProf(){const p=$('cal-prof')?.value;return p?Number(p):null}
  function results(){
    const prof=chosenProf(),q=norm($('rw-cal-search')?.value).trim(), filter=$('rw-cal-status')?.value||'';
    return agendamentos.filter(a=>(prof===null||String(a.prof_id)===String(prof))&&(!filter||state(a)===filter)&&(!q||norm([a.nome,a.procedimento,a.prof_nome,a.horario].join(' ')).includes(q)));
  }
  function setDate(iso,view){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso)))return;const d=dateAt(iso);if(!Number.isFinite(d.getTime()))return;calRef=d;if(view)window.calSetView(view);else window.renderCalendario();}
  function schedule(iso,hour=''){calOpenNewAppt(iso,hour,chosenProf())}
  function appendBadge(e,a){const k=state(a);const badge=node('span','rw-cal-badge rw-cal-'+k,statusLabels[k]||statusLabels.agendado);e.append(badge)}
  function eventCard(a,compact=false){
    const card=button('rw-cal-event rw-cal-'+state(a)+(compact?' rw-cal-compact':''),'',ev=>calOpenEvent(ev,a.id));
    card.setAttribute('aria-label',time(a)+' '+String(a.nome||'Consulta')+' — '+(statusLabels[state(a)]||'Agendado')+'. Abrir atendimento');
    const meta=node('div','rw-cal-event-info');meta.append(node('strong','rw-cal-patient',a.nome||'Consulta'),node('span','rw-cal-procedure',a.procedimento||'Consulta'));
    if(a.prof_nome)meta.append(node('span','rw-cal-prof-label',a.prof_nome));
    const clock=node('span','rw-cal-event-time',time(a));card.append(clock,meta);appendBadge(card,a);return card;
  }
  function emptyDay(container,iso){
    const box=node('div','rw-cal-empty');box.append(icon('calendar-event'),node('strong','','Nenhum atendimento encontrado'),node('p','','Escolha outra data, ajuste os filtros ou crie um agendamento.'));
    const b=button('rw-cal-secondary','Novo agendamento',()=>schedule(iso));box.append(b);container.append(box);
  }
  function summary(container,list,period){container.replaceChildren();const wrap=node('div','rw-cal-summary');wrap.setAttribute('aria-label','Resumo '+period);const counts={total:list.length,confirmado:0,compareceu:0,agendado:0,faltou:0,cancelado:0,remarcado:0};
    list.forEach(a=>counts[state(a)]=(counts[state(a)]||0)+1);
    [{n:counts.total,l:'Consultas',k:'total'},{n:counts.confirmado+counts.compareceu,l:'Confirm. / feitos',k:'confirmado'},{n:counts.agendado,l:'A confirmar',k:'agendado'},{n:counts.faltou+counts.cancelado,l:'Faltas / canc.',k:'faltou'}].forEach(m=>{const cell=node('div','rw-cal-metric rw-cal-'+m.k);cell.append(node('strong','',m.n),node('span','',m.l));wrap.append(cell)});container.append(wrap);
  }
  function strip(container,list){
    const section=node('div','rw-cal-strip');section.setAttribute('aria-label','Escolher dia desta semana');
    for(const d of week(calRef)){const iso=calISO(d),n=byDate(list,iso).length;const b=button('rw-cal-daychip','',()=>setDate(iso,'dia'));if(iso===calISO(calRef))b.classList.add('selected');if(iso===hoje())b.classList.add('today');b.setAttribute('aria-pressed',String(iso===calISO(calRef)));b.setAttribute('aria-label',dateText(d,{weekday:'long',day:'numeric',month:'long'})+', '+n+' atendimento(s)');b.append(node('span','rw-cal-dow',dateText(d,{weekday:'short'}).replace('.','')),node('strong','',d.getDate()),node('span','rw-cal-count',n?String(n):'·'));section.append(b)}
    container.append(section);
  }
  function dayList(container,list,iso){
    const head=node('div','rw-cal-section-head');const left=node('div');left.append(node('h3','',iso===hoje()?'Atendimentos de hoje':'Atendimentos do dia'));head.append(left,node('span','rw-cal-small',''+list.length+' atendimento(s)'));container.append(head);
    const groups=[['Manhã',a=>Number(time(a).slice(0,2))<12],['Tarde e noite',a=>Number(time(a).slice(0,2))>=12],['Sem horário',a=>!/^\d{2}:\d{2}$/.test(time(a))]];
    if(!list.length)emptyDay(container,iso);
    else for(const [label,test] of groups){const rows=list.filter(a=>label==='Sem horário'?test(a):/^\d{2}:\d{2}$/.test(time(a))&&test(a));if(!rows.length)continue;const group=node('section','rw-cal-daygroup');group.append(node('div','rw-cal-group-label',label));rows.forEach(a=>group.append(eventCard(a)));container.append(group)}
    const tools=node('details','rw-cal-times');const sum=node('summary','','Escolher horário para agendar');sum.prepend(icon('clock'));tools.append(sum,node('p','rw-cal-small','Atalhos de horário. A disponibilidade é conferida ao salvar, conforme o profissional.'));const grid=node('div','rw-cal-hour-grid');
    for(let m=CAL_START_MIN;m<CAL_END_MIN;m+=30){const hour=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');grid.append(button('rw-cal-hour',hour,()=>schedule(iso,hour)))}tools.append(grid);container.append(tools);
  }
  function weekly(container,list){
    const grid=node('section','rw-cal-week');grid.setAttribute('aria-label','Atendimentos da semana');
    for(const d of week(calRef)){const iso=calISO(d),rows=byDate(list,iso),col=node('article','rw-cal-week-col');if(iso===hoje())col.classList.add('today');
      const head=button('rw-cal-week-head','',()=>setDate(iso,'dia'));head.append(node('span','',capitalize(dateText(d,{weekday:'short'}).replace('.',''))),node('strong','',d.getDate()),node('small','',rows.length+' atendimento(s)'));head.setAttribute('aria-label','Ver '+dateText(d,{weekday:'long',day:'numeric',month:'long'}));col.append(head);
      const events=node('div','rw-cal-week-events');if(rows.length)rows.forEach(a=>events.append(eventCard(a,true)));else events.append(node('p','rw-cal-week-empty','Sem agendamentos'));col.append(events);
      const add=button('rw-cal-week-add','Agendar',()=>schedule(iso));add.prepend(icon('plus'));add.setAttribute('aria-label','Agendar em '+dateText(d,{day:'numeric',month:'long'}));col.append(add);grid.append(col);
    }container.append(grid);
  }
  function monthly(container,list){
    const yr=calRef.getFullYear(),mo=calRef.getMonth(),start=new Date(yr,mo,1,12),last=new Date(yr,mo+1,0,12),grid=node('section','rw-cal-month');grid.setAttribute('aria-label','Calendário do mês');
    DAYS_PT.forEach(day=>grid.append(node('div','rw-cal-month-dow',day)));
    const first=offset(start,-start.getDay()),end=offset(last,6-last.getDay());for(let d=new Date(first);d<=end;d=offset(d,1)){const iso=calISO(d),rows=byDate(list,iso);const cell=button('rw-cal-month-cell','',()=>setDate(iso,'dia'));if(d.getMonth()!==mo)cell.classList.add('out');if(iso===hoje())cell.classList.add('today');if(iso===calISO(calRef))cell.classList.add('selected');
      cell.setAttribute('aria-label',dateText(d,{weekday:'long',day:'numeric',month:'long'})+', '+rows.length+' atendimento(s)');
      const top=node('div','rw-cal-month-top');top.append(node('strong','',d.getDate()));if(rows.length)top.append(node('small','rw-cal-month-count',rows.length));cell.append(top);
      if(rows.length){const markers=node('div','rw-cal-month-markers');rows.slice(0,2).forEach(a=>{const m=node('span','rw-cal-month-marker rw-cal-'+state(a),time(a)+' '+(a.nome||'Consulta'));markers.append(m)});if(rows.length>2)markers.append(node('span','rw-cal-month-more','+'+(rows.length-2)+' mais'));cell.append(markers)}
      grid.append(cell);
    }container.append(grid);
    const hint=node('p','rw-cal-small rw-cal-month-hint','Toque em um dia para ver seus atendimentos ou agendar uma consulta.');container.append(hint);
  }

  // A agenda comercial lê o estado já carregado. Nunca envia mensagens,
  // altera registros ou inclui informações de tratamento no rascunho.
  const queueState={scope:'',open:''};
  const scopeKey=()=>clinicaId && currentUser?.id ? String(clinicaId)+'|'+String(currentUser.id) : '';
  function sameClinic(row){
    return !!clinicaId && row?.clinica_id!=null && String(row.clinica_id)===String(clinicaId);
  }
  function phoneForDraft(value){
    const raw=String(value||'').trim();
    if(!/^\+?[0-9() .-]+$/.test(raw))return '';
    const digits=raw.replace(/\D/g,'');
    // Um número local com DDD 55 ainda precisa do código do país.
    const mobile=/^[1-9]\d(?:[2-5]\d{7}|9\d{8})$/;
    if(!raw.startsWith('+')&&mobile.test(digits))return '55'+digits;
    if(digits.startsWith('55')&&mobile.test(digits.slice(2)))return digits;
    return '';
  }
  function shortDate(iso){
    return /^\d{4}-\d{2}-\d{2}$/.test(String(iso||''))?String(iso).split('-').reverse().join('/'):'';
  }
  function queueAppointments(){
    const today=hoje(),tomorrow=calISO(offset(dateAt(today),1)),prof=chosenProf();
    return agendamentos.filter(a=>sameClinic(a)&&[today,tomorrow].includes(a.data)&&['agendado','confirmado'].includes(state(a))&&(prof===null||String(a.prof_id)===String(prof)))
      .slice().sort((a,b)=>a.data.localeCompare(b.data)||time(a).localeCompare(time(b)));
  }
  function quoteAccess(){
    return typeof _titularDaClinica==='function'&&_titularDaClinica()&&typeof _financeiroCarregado!=='undefined'&&_financeiroCarregado;
  }
  function quoteGroups(){
    if(!quoteAccess())return [];
    const patients=new Map(pacientes.filter(p=>sameClinic(p)&&!p.arquivado&&p.id!=null).map(p=>[String(p.id),p]));
    const groups=new Map();
    for(const sale of vendas){
      if(sale?.status!=='orcamento'||sale.pacienteId==null||!Array.isArray(sale.itens)||!sale.itens.length)continue;
      const id=String(sale.pacienteId),patient=patients.get(id);if(!patient)continue;
      // As vendas vêm do registro financeiro já carregado para a clínica.
      // Caso uma linha também carregue um escopo próprio, ele deve conferir.
      const rowClinic=sale.clinica_id??sale.clinicaId;if(rowClinic!=null&&String(rowClinic)!==String(clinicaId))continue;
      if(!groups.has(id))groups.set(id,{patient,count:0,valid:0,oldest:'9999-99-99'});
      const group=groups.get(id);group.count++;
      const date=String(sale.data||'').slice(0,10),validade=String(sale.validade||'').slice(0,10);
      if(shortDate(date)&&date<group.oldest)group.oldest=date;
      if(!sale.validade||(shortDate(validade)&&validade>=hoje()))group.valid++;
    }
    return [...groups.values()].sort((a,b)=>Number(!!b.valid)-Number(!!a.valid)||a.oldest.localeCompare(b.oldest)||String(a.patient.nome||'').localeCompare(String(b.patient.nome||''),'pt-BR'));
  }
  function draft(container,phone,message,stillAllowed){
    if(!stillAllowed()||!phone)return;
    const old=container.querySelector('.rw-cal-draft');if(old){old.remove();return;}
    const box=node('div','rw-cal-draft'),area=node('textarea','rw-cal-draft-text');area.value=message;area.readOnly=true;area.rows=3;area.setAttribute('aria-label','Prévia da mensagem');
    const link=node('a','rw-cal-secondary','Abrir WhatsApp para revisar');link.target='_blank';link.rel='noopener noreferrer';
    // No outbound navigation on opening preview. Prepare the link only for
    // the explicit user action; the messaging app still requires Send.
    link.href='https://wa.me/'+phone+'?text='+encodeURIComponent(message);
    link.addEventListener('click',e=>{if(!stillAllowed())e.preventDefault()});
    const close=button('rw-cal-secondary','Fechar prévia',()=>box.remove());
    box.append(node('strong','','Rascunho · não enviado'),area,node('p','rw-cal-small','Confira o destinatário e envie somente pelo WhatsApp.'),link,close);container.append(box);area.focus({preventScroll:true});
  }
  function queueRow(label,sub){
    const article=node('article','rw-cal-follow-row'),content=node('div','rw-cal-follow-copy'),action=node('div','rw-cal-follow-actions');
    content.append(node('strong','',label),node('span','',sub));article.append(content,action);return {article,action};
  }
  function queueApptRow(a,scope){
    const pending=state(a)==='agendado',when=shortDate(a.data),hour=time(a),today=a.data===hoje();
    const {article,action}=queueRow(a.nome||'Atendimento',(today?'Hoje':'Amanhã')+' · '+hour+' · '+(pending?'A confirmar':'Confirmado'));
    const live=()=>scopeKey()===scope&&queueAppointments().includes(a);
    action.append(button('rw-cal-secondary','Abrir atendimento',ev=>{if(live())calOpenEvent(ev,a.id)}));
    const p=pacientes.find(row=>sameClinic(row)&&!row.arquivado&&a.paciente_id!=null&&String(row.id)===String(a.paciente_id));
    const phoneNow=()=>phoneForDraft(p?.telefone||a.telefone),phone=phoneNow();
    const now=new Date(),minute=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    const future=!today||hour>=minute;
    if(phone&&when&&/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)&&future){
      const msg=pending?'Olá! Você confirma seu horário em '+when+', às '+hour+'? Se precisar remarcar, pode nos avisar por aqui.':'Olá! Passando para lembrar do seu horário em '+when+', às '+hour+'. Se precisar remarcar, pode nos avisar por aqui.';
      action.append(button('rw-cal-secondary',pending?'Preparar confirmação':'Preparar lembrete',()=>draft(article,phone,msg,()=>live()&&phoneNow()===phone)));
    }else if(!phone)action.append(node('span','rw-cal-small','Sem telefone válido'));
    return article;
  }
  function queueQuoteRow(item,scope){
    const p=item.patient,{article,action}=queueRow(p.nome||'Paciente',item.count+' orçamento(s) em aberto'+(item.valid===0?' · validade vencida ou não verificável':''));
    const live=()=>scopeKey()===scope&&quoteGroups().some(g=>g.patient===p);
    action.append(button('rw-cal-secondary','Ver orçamentos',()=>{
      if(!live())return;
      switchTab('pacientes');selectPatient(p.id);renderPatientDetail('orcamentos');
    }));
    const phone=phoneForDraft(p.telefone);
    if(phone&&item.valid)action.append(button('rw-cal-secondary','Preparar retorno',()=>draft(article,phone,'Olá! Ficou alguma dúvida sobre a proposta que conversamos? Se quiser, podemos falar por aqui.',()=>live()&&phoneForDraft(p.telefone)===phone&&quoteGroups().some(g=>g.patient===p&&g.valid))));
    else if(!phone)action.append(node('span','rw-cal-small','Sem telefone válido'));
    return article;
  }
  function agendaFollowups(root){
    const scope=scopeKey();if(!scope)return;
    if(queueState.scope!==scope){queueState.scope=scope;queueState.open='';}
    const appts=queueAppointments(),pending=appts.filter(a=>state(a)==='agendado').length,quotes=quoteGroups(),access=quoteAccess();
    const panel=node('section','rw-cal-followup');panel.setAttribute('aria-label','Acompanhamento da clínica');
    const heading=node('div','rw-cal-follow-head');heading.append(node('h3','','Acompanhamento da clínica'),node('p','rw-cal-small','Organize confirmações, lembretes e retornos em um só lugar.'));panel.append(heading);
    const actions=node('div','rw-cal-follow-tabs'),content=node('div','rw-cal-follow-content');content.id='rw-cal-follow-content';
    const tabs=[];
    function showQueue(id,focus=false){
      queueState.open=id;content.replaceChildren();content.hidden=!id;
      tabs.forEach(bt=>bt.setAttribute('aria-expanded',String(bt.dataset.queue===id)));
      if(!id)return;
      if(id==='agenda'){
        content.append(node('p','rw-cal-small','Consultas de hoje e amanhã'+(chosenProf()===null?'.':' para o profissional selecionado.')+' Abra o atendimento para registrar a confirmação.'));
        if(!appts.length)content.append(node('p','rw-cal-small','Nenhum atendimento para confirmar ou lembrar neste período.'));
        appts.forEach(a=>content.append(queueApptRow(a,scope)));
      }else if(access){
        content.append(node('p','rw-cal-small','Pacientes com propostas ainda em aberto. Não inclui vendas concluídas ou canceladas.'));
        if(!quotes.length)content.append(node('p','rw-cal-small','Nenhum paciente com proposta em aberto.'));
        quotes.forEach(g=>content.append(queueQuoteRow(g,scope)));
      }
      if(focus){content.tabIndex=-1;content.focus({preventScroll:true});}
    }
    const addTab=(id,label,n)=>{const b=button('rw-cal-secondary rw-cal-follow-tab','',()=>showQueue(queueState.open===id?'':id,true));
      b.dataset.queue=id;b.setAttribute('aria-controls',content.id);b.append(node('span','',label),node('strong','rw-cal-follow-count',n));tabs.push(b);actions.append(b);};
    addTab('agenda','Hoje e amanhã · a confirmar',pending);
    if(access)addTab('orc','Pacientes com orçamento em aberto',quotes.length);
    panel.append(actions,content);root.append(panel);
    showQueue(queueState.open==='orc'&&!access?'':queueState.open);
  }

  window.calSetView=function(v,render=true){
    if(!['dia','semana','mes'].includes(v))return;
    if(!render&&v==='semana'&&window.matchMedia('(max-width:768px)').matches)v='dia';
    calView=v;
    document.querySelectorAll('#cal-card .cal-view-btn').forEach(b=>{const on=b.dataset.view===v;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))});
    const mob=$('cal-view-mobile');if(mob)mob.value=v;
    if(render)window.renderCalendario();
  };
  window.calNavigate=function(dir){
    const d=new Date(calRef);if(calView==='mes'){const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+dir);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));}else d.setDate(d.getDate()+dir*(calView==='semana'?7:1));calRef=d;window.renderCalendario();
  };
  window.calNewQuick=function(){schedule(calISO(calRef))};
  window.renderCalendario=function(){
    const body=$('cal-body'),slot=$('cal-summary-slot'),range=$('cal-range');if(!body||!slot)return;
    const list=results(),iso=calISO(calRef);let period='do dia',filtered=byDate(list,iso);
    if(calView==='semana'){const days=week(calRef),start=calISO(days[0]),end=calISO(days[6]);filtered=list.filter(a=>a.data>=start&&a.data<=end);period='da semana';if(range)range.textContent=dateText(days[0],{day:'numeric',month:'short'})+' – '+dateText(days[6],{day:'numeric',month:'short',year:'numeric'});}
    else if(calView==='mes'){const prefix=iso.slice(0,7);filtered=list.filter(a=>String(a.data||'').startsWith(prefix+'-'));period='do mês';if(range)range.textContent=capitalize(dateText(calRef,{month:'long',year:'numeric'}));}
    else if(range)range.textContent=capitalize(dateText(calRef,{weekday:'long',day:'numeric',month:'long',year:'numeric'}));
    const picker=$('rw-cal-date');if(picker)picker.value=iso;
    summary(slot,filtered,period);agendaFollowups(slot);body.replaceChildren();
    const status=$('rw-cal-status');const search=$('rw-cal-search');if(status?.value||search?.value?.trim()){const notice=node('div','rw-cal-filter-active',filtered.length+' atendimento(s) no filtro');const clear=button('rw-cal-clear','Limpar filtros',()=>{if(status)status.value='';if(search)search.value='';window.renderCalendario()});notice.append(clear);body.append(notice)}
    if(calView==='dia'){strip(body,list);dayList(body,filtered,iso)}
    else if(calView==='semana')weekly(body,list);else monthly(body,list);
    body.scrollTop=0;body.scrollLeft=0;
  };
  const card=$('cal-card');if(card){
    $('rw-cal-date')?.addEventListener('change',e=>setDate(e.target.value));
    $('rw-cal-search')?.addEventListener('input',()=>window.renderCalendario());
    $('rw-cal-status')?.addEventListener('change',()=>window.renderCalendario());
  }
  // The initial app setup invokes calSetView('semana', false). Match the small display without removing any manual view.
  if(window.matchMedia('(max-width:768px)').matches){window.calSetView('dia',false);$('rw-cal-extra-filters')?.removeAttribute('open');}
})();
