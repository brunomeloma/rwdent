/* Previsão consultiva e lotes independentes. Nunca grava saldo/receitas/preços. */
(function () {
'use strict';
const D=86400000, id=x=>Number.isSafeInteger(x)&&x>0, qty=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
function day(s) {
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))return NaN;
  const t=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t/D:NaN;
}
function localDay(s){
  if(typeof s!=='string'||!Number.isFinite(day(s.slice(0,10))))return NaN;
  if(s.length===10)return day(s);
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s))return NaN;
  const d=new Date(s);
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/D;
}
function predict(materials, balances, sales, today, days=30, target=14){
  const current=day(today), totals=new Map(), unique=new Set();
  let valid=0, missing=0;
  if(!Number.isFinite(current)||![30,60,90].includes(days)||![7,14,30].includes(target))return {rows:[],valid,missing};
  for(const s of sales){
    if(!s||s.status!=='finalizada')continue;
    const d=localDay(s.dataFinal);
    if(!Number.isFinite(d)||d<=current-days||d>current)continue;
    const key=String(s.id??'');
    if(key&&unique.has(key))continue;
    if(key)unique.add(key);
    if(!Array.isArray(s.consumo)||!s.consumo.every(x=>x&&id(x.matId)&&qty(x.qtd)!==null)){missing++;continue;}
    valid++;
    for(const x of s.consumo){
      if(x.qtd===0)continue;
      const m=totals.get(x.matId)||{sum:0,dates:new Set()};
      if(Number.isFinite(m.sum+x.qtd)){m.sum+=x.qtd;m.dates.add(d);totals.set(x.matId,m);}
    }
  }
  const rows=materials.filter(m=>m&&!m.arquivado&&id(m.id)).map(m=>{
    const b=balances[m.id],actual=qty(b?.atual),min=qty(b?.min),buy=qty(b?.compra),history=totals.get(m.id),used=history?.sum||0;
    const cover=actual!==null&&history?.dates.size>=3 ? actual/(used/days) : null;
    const level=actual===null?(used>0?4:0): actual===0||(min>0&&actual<=min)?1:buy>0&&actual<=buy?2:cover!==null&&cover<=target?3:0;
    return {name:String(m.nome||''),unit:String(m.unid||''),actual,used,cover,level};
  }).sort((a,b)=>(a.level||5)-(b.level||5)||a.name.localeCompare(b.name,'pt-BR'));
  return {rows,valid,missing};
}
function expiry(date,today){
  const n=day(date)-day(today);
  return !Number.isFinite(n)?null:{n,text:n<0?'Vencido':n===0?'Vence hoje':n<=30?'Vence em até 30 dias':'Em dia'};
}
if(typeof module==='object'&&module.exports){module.exports={predict,expiry};return;}
const create=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const btn=text=>{const e=create('button',text,'btn-secondary');e.type='button';return e;};
const columns='id,clinica_id,material_id,codigo,validade,arquivado,revisao';
const approved=(row,cid)=>row&&typeof row.id==='string'&&row.clinica_id===cid&&id(Number(row.material_id))&&typeof row.codigo==='string'&&Number.isFinite(day(row.validade))&&typeof row.arquivado==='boolean'&&id(Number(row.revisao));
function options(ctl, pairs){ctl.replaceChildren(...pairs.map(([id,name])=>{const e=create('option',name);e.value=id;return e;}));}
function label(name,ctl){const l=create('label',name);ctl.setAttribute('aria-label',name);l.append(ctl);return l;}
function init(){
  const anchor=document.getElementById('est-metrics');
  if(!anchor||document.getElementById('rw-stock-forecast'))return;
  const root=create('details',undefined,'rw-stock-forecast');root.id='rw-stock-forecast';
  const content=create('div',undefined,'rw-stock-body'), unavailable=create('p','Confirme os dados do estoque para consultar.', 'rw-stock-note');
  const h=create('select'), horizon=create('select'), query=create('input'), only=create('input');
  options(h,[[30,'30 dias'],[60,'60 dias'],[90,'90 dias']]);
  options(horizon,[[7,'Até 7 dias'],[14,'Até 14 dias'],[30,'Até 30 dias']]);horizon.value='14';
  query.type='search';query.placeholder='Buscar material';query.setAttribute('aria-label','Buscar material na previsão');
  only.type='checkbox';only.checked=true;
  const filters=create('div',undefined,'rw-stock-tools');
  filters.append(label('Histórico de consumo',h),label('Alerta de cobertura',horizon),query,label('Apenas alertas',only));
  const info=create('p',undefined,'rw-stock-note'), results=create('div');
  info.setAttribute('role','status');
  const mat=create('select'), code=create('input'), expires=create('input'), save=btn('Cadastrar lote'), cancel=btn('Cancelar edição'), reload=btn('Atualizar lotes');
  mat.required=true;code.required=true;code.maxLength=50;expires.type='date';expires.required=true;expires.min='1900-01-01';expires.max='9999-12-31';save.type='submit';cancel.hidden=true;
  const form=create('form',undefined,'rw-stock-tools'), status=create('p',undefined,'rw-stock-note'), list=create('div');
  status.setAttribute('role','status');form.append(label('Material',mat),label('Número do lote',code),label('Validade',expires),save,cancel);
  content.append(create('h3','Previsão de reposição'),filters,info,
    create('p','Estimativa pelo consumo já registrado e com pelo menos três dias distintos de saída. Confira o saldo físico e o prazo do fornecedor. A previsão não conta pedidos nem descarta lotes vencidos.','rw-stock-note'),
    results,create('h3','Lotes e validade'),
    create('p','O lote acompanha a validade do material; cadastrar, editar e arquivar não altera o saldo. Alertas apenas nesta tela.','rw-stock-note'),
    reload,form,status,list);
  root.append(create('summary','Reposição e validade'),unavailable,content);anchor.before(root);
  let scope='', rows=[], selected=null, state='idle', epoch=0;
  function reset(){selected=null;form.reset();save.textContent='Cadastrar lote';cancel.hidden=true;}
  function context(){
    if(typeof clinicaId==='undefined'||typeof currentUser==='undefined'||!clinicaId||!currentUser?.id)return null;
    const key=JSON.stringify([clinicaId,currentUser.id]);
    if(scope!==key){scope=key;epoch++;rows=[];state='idle';reset();status.textContent='';}
    return _financeiroCarregado?{cid:clinicaId,materials:mats,balances:estoque,sales:vendas,today:hoje()}:null;
  }
  function impact(r, ctx){
    const row=create('div',undefined,'rw-stock-row'), e=expiry(r.validade,ctx.today), material=ctx.materials.find(m=>m?.id===Number(r.material_id));
    const edit=btn('Editar'), archive=btn('Arquivar lote');
    edit.disabled=!material||!!material.arquivado||state!=='ready';archive.disabled=state!=='ready';
    const actions=create('div',undefined,'rw-stock-actions');
    edit.addEventListener('click',()=>{
      if(!context()||state!=='ready'||!rows.includes(r))return;
      selected=r;mat.value=String(r.material_id);code.value=r.codigo;expires.value=r.validade;
      save.textContent='Salvar edição';cancel.hidden=false;code.focus();
    });
    archive.addEventListener('click',()=>{if(context()&&state==='ready'&&rows.includes(r)&&confirm('Arquivar este lote sem alterar o saldo?'))write({arquivado:true},r);});
    actions.append(edit,archive);row.append(create('strong',(material?.nome||'Material indisponível')+' · '+r.codigo),
      create('span','Validade: '+r.validade.split('-').reverse().join('/')),create('b',e?.text||'Validade não confirmada',e?.n<=30?'rw-stock-flag':''),actions);
    return row;
  }
  function render(){
    if(!root.open)return;
    const ctx=context();content.hidden=!ctx;unavailable.hidden=!!ctx;
    if(!ctx)return;
    const model=predict(ctx.materials,ctx.balances,ctx.sales,ctx.today,Number(h.value),Number(horizon.value));
    info.textContent=model.valid+' venda(s) com baixa registrada; '+model.missing+' finalizada(s) sem baixa verificável na janela.';
    const shown=model.rows.filter(r=>(!only.checked||r.level)&&normalize(r.name).includes(normalize(query.value.trim())));
    results.replaceChildren(...shown.slice(0,100).map(r=>{
      const row=create('div',undefined,'rw-stock-row');
      const actual=r.actual===null?'Saldo não confirmado':'Saldo '+fmt.format(r.actual)+' '+r.unit;
      const used=r.used>0?' · Consumo registrado '+fmt.format(r.used)+' '+r.unit:' · Sem baixa registrada';
      const cover=r.cover===null?' · Sem base para estimar':' · Cobertura estimada '+fmt.format(Math.min(999,r.cover))+(r.cover>999?'+ dias':' dias');
      row.append(create('strong',r.name),create('span',actual+used+cover),create('b',['Sem alerta','Saldo mínimo','Ponto de compra','Cobertura curta','Sem saldo confirmado'][r.level],r.level?'rw-stock-flag':''));
      return row;
    }));
    if(!shown.length)results.append(create('p','Nenhum material para os filtros escolhidos.','rw-stock-note'));
    if(shown.length>100)results.append(create('p','Mostrando 100 materiais; busque pelo nome para os demais.','rw-stock-note'));
    const previous=mat.value;
    const own=ctx.materials.filter(m=>m&&!m.arquivado&&id(m.id)).map(m=>[String(m.id),String(m.nome||'')]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
    options(mat,[['','Selecione'],...own]);mat.value=own.some(x=>x[0]===previous)?previous:'';
    reload.disabled=state==='loading'||state==='saving';form.hidden=state!=='ready'&&state!=='saving';save.disabled=state==='saving';
    for(const ctl of [mat,code,expires,cancel])ctl.disabled=state==='saving';
    list.replaceChildren(...rows.slice().sort((a,b)=>a.validade.localeCompare(b.validade)).map(r=>impact(r,ctx)));
    if(!rows.length&&state==='ready')list.append(create('p','Nenhum lote ativo cadastrado.','rw-stock-note'));
  }
  function still(ticket,cid){return epoch===ticket&&context()?.cid===cid&&epoch===ticket;}
  async function read(){
    const ctx=context();if(!ctx||state==='loading'||state==='saving')return;
    const ticket=++epoch;state='loading';rows=[];reset();status.textContent='Consultando lotes…';render();
    try{
      const r=await _sb.from('estoque_lotes').select(columns).eq('clinica_id',ctx.cid).eq('arquivado',false).order('validade').limit(501);
      if(!still(ticket,ctx.cid))return;
      if(r.error||!Array.isArray(r.data)||!r.data.every(x=>approved(x,ctx.cid)&&!x.arquivado))throw Error();
      rows=r.data.slice(0,500);state='ready';status.textContent=r.data.length>500?'Mostrando os primeiros 500 lotes por validade.':'';
    }catch(_){
      if(!still(ticket,ctx.cid))return;
      state='error';status.textContent='Cadastro de lotes indisponível. Confira a conexão ou a configuração e tente atualizar.';
    }finally{if(epoch===ticket){if(state==='loading')state='idle';render();}}
  }
  async function write(payload, prior){
    const ctx=context();if(!ctx||state!=='ready')return;
    const ticket=++epoch, archive=payload.arquivado===true;state='saving';status.textContent='Confirmando…';render();
    try{
      const q=_sb.from('estoque_lotes'), pending=prior?q.update(payload).eq('clinica_id',ctx.cid).eq('id',prior.id).eq('revisao',prior.revisao).eq('arquivado',false):q.insert({...payload,clinica_id:ctx.cid});
      const r=await pending.select(columns).single();
      if(!still(ticket,ctx.cid))return;
      if(r.error?.code==='23505'){state='ready';status.textContent='Já existe um lote com este código para o material.';return;}
      const x=r.data;
      if(r.error||!approved(x,ctx.cid)||x.arquivado!==archive||(prior&&(x.id!==prior.id||Number(x.revisao)!==Number(prior.revisao)+1))||
        (!archive&&(Number(x.material_id)!==payload.material_id||x.codigo!==payload.codigo||x.validade!==payload.validade)))throw Error();
      rows=rows.filter(old=>old.id!==x.id);if(!archive)rows.push(x);state='ready';reset();
      status.textContent=archive?'Lote arquivado. Nenhum saldo foi alterado.':'Lote confirmado. Nenhum saldo foi alterado.';
    }catch(_){
      if(!still(ticket,ctx.cid))return;
      rows=[];state='error';reset();status.textContent='Não foi possível confirmar a gravação. Atualize os lotes e confira antes de repetir.';
    }finally{if(epoch===ticket){if(state==='saving')state='idle';render();}}
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();const ctx=context();if(!ctx||state!=='ready')return;
    const material_id=Number(mat.value),codigo=code.value.trim(),validade=expires.value;
    if(!id(material_id)||!ctx.materials.some(m=>m?.id===material_id&&!m.arquivado)||!codigo||codigo.length>50||/[\u0000-\u001f\u007f]/.test(codigo)||!Number.isFinite(day(validade))||validade<'1900-01-01'){
      status.textContent='Confira o material, o número do lote e a validade.';return;
    }
    write({material_id,codigo,validade},selected);
  });
  reload.addEventListener('click',read);cancel.addEventListener('click',reset);
  for(const ctl of [h,horizon,only])ctl.addEventListener('change',render);
  query.addEventListener('input',render);
  const refresh=()=>{if(root.open){render();if(state==='idle')read();}};
  root.addEventListener('toggle',refresh);new MutationObserver(refresh).observe(anchor,{childList:true});
  const app=document.getElementById('app');
  if(app)new MutationObserver(()=>{
    if(app.style.display==='none'||app.hidden){epoch++;scope='';rows=[];state='idle';root.open=false;list.replaceChildren();results.replaceChildren();reset();status.textContent='';}
  }).observe(app,{attributes:true,attributeFilter:['style','hidden']});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
