/* Invoice receipt planning. Pure, no network/storage. Also usable from Node tests. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.RW_INVOICE=api;
})(typeof window==='undefined'?globalThis:window, function(){
  'use strict';
  const norm = s => String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const unit = s => {
    const n=norm(s).replace(/[^a-z]/g,'');
    if(['un','uni','und','unid','unidade','unidades','pc','pcs','peca','pecas'].includes(n))return 'un';
    if(['cx','caixa','caixas'].includes(n))return 'cx';
    if(['pct','pacote','pacotes'].includes(n))return 'pct';
    if(['kit','kits','combo','combos'].includes(n))return 'kit';
    return n;
  };
  const num=s=>typeof s==='number'?s:(/^\d+(?:[.,]\d+)?$/.test(String(s).trim())?Number(String(s).trim().replace(',','.')):NaN);
  const valid=n=>Number.isFinite(n)&&n>0&&n<=1000000;
  function amount(q, mode, per, materialUnit){
    q=num(q);per=num(per);
    if(!valid(q))throw Error('Informe a quantidade da nota.');
    if(mode==='unit'){
      if(unit(materialUnit)!=='un'||!Number.isSafeInteger(q))throw Error('Quantidade em unidades exige material contado por unidade e número inteiro.');
      return q;
    }
    if(!['box','kit'].includes(mode)||unit(materialUnit)!=='un'||!Number.isSafeInteger(q)||!Number.isSafeInteger(per)||!valid(per)||!valid(q*per))
      throw Error('Confira o número inteiro de embalagens e unidades por embalagem e selecione material em unidades.');
    return q*per;
  }
  function plan(rows, mats, stock, round, integer) {
    if(!Array.isArray(rows)||!rows.length)throw Error('Marque ao menos uma linha e confira suas quantidades.');
    const byId=new Map((mats||[]).filter(m=>m&&!m.arquivado).map(m=>[String(m.id),m]));
    const deltas=new Map();
    const groups=new Map();
    for(const r of rows){
      const m=byId.get(String(r.id));if(!m)throw Error('Selecione um material existente e ativo em cada linha.');
      const q=r.mode==='stock'?num(r.qty):amount(r.qty,r.mode,r.per,m.unid);
      if(!valid(q)||((integer(m.unid)||unit(m.unid)==='un')&&!Number.isSafeInteger(q))||Math.abs(round(q,m.unid)-q)>1e-8)
        throw Error('Quantidade incompatível com a unidade do estoque de '+m.nome+'.');
      if(r.group){
        const set=groups.get(r.group)||new Set();
        if(set.has(String(m.id)))throw Error('Use materiais diferentes para cada componente do kit.');
        set.add(String(m.id));groups.set(r.group,set);
      }
      deltas.set(String(m.id),(deltas.get(String(m.id))||0)+q);
    }
    const next={...stock};
    const summary=[];
    for(const [id,delta] of deltas){
      const m=byId.get(id);const entry=stock[id]??{atual:0,min:0,compra:0};
      if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('Saldo inválido para '+m.nome+'.');
      const before=Number(entry.atual??0);if(!Number.isFinite(before)||before<0)throw Error('Confira o saldo cadastrado de '+m.nome+'.');
      const after=round(before+delta,m.unid);
      if(!Number.isFinite(after)||after<=before||!valid(delta))throw Error('Confira a quantidade total de '+m.nome+'.');
      next[id]={...entry,atual:after};
      summary.push({id,nome:m.nome,unid:m.unid||'unid',before,delta:round(delta,m.unid),after});
    }
    return {stock:next,summary};
  }


  function restorePlan(raw,mats,stock,integer){
    const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
    if(!plain(raw)||!plain(stock))throw Error('Formato de estoque inválido.');
    if(Object.prototype.hasOwnProperty.call(raw,'estoque')&&raw.versao!=null&&raw.versao!==1)throw Error('Versão de exportação não reconhecida.');
    const input=Object.prototype.hasOwnProperty.call(raw,'estoque')?raw.estoque:raw;
    if(!plain(input)||!Object.keys(input).length)throw Error('O arquivo não contém saldos para restaurar.');
    const catalog=new Map((mats||[]).filter(m=>m&&!m.arquivado).map(m=>[String(m.id),m]));
    const fields=['atual','min','compra'], changed=[], next={...stock};
    for(const [id,row] of Object.entries(input)){
      const m=catalog.get(id);
      if(!/^\d+$/.test(id)||!m)throw Error('O arquivo contém material inexistente ou arquivado nesta clínica (ID '+id+').');
      if(!plain(row)||Object.keys(row).length!==3||fields.some(k=>!Object.prototype.hasOwnProperty.call(row,k)||typeof row[k]!=='number'||!Number.isFinite(row[k])||row[k]<0||row[k]>1000000000))
        throw Error('Quantidade inválida no material '+m.nome+'.');
      if((integer(m.unid)||unit(m.unid)==='un')&&fields.some(k=>!Number.isSafeInteger(row[k])))
        throw Error('O material '+m.nome+' exige valores inteiros.');
      const before=stock[id]??{atual:0,min:0,compra:0};
      if(fields.some(k=>Number(before[k]??0)!==row[k])){
        next[id]={...before,atual:row.atual,min:row.min,compra:row.compra};
        changed.push({id,nome:m.nome,unid:m.unid||'unid',before,after:next[id]});
      }
    }
    return {stock:next,changed};
  }


  // Portal NF-e / MOC 7.0 section 2.2.6.2: 44 digits, right-to-left
  // weights 2..9, modulo 11. This checks format, not fiscal authorization.
  function chaveFiscal(value){
    const key=String(value??'').trim().replace(/[. \t-]/g,'');
    if(!/^\d{44}$/.test(key)||/^([0-9])\1{43}$/.test(key))return null;
    let sum=0;
    for(let i=42,w=2;i>=0;i--,w=w===9?2:w+1)sum+=Number(key[i])*w;
    const rest=sum%11;
    return Number(key[43])===(rest<2?0:11-rest)?key:null;
  }
  function chavesEmTexto(text){
    const matches=String(text||'').matchAll(/chave\s+de\s+acesso[^\d\n]*(?:\n[ \t]*)?((?:\d[. \t-]*){44})(?![. \t-]*\d)/gi);
    return [...new Set([...matches].map(m=>chaveFiscal(m[1])).filter(Boolean))];
  }
  async function sha256(data){
    if(!globalThis.crypto?.subtle) throw Error('Este navegador não conseguiu identificar o documento com segurança.');
    const digest=await globalThis.crypto.subtle.digest('SHA-256',data);
    return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
  }
  const scoped=(tipo,clinica,value)=>new TextEncoder().encode(JSON.stringify(['rwdent-nf-v1',tipo,String(clinica),value]));
  async function assinaturaArquivos(files,clinica){
    if(!clinica||!Array.isArray(files)||!files.length||files.length>8)throw Error('Envie os arquivos de uma única nota (até 8 arquivos).');
    const hashes=[];
    let total=0;
    for(const f of files){
      if(!f||typeof f.arrayBuffer!=='function'||!Number.isSafeInteger(f.size)||f.size<1||f.size>16000000||(total+=f.size)>36000000)
        throw Error('Confira os tamanhos antes de enviar: até 16 MB por arquivo e 36 MB no total.');
      hashes.push(await sha256(await f.arrayBuffer()));
    }
    if(new Set(hashes).size!==hashes.length)throw Error('O mesmo arquivo foi selecionado duas vezes. Envie cada página só uma vez.');
    return 'f:'+await sha256(scoped('arquivos',clinica,hashes.sort()));
  }
  async function assinaturaChave(value,clinica){
    const key=chaveFiscal(value);
    if(!clinica||!key)throw Error('Informe a chave de acesso de 44 dígitos exatamente como aparece no DANFE.');
    return 'k:'+await sha256(scoped('chave',clinica,key));
  }

  function pendencias({agenda, vendas, mats, estoque, hoje, status, financeiro}){
    const list=Array.isArray(agenda)?agenda:null;
    const manageable=(list||[]).filter(a=>a?.data===hoje&&!['cancelado','faltou','remarcado','compareceu'].includes(status(a)));
    const rows=[{title:'Consultas hoje',count:list?manageable.length:null,target:'agendar'},
      {title:'A confirmar hoje',count:list?manageable.filter(a=>status(a)!=='confirmado').length:null,target:'agendar'}];
    if(financeiro){
      rows.push({title:'Orçamentos em aberto',count:Array.isArray(vendas)?vendas.filter(v=>v?.status==='orcamento').length:null,target:'vendas_fin'},
        {title:'Materiais no mínimo ou abaixo',count:Array.isArray(mats)&&estoque?mats.filter(m=>!m?.arquivado&&Number(estoque[m.id]?.min)>0&&Number(estoque[m.id]?.atual)<=Number(estoque[m.id].min)).length:null,target:'estoque_fin'});
    }
    return rows;
  }
  return {unit,amount,plan,restorePlan,pendencias,chaveFiscal,chavesEmTexto,assinaturaArquivos,assinaturaChave};
});
