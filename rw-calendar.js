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
    [{n:counts.total,l:'Atendimentos',k:'total'},{n:counts.confirmado+counts.compareceu,l:'Confirm. / feitos',k:'confirmado'},{n:counts.agendado,l:'A confirmar',k:'agendado'},{n:counts.faltou+counts.cancelado,l:'Faltas / canc.',k:'faltou'}].forEach(m=>{const cell=node('div','rw-cal-metric rw-cal-'+m.k);cell.append(node('strong','',m.n),node('span','',m.l));wrap.append(cell)});container.append(wrap);
  }
  function strip(container,list){
    const section=node('div','rw-cal-strip');section.setAttribute('aria-label','Escolher dia desta semana');
    for(const d of week(calRef)){const iso=calISO(d),n=byDate(list,iso).length;const b=button('rw-cal-daychip','',()=>setDate(iso,'dia'));if(iso===calISO(calRef))b.classList.add('selected');if(iso===hoje())b.classList.add('today');b.setAttribute('aria-pressed',String(iso===calISO(calRef)));b.setAttribute('aria-label',dateText(d,{weekday:'long',day:'numeric',month:'long'})+', '+n+' atendimento(s)');b.append(node('span','rw-cal-dow',dateText(d,{weekday:'short'}).replace('.','')),node('strong','',d.getDate()),node('span','rw-cal-count',n?String(n):'·'));section.append(b)}
    container.append(section);
  }
  function dayList(container,list,iso){
    const head=node('div','rw-cal-section-head');const left=node('div');left.append(node('span','rw-cal-kicker','ATENDIMENTOS DO DIA'),node('h3','',capitalize(dateText(dateAt(iso),{weekday:'long',day:'numeric',month:'long'}))));head.append(left,node('span','rw-cal-small',''+list.length+' atendimento(s)'));container.append(head);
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
    summary(slot,filtered,period);body.replaceChildren();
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
