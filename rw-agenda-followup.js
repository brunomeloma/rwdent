/* Agenda de acompanhamento: somente leitura e rascunhos manuais. */
(() => {
  'use strict';
  const same = (a,b) => a != null && b != null && String(a) === String(b);
  const sameClinic = (row,cid) => same(row?.clinica_id,cid);
  const day = v => /^(\d{4})-(\d{2})-(\d{2})$/.test(v || '') ? v : '';
  const time = v => /^(?:[01]\d|2[0-3]):[0-5]\d(?:$|:[0-5]\d(?:\.\d+)?$)/.test(v || '') ? String(v).slice(0,5) : '';
  const first = value => String(value || '').trim().split(/\s+/)[0] || '';
  const period = (a,b,c) => Boolean(a && b && c && a >= b && a <= c);
  const prettyDate = value => day(value).split('-').reverse().join('/');
  const inactive = new Set(['cancelado','remarcado']);
  const pending = new Set(['','agendado','pendente']);
  const appointmentKey = row => [row.id,row.data,row.horario,row.prof_id ?? '',row.duracao ?? ''].join('|');
  const normalized = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const sortAppt = (a,b) => (a.data+' '+a.horario).localeCompare(b.data+' '+b.horario);
  const start = row => Date.parse(day(row.data)+'T'+time(row.horario)+':00Z');
  const duration = row => Number.isFinite(+row.duracao)&&+row.duracao>0&&+row.duracao<=1440 ? +row.duracao : 30;
  const hasOverlap = (slot, other) => {
    const s=start(slot),o=start(other);
    return Number.isFinite(s)&&Number.isFinite(o)&&s<o+duration(other)*60000&&o<s+duration(slot)*60000;
  };
  function snapshot({ cid, appointments, wait, startDate, until, since, current, status, phone, contact }) {
    const all=appointments.filter(a=>sameClinic(a,cid));
    const future=a=>a.data>startDate||(a.data===startDate&&time(a.horario)>=current);
    const scheduled=all.filter(a=>day(a.data)&&time(a.horario));
    const upcoming=scheduled.filter(a=>period(a.data,startDate,until)&&future(a)&&pending.has(status(a))).sort(sortAppt);
    const absent=scheduled.filter(a=>period(a.data,since,startDate)&&status(a)==='faltou'&&!scheduled.some(b=>
      !same(a.id,b.id)&&same(a.paciente_id,b.paciente_id)&&sortAppt(b,a)>0&&!inactive.has(status(b))
    )).sort((a,b)=>sortAppt(b,a));
    const candidates=wait.filter(le=>sameClinic(le,cid));
    const seen=new Set();
    const vacancies=scheduled.filter(a=>period(a.data,startDate,until)&&future(a)&&status(a)==='cancelado'&&a.prof_id!=null)
      .sort(sortAppt).filter(slot=>{
        const key=[slot.data,time(slot.horario),slot.prof_id].join('|');
        if(seen.has(key))return false;
        if(all.some(other=>!inactive.has(status(other))&&(other.prof_id==null||same(slot.prof_id,other.prof_id))&&hasOverlap(slot,other)))return false;
        seen.add(key);return true;
      }).map(slot=>{
        const people=candidates.filter(le=>phone(contact(le))&&(!le.profissional_id||same(le.profissional_id,slot.prof_id))&&
          !all.some(other=>same(other.paciente_id,le.paciente_id)&&future(other)&&!inactive.has(status(other))&&hasOverlap(slot,other))
        ).sort((a,b)=>Number(same(b.profissional_id,slot.prof_id))-Number(same(a.profissional_id,slot.prof_id))||
          Number(Boolean(normalized(b.procedimento)&&normalized(b.procedimento)===normalized(slot.procedimento)))-
          Number(Boolean(normalized(a.procedimento)&&normalized(a.procedimento)===normalized(slot.procedimento)))||
          String(a.created_at||'').localeCompare(String(b.created_at||'')));
        return {slot,people};
      });
    return {upcoming,absent,vacancies,candidates};
  }
  function draft(kind,person,slot,clinic) {
    const hello=first(person.nome)?'Olá, '+first(person.nome)+'!':'Olá!';
    const intro=hello+' Aqui é da clínica '+(String(clinic||'').trim()||'que fez o seu atendimento')+'.';
    const when=slot?prettyDate(slot.data)+' às '+time(slot.horario):'';
    if(kind==='confirm')return intro+'\n\nSeu horário é em '+when+'. Você pode confirmar a presença ou nos avisar se precisar remarcar?';
    if(kind==='reschedule')return intro+'\n\nVocê gostaria que a gente verificasse um novo horário para o seu atendimento? Se quiser, diga quais dias e horários prefere.';
    if(kind==='offer')return intro+'\n\nSurgiu uma possibilidade de encaixe em '+when+'. Você tem interesse? O horário não está reservado; nossa equipe confirma a disponibilidade antes de agendar.';
    return '';
  }

  if(typeof module!=='undefined'&&module.exports){module.exports={snapshot,draft,appointmentKey};return;}
  const mount = () => {
    if(!document.getElementById('tab-calendario'))return;
    const create=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
    const button=(label,action,primary=false)=>{const b=create('button',primary?'btn-primary':'btn-secondary',label);b.type='button';b.addEventListener('click',action);return b;};
    const two=n=>String(n).padStart(2,'0');
    const now=()=>{const d=new Date();return two(d.getHours())+':'+two(d.getMinutes());};
    const offset=n=>{const d=new Date();d.setDate(d.getDate()+n);return calISO(d);};
    const cleanPhone=raw=>rwAgendaPhone(raw);
    const status=a=>String(agGetStatus(a)||'').trim().toLowerCase();
    const contact=row=>row.telefone || (row.paciente_id == null ? '' : pacientes.find(p=>sameClinic(p,clinicaId)&&!p.arquivado&&same(p.id,row.paciente_id))?.telefone)||'';
    const getScope=()=>clinicaId&&currentUser?.id&&document.getElementById('app')?.style.display!=='none'?String(clinicaId)+'|'+currentUser.id:'';
    let owner='', mode='confirm', selected=null, returnFocus=null;
    const opened=new Set();
    const data=()=>snapshot({cid:clinicaId,appointments:agendamentos,wait:listaEspera,startDate:hoje(),until:offset(7),since:offset(-14),current:now(),status,phone:cleanPhone,contact});

    const dialog=create('dialog','rw-af-dialog');
    dialog.setAttribute('aria-labelledby','rw-af-title');
    const shell=create('div','rw-af-shell'), header=create('header','rw-af-header'), title=create('h2','','Acompanhamento da agenda');
    title.id='rw-af-title';
    const close=button('Fechar',()=>dialog.close());
    const body=create('section','rw-af-body');
    header.append(title,close);shell.append(header,body);dialog.append(shell);document.body.append(dialog);
    dialog.addEventListener('close',()=>{body.replaceChildren();selected=null;returnFocus?.focus();returnFocus=null;});
    const stable=()=>Boolean(owner&&owner===getScope()&&dialog.open);
    function open(trigger,initial){
      const scope=getScope();
      if(!scope||!dialog.showModal)return;
      if(owner!==scope){opened.clear();owner=scope;}
      returnFocus=trigger;mode=initial||'confirm';selected=null;
      dialog.showModal();render();
    }
    function render(focus=true){
      if(!stable()){if(dialog.open)dialog.close();return;}
      if(!focus&&body.querySelector('.rw-af-preview'))return;
      const {upcoming,absent,vacancies}=data();
      title.textContent='Acompanhamento da agenda';body.replaceChildren();
      body.append(create('p','rw-af-muted','Confira as pendências e prepare um rascunho de cada vez. O envio, a confirmação e a reserva continuam manuais.'));
      const filters=create('div','rw-af-tabs');
      filters.setAttribute('aria-label','Tipos de pendências');
      for(const [id,label,n] of [['confirm','A confirmar',upcoming.length],['reschedule','Faltas',absent.length],['offer','Encaixes',vacancies.length]]){
        const b=button(label+' · '+n,()=>{mode=id;selected=null;render();},mode===id);
        b.dataset.rwAfTab=id;b.setAttribute('aria-pressed',String(mode===id));filters.append(b);
      }
      body.append(filters);
      const nodes=create('div','rw-af-items');
      if(mode==='offer'){
        body.append(create('p','rw-af-muted','Cancelamentos com profissional definido nos próximos 7 dias. Confira a vaga na agenda antes de combinar. Abrir um rascunho não reserva o horário.'));
        if(!vacancies.length)nodes.append(create('p','rw-af-empty','Nenhum cancelamento elegível no período.'));
        for(const {slot,people} of vacancies){
          const row=create('section','rw-af-row rw-af-offer');
          row.append(create('h3','',prettyDate(slot.data)+' às '+time(slot.horario)+' · '+(slot.prof_nome||'Profissional agendado')));
          row.append(create('p','rw-af-muted',people.length?people.length+' contato(s) com telefone válido. Priorizamos profissional e procedimento compatíveis.':'Ninguém com telefone válido e profissional compatível na lista de espera.'));
          if(people.length){
            const drop=create('select','rw-af-select');
            drop.setAttribute('aria-label','Escolher pessoa da lista de espera');
            for(const person of people){
              const opt=create('option','',person.nome||'Sem nome');opt.value=String(person.id);drop.append(opt);
            }
            let id=selected?.key===appointmentKey(slot)?selected.id:null;
            if(id&&people.some(p=>same(p.id,id)))drop.value=String(id);
            drop.addEventListener('change',()=>{selected={key:appointmentKey(slot),id:drop.value};});
            row.append(drop,button('Revisar oferta',()=>showDraft('offer',people.find(p=>same(p.id,drop.value)),slot)));
            const next=opened.has('offer|'+appointmentKey(slot)+'|'+drop.value);
            if(next)row.append(create('p','rw-af-muted','Abertura solicitada nesta sessão. Aguarde resposta; não há envio registrado.'));
          }
          nodes.append(row);
        }
        nodes.append(button('Ir à lista de espera',()=>{dialog.close();switchTab('lista_espera');}));
      }else{
        const list=mode==='confirm'?upcoming:absent;
        body.append(create('p','rw-af-muted',mode==='confirm'?'Hoje e próximos 7 dias. Registre a confirmação na agenda somente após a resposta.':'Últimos 14 dias, sem atendimento posterior vinculado. Combine o novo horário antes de salvar a remarcação.'));
        if(!list.length)nodes.append(create('p','rw-af-empty','Nenhuma pendência neste período.'));
        for(const row of list){
          const item=create('article','rw-af-row');
          item.append(create('h3','',row.nome||'Sem nome'),create('p','rw-af-muted',prettyDate(row.data)+' às '+time(row.horario)+(row.prof_nome?' · '+row.prof_nome:'')));
          const next=opened.has(mode+'|'+appointmentKey(row)+'|'+row.id);
          if(next)item.append(create('p','rw-af-muted','Abertura solicitada nesta sessão. Aguarde resposta; não há envio registrado.'));
          const actions=create('div','rw-af-row-actions');
          if(cleanPhone(contact(row)))actions.append(button(mode==='confirm'?'Revisar confirmação':'Revisar remarcação',()=>showDraft(mode,row,row)));
          else actions.append(create('span','rw-af-muted','Telefone com DDD necessário.'));
          actions.append(button(mode==='confirm'?'Ver na agenda':'Abrir remarcação',()=>{
            if(!stable())return;
            dialog.close();
            if(mode==='reschedule'){switchTab('calendario');rwAgendaEdit(row.id,true);}
            else{const date=document.getElementById('filtro-data');if(date)date.value=row.data;const prof=document.getElementById('filtro-prof');if(prof)prof.value='';switchTab('lista');}
          }));
          item.append(actions);nodes.append(item);
        }
      }
      body.append(nodes);if(focus)filters.querySelector('[aria-pressed=true]')?.focus();
    }
    const fresh = (kind,person,slot) => {
      if(!stable()||!person||!slot)return false;
      const currentData=data();
      if(kind==='offer'){
        const match=currentData.vacancies.find(v=>appointmentKey(v.slot)===appointmentKey(slot));
        return match?.people.find(p=>same(p.id,person.id));
      }
      return (kind==='confirm'?currentData.upcoming:currentData.absent).find(p=>appointmentKey(p)===appointmentKey(slot)&&same(p.id,person.id));
    };
    function showDraft(kind,person,slot){
      const live=fresh(kind,person,slot), recipient=live&&cleanPhone(contact(live));
      if(!recipient){render();showToast('O contato ou o horário mudou. Confira novamente.','warn');return;}
      title.textContent='Revisar rascunho';
      const preview=create('div','rw-af-preview');
      const recipientLabel=create('p','rw-af-muted','Destinatário: '+(live.nome||'Sem nome')+' · +'+recipient);
      const privacy=create('p','rw-af-muted','Confira o destinatário. Evite incluir procedimento, diagnóstico ou outros dados clínicos.');
      const label=create('label','','Mensagem');label.htmlFor='rw-af-message';
      const input=create('textarea','');input.id='rw-af-message';input.rows=7;input.maxLength=1000;input.value=draft(kind,live,slot,clinicaData?.nome_cli);
      const ack=create('label','rw-af-check');
      const check=create('input');check.type='checkbox';
      ack.append(check,document.createTextNode(' Conferi o contato e quero abrir este rascunho no WhatsApp.'));
      const feedback=create('p','rw-af-muted');feedback.setAttribute('role','status');
      const actions=create('div','rw-af-row-actions');
      const go=button('Abrir rascunho no WhatsApp',()=>{
        const current=fresh(kind,person,slot);
        if(!current||cleanPhone(contact(current))!==recipient||String(current.nome||'')!==String(live.nome||'')){
          feedback.textContent='O contato ou o horário mudou. Volte e revise novamente.';go.disabled=true;return;
        }
        const msg=input.value.trim();
        if(!check.checked||!msg)return;
        const url='https://wa.me/'+recipient+'?text='+encodeURIComponent(msg);
        // Only the verified click opens the external page. No provider call,
        // no status write, no tracking beyond this view's memory.
        try{window.open(url,'_blank','noopener,noreferrer');}
        catch { feedback.textContent='Não foi possível abrir. Revise as permissões do navegador e tente novamente.';return;}
        opened.add(kind+'|'+appointmentKey(slot)+'|'+person.id);
        render();
        const result=create('p','rw-af-muted','Abertura solicitada. Envie no WhatsApp se estiver correto; o RWDent não registra envio ou confirmação.');
        result.setAttribute('role','status');body.prepend(result);
      },true);
      go.disabled=true;
      const update=()=>{go.disabled=!check.checked||!input.value.trim();};
      check.addEventListener('change',update);input.addEventListener('input',update);
      actions.append(button('Voltar às pendências',()=>render()),go);
      preview.append(recipientLabel,privacy,label,input,ack,feedback,actions);
      body.replaceChildren(preview);
      input.focus();
    }

    for(const [id,initial,label] of [['tab-calendario','confirm','Acompanhar pendências'],['tab-lista','confirm','Acompanhar pendências'],['tab-lista_espera','offer','Revisar encaixes']]){
      const parent=document.getElementById(id);if(!parent)continue;
      const holder=create('div','rw-af-entry');
      const b=button(label,()=>open(b,initial));
      holder.append(b);parent.prepend(holder);
    }
    // Close and scrub the preview on logout or a page navigation. No draft data
    // survive reload or cross clinic/identity boundaries.
    const app=document.getElementById('app');
    if(app)new MutationObserver(()=>{if(dialog.open&&!stable())dialog.close();}).observe(app,{attributes:true,attributeFilter:['style']});
    window.addEventListener('pagehide',()=>{if(dialog.open)dialog.close();opened.clear();owner='';});
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
