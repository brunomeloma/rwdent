/* RWDent: acompanhamento comercial somente leitura. Não grava rascunhos ou contatos. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.RW_BUDGET_PIPELINE=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const confirmed=new Set(['orcamento','odontograma','plano_tratamento']);
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const arr=x=>Array.isArray(x)?x:[];
  const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  function day(value){
    const d=typeof value==='string'?value.slice(0,10):'';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return '';
    const t=Date.parse(d+'T00:00:00Z');
    return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d?d:'';
  }
  const delta=(a,b)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
  const brDay=d=>d?d.split('-').reverse().join('/'):'—';
  function status(s){
    if(s.status==='orcamento')return 'aberto';
    if(!confirmed.has(s.origem))return '';
    if(s.status==='finalizada')return 'convertido';
    if(s.status==='cancelada'||s.status==='cancelado')return 'cancelado';
    return '';
  }
  function summarize({sales,patients,appointments,today,month='',year=''}){
    const now=day(today), patientsById=new Map(arr(patients).filter(p=>p?.id!=null&&!p.arquivado).map(p=>[String(p.id),p]));
    const appts=new Map();
    for(const a of arr(appointments)){
      const date=day(a?.date);
      if(!now||!date||date<now||a.patientId==null)continue;
      const key=String(a.patientId);
      if(!appts.has(key)||date<appts.get(key))appts.set(key,date);
    }
    const rows=[];
    for(const s of arr(sales)){
      if(!s||s.id==null)continue;
      const state=status(s), opened=day(s.data), until=day(s.validade);
      if(!state||((year||month)&&!opened)||(year&&opened.slice(0,4)!==year)||(month&&opened.slice(5,7)!==month))continue;
      const linked=s.pacienteId==null?null:patientsById.get(String(s.pacienteId));
      const appointment=linked?appts.get(String(linked.id))||'':'';
      const days=now&&until?delta(until,now):null;
      const pending=state==='aberto'&&(days!=null&&days<0?'vencido':days!=null&&days<=7?'vence':!appointment?'sem-retorno':'com-retorno');
      const amount=(typeof s.total==='number'||(typeof s.total==='string'&&/^\d+(?:\.\d+)?$/.test(s.total)))?Number(s.total):NaN;
      rows.push({id:s.id,patientId:linked?.id??null,name:s.pacienteNome||linked?.nome||'Paciente não vinculado',opened,until,appointment,days,state,pending,amount:Number.isFinite(amount)&&amount>=0?amount:null});
    }
    const opened=rows.filter(r=>r.state==='aberto').length,converted=rows.filter(r=>r.state==='convertido').length,cancelled=rows.filter(r=>r.state==='cancelado').length;
    const rank={vencido:0,vence:1,'sem-retorno':2,'com-retorno':3};
    rows.sort((a,b)=>(rank[a.pending]??4)-(rank[b.pending]??4)||(a.until||'9999').localeCompare(b.until||'9999')||b.opened.localeCompare(a.opened));
    return {rows,opened,converted,cancelled,rate:rows.length?Math.round(converted*100/rows.length):null};
  }
  const tags={vencido:'Validade vencida',vence:'Vence nos próximos 7 dias','sem-retorno':'Sem consulta futura','com-retorno':'Consulta futura registrada',convertido:'Convertido',cancelado:'Cancelado'};
  const cash=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  function render(el,data,actions){
    const digest=summarize(data);
    const instance=el._rwBudget||={filter:'aberto',search:'',limit:12};
    function paintList(){
      const rows=digest.rows.filter(r=>(instance.filter==='tudo'||r.state===instance.filter||r.pending===instance.filter||(instance.filter==='sem-retorno'&&r.state==='aberto'&&!r.appointment))&&(!norm(instance.search)||norm(r.name).includes(norm(instance.search))||String(r.id)===instance.search.trim()));
      const visible=rows.slice(0,instance.limit);
      el.querySelector('.rw-budget-rows').innerHTML=visible.map((r,i)=>`<li class="rw-budget-entry">
        <div><strong>${esc(r.name)}</strong><small>Orçamento #${esc(r.id)} · ${brDay(r.opened)}</small><small>Validade: ${brDay(r.until)}${r.appointment?' · Consulta futura: '+brDay(r.appointment):''}</small></div>
        <div><strong>${r.amount===null?'Valor não confirmado':cash.format(r.amount)}</strong><small class="rw-budget-tag" data-state="${esc(r.pending||r.state)}">${tags[r.pending||r.state]}</small></div>
        <div class="rw-budget-actions"><button class="btn-secondary" type="button" data-act="record" data-index="${i}">Ver registro</button>${r.patientId!=null?'<button class="btn-secondary" type="button" data-act="patient" data-index="'+i+'">Abrir orçamentos do paciente</button>':''}${r.state==='aberto'&&actions.followup?'<button class="btn-secondary" type="button" data-act="followup" data-index="'+i+'">Acompanhamento</button>':''}${r.patientId!=null&&r.state==='aberto'?'<button class="btn-secondary" type="button" data-act="schedule" data-index="'+i+'">Preparar agendamento</button>':''}</div>
      </li>`).join('');
      el.querySelector('.rw-budget-result').textContent=rows.length?(`Mostrando ${visible.length} de ${rows.length} orçamento(s).`):'Nenhum orçamento neste filtro.';
      el.querySelector('[data-more]').hidden=visible.length>=rows.length;
      el._rwBudgetVisible=visible;
    }
    el.innerHTML=`<section class="rw-budget-panel" aria-labelledby="rw-budget-title">
      <h3 id="rw-budget-title">Acompanhamento de orçamentos</h3>
      <p>Período de criação: o mesmo selecionado em Vendas e Orçamentos. Acompanhe pendências sem modificar os valores já registrados.</p>
      <div class="rw-budget-metrics">
        <span><strong>${digest.opened}</strong>Em aberto</span><span><strong>${digest.converted}</strong>Convertidos</span>
        <span><strong>${digest.cancelled}</strong>Cancelados</span><span><strong>${digest.rate===null?'—':digest.rate+'%'}</strong>Conversão do período</span>
      </div>
      <details><summary>Como a conversão é contada</summary><p>Orçamentos finalizados com origem comprovada de orçamento, plano ou odontograma, divididos pelo total de orçamentos identificáveis criados no período (inclusive abertos e cancelados). Vendas diretas e finalizadas antigas sem origem não entram. A consulta futura é apenas uma referência; não comprova que houve contato sobre a proposta.</p></details>
      <div class="rw-budget-controls"><label>Filtrar acompanhamento<select data-filter>
        <option value="aberto">Em aberto</option><option value="vencido">Validade vencida</option><option value="vence">Vence em até 7 dias</option><option value="sem-retorno">Sem consulta futura</option><option value="convertido">Convertidos</option><option value="cancelado">Cancelados</option><option value="tudo">Todos</option>
      </select></label><label>Buscar paciente ou número<input type="search" data-search placeholder="Nome ou número do orçamento"></label></div>
      <p class="rw-budget-result" role="status"></p><ul class="rw-budget-rows"></ul><button class="btn-secondary" type="button" data-more>Mostrar mais</button>
    </section>`;
    const filter=el.querySelector('[data-filter]'),search=el.querySelector('[data-search]');
    filter.value=instance.filter;search.value=instance.search;
    filter.addEventListener('change',()=>{instance.filter=filter.value;instance.limit=12;paintList();});
    search.addEventListener('input',()=>{instance.search=search.value;instance.limit=12;paintList();});
    el.querySelector('[data-more]').addEventListener('click',()=>{instance.limit+=12;paintList();});
    el.querySelector('.rw-budget-rows').addEventListener('click',event=>{
      const b=event.target.closest('button[data-act]'),r=b&&el._rwBudgetVisible[Number(b.dataset.index)];
      if(r&&['record','patient','schedule','followup'].includes(b.dataset.act))actions[b.dataset.act]?.(r);
    });
    paintList();
  }
  return {summarize,render};
});

if(typeof window!=='undefined'){
  // Bridge to already authenticated classic scripts. Reads only loaded data.
  document.addEventListener('DOMContentLoaded',()=>{
    const tab=document.getElementById('tab-vendas_fin');
    const metrics=document.getElementById('vendas-metrics'), table=document.getElementById('vendas-tbody');
    if(!tab||!metrics||!table)return;
    const panel=document.createElement('div');panel.id='rw-budget-pipeline';panel.hidden=true;metrics.after(panel);
    let lastScope='';
    function refresh(){
      const cid=typeof clinicaId==='undefined'?null:clinicaId,uid=typeof currentUser==='undefined'?null:currentUser?.id;
      if(tab.style.display==='none'||typeof _financeiroCarregado==='undefined'||!_financeiroCarregado||!cid||!uid||!_rwFinScopeIs(cid,uid)){
        panel.hidden=true;panel.replaceChildren();panel._rwBudgetVisible=[];return;
      }
      const scope=String(cid)+'|'+String(uid);
      if(lastScope!==scope){panel._rwBudget=null;lastScope=scope;}
      const valid=()=>_financeiroCarregado&&_rwFinScopeIs(cid,uid)&&tab.style.display!=='none';
      const getSale=id=>vendas.find(v=>String(v.id)===String(id));
      const getPatient=id=>pacientes.find(p=>String(p.id)===String(id)&&!p.arquivado&&(!p.clinica_id||String(p.clinica_id)===String(cid)));
      const matchingPatient=r=>{
        const sale=getSale(r.id);
        return valid()&&sale&&String(sale.pacienteId)===String(r.patientId)?getPatient(r.patientId):null;
      };
      const filters={
        month:document.getElementById('venda-mes')?.value||'',
        year:document.getElementById('venda-ano')?.value||''
      };
      window.RW_BUDGET_PIPELINE.render(panel,{
        sales:vendas,patients:pacientes.filter(p=>!p.clinica_id||String(p.clinica_id)===String(cid)),
        appointments:agendamentos.filter(a=>rwAgendaClinic(a)&&rwAgendaActive(a)&&!['compareceu','faltou'].includes(agGetStatus(a))).map(a=>({date:a.data,patientId:a.paciente_id})),
        today:hoje(),...filters
      },{
        record(r){
          if(!valid())return;
          const sale=getSale(r.id);if(!sale)return;
          document.getElementById('venda-search').value='';
          document.getElementById('venda-status').value=sale.status;
          renderVendas();
          const row=Array.from(table.querySelectorAll('[data-rw-search-id]')).find(el=>el.dataset.rwSearchId===String(r.id));
          if(row){row.classList.add('rw-search-highlight');row.tabIndex=-1;row.focus({preventScroll:true});row.scrollIntoView({block:'center',inline:'nearest'});}
        },
        patient(r){
          const patient=matchingPatient(r);if(!patient)return;
          switchTab('pacientes');selectPatient(patient.id);
          if(String(selectedPatientId)===String(patient.id))renderPatientDetail('orcamentos');
        },
        followup(r){
          const sale=getSale(r.id);
          const id=Number(r.id),created=sale?.data;
          const matches=()=>valid()&&getSale(r.id)?.status==='orcamento'&&getSale(r.id)?.data===created;
          if(!window.RW_BUDGET_FOLLOWUP||!Number.isSafeInteger(id)||id<1||typeof created!=='string'||!matches())return;
          window.RW_BUDGET_FOLLOWUP.open({
            matches,
            async load(){
              const out=await _sb.from('rwdent_orcamento_acompanhamento').select('etapa,lembrete,revisao')
                .eq('clinica_id',cid).eq('orcamento_id',id).eq('criado_em',created).maybeSingle();
              if(out.error)throw Error();
              return out.data;
            },
            async save(etapa,lembrete,rev){
              const out=await _sb.rpc('rwdent_orcamento_acomp_salvar',{
                p_clinica:cid,p_id:id,p_criado:created,p_etapa:etapa,p_lembrete:lembrete,p_revisao:rev
              });
              if(out.error)throw Error();
              return out.data;
            }
          });
        },
        schedule(r){
          const patient=matchingPatient(r);
          if(patient&&getSale(r.id)?.status==='orcamento')agendarDoProntuario(patient.id);
        }
      });
      panel.hidden=false;
    }
    let queued=false;
    const scheduleRefresh=()=>{
      if(queued)return;queued=true;
      requestAnimationFrame(()=>{queued=false;refresh();});
    };
    new MutationObserver(scheduleRefresh).observe(table,{childList:true});
    new MutationObserver(scheduleRefresh).observe(tab,{attributes:true,attributeFilter:['style','data-rw-fin-display']});
    scheduleRefresh();
  },{once:true});
}
