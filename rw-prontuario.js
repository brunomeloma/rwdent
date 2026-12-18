/* RWDent · Prontuário integrado. Leitura de fontes existentes, sem alterar dados. */
(function(root, factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.RWProntuario=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const groupNames={clinico:'Clínico',imagens:'Imagens',agenda:'Agenda',orcamentos:'Orçamentos e pagamentos',cadastro:'Cadastro'};
  const conditions={higido:'Hígido',carie:'Cárie',restaurado:'Restaurado',extraido:'Extraído',canal:'Canal',coroa:'Coroa',implante:'Implante',fratura:'Fratura',selante:'Selante',outro:'Outro'};
  const dateFmt=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});
  const ymFmt=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'});
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const cut=(value,max=320)=>{const s=String(value??'').trim();return s.length>max?s.slice(0,max-1)+'…':s;};
  const dateValue=value=>{const str=String(value||'');return /^\d{4}-\d{2}-\d{2}$/.test(str)?new Date(str+'T12:00:00'):new Date(str);};
  const validFdi=n=>Number.isInteger(n)&&((n>=11&&n<=48&&n%10>=1&&n%10<=8)||(n>=51&&n<=85&&n%10>=1&&n%10<=5));
  const join=parts=>parts.filter(Boolean).join(' · ');
  const arr=value=>Array.isArray(value)?value:[];
  const same=(a,b)=>a!=null&&b!=null&&String(a)===String(b);
  function treatedTeeth(raw){
    let list=raw;
    if(typeof raw==='string')try{ list=JSON.parse(raw); }catch{list=[];}
    return [...new Set(arr(list).map(d=>Number(d?.dente)).filter(validFdi))].sort((a,b)=>a-b);
  }
  function eventsOf({patient,appointments=[],sales=[],attendances=[],teeth=[],files=[],statusOf,formatMoney}){
    const out=[];
    if(!patient||patient.id==null) return out;
    const add=(group,date,title,detail,tab='',button='')=>out.push({group,date:String(date??''),title:cut(title,150),detail:cut(detail),tab,button});
    const nMoney=n=>typeof formatMoney==='function'&&n!=null&&Number.isFinite(Number(n))?formatMoney(Number(n)):'';
    if(patient.created_at) add('cadastro',patient.created_at,'Cadastro do paciente','','info','Ver dados');
    if(patient.anamnese&&typeof patient.anamnese==='object'&&Object.keys(patient.anamnese).length)
      add('clinico',patient.updated_at||patient.created_at,'Anamnese preenchida',patient.anamnese.queixa?'Queixa: '+cut(patient.anamnese.queixa,130):'','anamnese','Ver anamnese');
    if(patient._anamneseLink?.created_at)
      add('cadastro',patient._anamneseLink.created_at,'Link de anamnese criado',patient._anamneseLink.used_at?'Respondido pelo paciente':'Aguardando preenchimento','anamnese','Ver anamnese');
    for(const a of arr(appointments)) if(same(a?.paciente_id,patient.id)){
      const label={compareceu:'Compareceu',faltou:'Faltou',confirmado:'Confirmado',cancelado:'Cancelado',remarcado:'Remarcado'};
      const st=String(typeof statusOf==='function'?statusOf(a):a.status||'').toLowerCase();
      const time=/^\d{2}:\d{2}/.test(a.horario||'')?String(a.horario).slice(0,5):'';
      add('agenda',a.data,'Consulta: '+(a.procedimento||'Geral'),join([time,a.prof_nome,label[st]||'Agendado']));
    }
    for(const v of arr(sales)) if(same(v?.pacienteId,patient.id)){
      const desc=arr(v.itens).map(i=>i?.nome).filter(Boolean).join(', ')||'Procedimento';
      if(v.status==='orcamento'){
        const label={aprovado_pac:'Aprovado',recusado:'Recusado',pensando:'Em análise'};
        add('orcamentos',v.data,'Orçamento: '+cut(desc,105),join([nMoney(v.total),label[v.statusResposta]||'Aguardando resposta']),'orcamentos','Ver orçamentos');
      }else if(v.status==='finalizada'){
        add('orcamentos',v.dataFinal||v.data,'Venda: '+cut(desc,105),nMoney(v.total),'financeiro','Ver financeiro');
        for(const pg of arr(v.pagamentos)) if(pg){
          const form={pix:'PIX',credito:'Crédito',debito:'Débito',dinheiro:'Dinheiro',boleto:'Boleto',transferencia:'Transferência'};
          add('orcamentos',pg.data||v.dataFinal||v.data,'Pagamento recebido',join([nMoney(pg.valor),form[pg.forma]]),'financeiro','Ver financeiro');
        }
      }
    }
    for(const a of arr(attendances)) if(same(a?.paciente_id,patient.id)){
      const dentes=treatedTeeth(a.dentes_tratados);
      add('clinico',a.data||a.created_at,a.procedimentos||'Atendimento registrado',join([a.profissional_nome,dentes.length?'Dentes: '+dentes.join(', '):'',cut(a.obs,160)]),'procs','Ver realizados');
    }
    for(const d of arr(teeth)) if(same(d?.paciente_id,patient.id)&&validFdi(Number(d.dente))){
      if(!d.procedimento&&!d.obs&&(!d.condicao||d.condicao==='higido')) continue;
      add('clinico',d.data||d.created_at,'Odontograma · dente '+Number(d.dente),join([conditions[d.condicao],d.procedimento]),'odonto','Abrir odontograma');
    }
    const real=arr(files).filter(f=>typeof f?.name==='string'&&f.name&&!f.name.includes('/')&&f.name!=='.emptyFolderPlaceholder'&&f.id!=null);
    for(const f of real){
      const category=f.name.split('__')[0];
      add('imagens',f.created_at||f.updated_at,
        category==='radiografia'?'Radiografia adicionada':category==='antes_depois'?'Imagem de antes/depois adicionada':'Foto clínica adicionada',
        'Arquivo disponível na galeria do paciente.','galeria','Abrir galeria');
    }
    // Alguns cadastros antigos têm prontuários em memória em vez de registros de atendimento.
    const seen=new Set(out.filter(e=>e.group==='clinico').map(e=>e.date.slice(0,10)+'|'+e.title));
    for(const pr of arr(patient.prontuarios)) if(pr){
      const date=pr.data||pr.created_at||'',title=pr.procedimento||'Procedimento';
      if(!seen.has(String(date).slice(0,10)+'|'+cut(title,150)))
        add('clinico',date,title,join([pr.prof_nome,validFdi(Number(pr.dente))?'Dente '+Number(pr.dente):'']),'procs','Ver realizados');
    }
    const time=value=>{const num=dateValue(value).getTime();return Number.isFinite(num)?num:-Infinity;};
    return out.sort((a,b)=>time(b.date)-time(a.date)||a.title.localeCompare(b.title,'pt-BR'));
  }
  function renderEvents(events,group,limit){
    const selected=events.filter(e=>group==='todos'||e.group===group);
    let lastMonth=null;
    const safeTabs=new Set(['info','anamnese','odonto','procs','galeria','orcamentos','financeiro']);
    const html=selected.slice(0,limit).map(e=>{
      const date=dateValue(e.date), valid=Number.isFinite(date.getTime()), month=valid?ymFmt.format(date):'Sem data';
      const heading=month===lastMonth?'':'<h3 class="rw-prontuario-month">'+esc(month)+'</h3>';
      lastMonth=month;
      const jump=safeTabs.has(e.tab)?'<button type="button" class="btn-secondary rw-prontuario-jump" data-rw-prontuario-tab="'+e.tab+'">'+esc(e.button)+'</button>':'';
      return heading+'<article class="rw-prontuario-event"><div class="rw-prontuario-event-main"><div class="rw-prontuario-category">'+esc(groupNames[e.group])+'</div><div class="rw-prontuario-event-heading"><strong>'+esc(e.title)+'</strong><span>'+esc(valid?dateFmt.format(date):'Sem data')+'</span></div>'+(e.detail?'<p>'+esc(e.detail)+'</p>':'')+'</div>'+jump+'</article>';
    }).join('');
    return {html,total:selected.length};
  }
  return {eventsOf,renderEvents,groupNames};
});
