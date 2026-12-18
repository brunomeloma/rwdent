(() => {
 const h={'Content-Type':'application/json','X-RWDent-Portal':'1'};
 const real=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const date=v=>/^\d{4}-\d\d-\d\d$/.test(v||'')?v.split('-').reverse().join('/'):'—';
 const title={consultas:'Próximas consultas',orcamentos:'Orçamentos registrados',termos:'Termos assinados',pagamentos:'Pagamentos registrados'};
 function el(tag,t,cls){const e=document.createElement(tag);if(t!=null)e.textContent=t;if(cls)e.className=cls;return e;}
 async function call(body,token){
  const r=await fetch('/api/portal-paciente',{method:'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',headers:token?{...h,Authorization:'Bearer '+token}:h,body:JSON.stringify(body)});
  const x=await r.json();if(!r.ok){const e=Error(x.error||'Acesso não confirmado.');e.status=r.status;throw e;}return x;
 }
 function render(root,snapshot){
  root.replaceChildren();
  for(const key of Object.keys(title)){
   const rows=snapshot?.secoes?.[key];if(!Array.isArray(rows))continue;
   const card=el('section',null,'rwp-card');card.append(el('h2',title[key]));
   if(!rows.length)card.append(el('p','Nenhum registro compartilhado.'));
   for(const row of rows){
    const box=el('article',null,'rwp-record');
    if(key==='consultas')box.append(el('strong',date(row.data)+(row.hora?' às '+row.hora:'')),el('span',[row.profissional,row.confirmada?'Confirmada':'A confirmar'].filter(Boolean).join(' · ')));
    if(key==='orcamentos'){box.append(el('strong',date(row.data)+' · '+real.format(row.total)));const list=el('ul');for(const i of row.itens||[])list.append(el('li',i.nome+(i.quantidade>1?' × '+i.quantidade:'')));box.append(list);}
    if(key==='pagamentos')box.append(el('strong',date(row.data)+' · '+real.format(row.valor)),el('span',row.forma));
    if(key==='termos'){const details=el('details');details.append(el('summary','Termo · '+date(row.data)),el('p',[row.profissional,row.cro?'CRO '+row.cro:''].filter(Boolean).join(' · ')),el('p',row.tratamento),el('p',row.texto),el('small','Cópia sem as imagens das assinaturas.'));box.append(details);}
    card.append(box);
   }root.append(card);
  }
 }
 window.RWPatientPortal={call,render};
})();
