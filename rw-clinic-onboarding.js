/* Candidate RWDent clinic onboarding. CSV contents exist in memory only. */
(function(root){
'use strict';
const maxRows=200,maxBytes=256*1024;
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const digits=x=>String(x??'').replace(/\D/g,'');
const neat=x=>String(x??'').trim().replace(/\s+/g,' ');
const validCPF=v=>{
  if(!/^\d{11}$/.test(v)||/^(\d)\1{10}$/.test(v))return false;
  for(let n=9;n<=10;n++){
    let s=0;for(let i=0;i<n;i++)s+=Number(v[i])*(n+1-i);
    if((s*10)%11%10!==Number(v[n]))return false;
  }
  return true;
};
function parse(text,now=new Date()){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)throw Error('Arquivo acima de 256 KB.');
  text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trimEnd();
  if(!text||text.includes('\u0000'))throw Error('Arquivo vazio ou inválido.');
  const header=text.split('\n',1)[0];
  const delim=header.includes(';')?';':',';
  let buf='', row=[], rows=[], quoted=false, closed=false;
  const fold=()=>{row.push(buf);buf='';closed=false;};
  const end=()=>{fold();rows.push(row);row=[];if(rows.length>maxRows+1)throw Error('Use no máximo 200 linhas por arquivo.');};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'){if(text[i+1]==='"'){buf+='"';i++;}else{quoted=false;closed=true;}}
      else buf+=c;
    }else if(c===delim){fold();}
    else if(c==='\n'){end();}
    else if(c==='"'&&!buf&&!closed){quoted=true;}
    else if(c==='"'||closed)throw Error('Aspas fora do padrão CSV.');
    else buf+=c;
  }
  if(quoted)throw Error('Há um campo com aspas não fechadas.');
  end();
  const fields=rows.shift().map(x=>norm(x).replace(/\s+/g,'_'));
  const accepted=['nome','nascimento','telefone','email','cpf','plano'];
  if(!fields.includes('nome')||fields.some(k=>!accepted.includes(k))||new Set(fields).size!==fields.length)throw Error('Use os cabeçalhos do modelo. O campo nome é obrigatório.');
  const today=now.toISOString().slice(0,10),adult=(Number(today.slice(0,4))-18)+today.slice(4);
  return rows.map((r,i)=>{
    let error='';
    if(r.length!==fields.length)error='Quantidade de colunas diferente do cabeçalho.';
    const value=Object.fromEntries(accepted.map(k=>[k,'']));
    fields.forEach((k,j)=>{value[k]=neat(r[j]);});
    const date=value.nascimento;
    const d=(date.match(/^(\d\d)\/(\d\d)\/(\d{4})$/)||[]);
    if(d.length)value.nascimento=[d[3],d[2],d[1]].join('-');
    const birth=value.nascimento;
    const tel=digits(value.telefone),cpf=digits(value.cpf);
    if(!error){
      if(value.nome.length<2||value.nome.length>120||!/\p{L}/u.test(value.nome))error='Nome inválido (2 a 120 caracteres).';
      else if(cpf&&!validCPF(cpf)||value.cpf&&!cpf)error='CPF inválido.';
      else if(value.telefone&&(!/^[0-9+(). -]+$/.test(value.telefone)||!/^(\d{10,11}|55\d{10,11})$/.test(tel)))error='Telefone inválido.';
      else if(value.email&&(value.email.length>160||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)))error='E-mail inválido.';
      else if(value.plano.length>120)error='Plano longo demais.';
      else if(birth&&(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||birth<'1900-01-01'||birth>today||
        !Number.isFinite(Date.parse(birth))||new Date(birth).toISOString().slice(0,10)!==birth))error='Data de nascimento inválida.';
      else if(birth&&birth>adult)error='Menor: cadastre na ficha, com responsável.';
      else if(!cpf&&!tel&&!birth)error='Informe CPF, telefone ou nascimento para identificar duplicatas.';
    }
    value.telefone=tel.length>11&&tel.startsWith('55')?tel.slice(2):tel;
    value.cpf=cpf;
    return {line:i+2,value,error};
  });
}
const keyTel=v=>digits(v).replace(/^55(?=\d{10,11}$)/,'');
function duplicate(a,b){
  const cpf=digits(a.cpf),name=norm(neat(a.nome)),tel=keyTel(a.telefone);
  return !!((cpf&&cpf===digits(b.cpf))||(name&&name===norm(neat(b.nome))&&
    ((a.nascimento&&String(a.nascimento).slice(0,10)===String(b.nascimento??'').slice(0,10))||(tel&&tel===keyTel(b.telefone)))));
}
function preview(rows,existing){
  const added=[];
  return rows.map(row=>{
    if(row.error)return {...row,status:'invalid'};
    if(existing.some(p=>duplicate(row.value,p)))return {...row,status:'existing'};
    if(added.some(p=>duplicate(row.value,p)))return {...row,status:'repeat'};
    added.push(row.value);return {...row,status:'ready'};
  });
}
if(typeof module==='object'&&module.exports)module.exports={parse,preview,duplicate,validCPF};
if(!root.document)return;
const doc=root.document;
const label={invalid:'Inválida',existing:'Já cadastrada',repeat:'Duplicada no CSV',ready:'Pronta'};
let ticket=0,draft=null,busy=false,stateKey='',ui;
const byId=id=>doc.getElementById(id);
function scope(){
  return typeof _titularDaClinica==='function'&&_titularDaClinica()&&clinicaId&&currentUser?.id
    &&String(clinicaData?.id)===String(clinicaId)?{cid:clinicaId,uid:currentUser.id}:null;
}
function good(s){const x=scope();return !!s&&!!x&&String(s.cid)===String(x.cid)&&s.uid===x.uid;}
function note(text){ui.status.textContent=text;}
function reset(){
  ticket++;draft=null;ui.file.value='';ui.ack.checked=false;ui.ack.disabled=true;
  ui.table.hidden=true;ui.rows.replaceChildren();ui.commit.disabled=true;note('');
}
function update(){
  const s=scope(),key=s?s.cid+':'+s.uid:'';
  if(key!==stateKey){stateKey=key;reset();}
  ui.panel.hidden=!s;
}
function go(id){
  if(!scope())return;
  const target=byId(id);
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'center',behavior:'auto'});
}
function template(){
  if(!scope())return;
  const url=URL.createObjectURL(new Blob(['\uFEFFnome;nascimento;telefone;email;cpf;plano\r\n'],{type:'text/csv;charset=utf-8'}));
  const a=doc.createElement('a');a.href=url;a.download='rwdent-modelo-pacientes.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function read(){
  const file=ui.file.files?.[0],s=scope();
  reset();if(!file||!s)return;
  if(!/\.csv$/i.test(file.name)||file.size>maxBytes){note('Escolha um arquivo CSV em UTF-8 de até 256 KB.');return;}
  const t=ticket;
  try{
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if(t!==ticket||!good(s))return;
    const rows=preview(parse(raw),Array.isArray(pacientes)?pacientes.filter(p=>String(p.clinica_id)===String(s.cid)):[]);
    const ready=rows.filter(r=>r.status==='ready');
    for(const r of rows){
      const tr=doc.createElement('tr');
      for(const [title,text] of [['Linha',r.line],['Nome',r.value.nome||'—'],['Nascimento',r.value.nascimento||'—'],['Situação',label[r.status]+(r.error?' — '+r.error:'')]]){
        const cell=doc.createElement('td');cell.dataset.label=title;cell.textContent=text;tr.append(cell);
      }
      ui.rows.append(tr);
    }
    ui.table.hidden=!rows.length;draft={s,ready};ui.ack.disabled=!ready.length;
    note(rows.length?ready.length+' de '+rows.length+' prontas. As demais serão ignoradas. A conferência é repetida no banco.':'O CSV tem apenas o cabeçalho.');
  }catch(e){if(t===ticket&&good(s))note(e instanceof TypeError?'O arquivo precisa estar em UTF-8.':e.message);}
}
async function commit(){
  if(busy||!draft?.ready.length||!ui.ack.checked||!good(draft.s))return;
  const {s,ready}=draft,t=ticket;
  busy=true;ui.commit.disabled=true;ui.ack.disabled=true;ui.file.disabled=true;ui.cancel.disabled=true;
  note('Conferindo e importando. Aguarde a confirmação.');
  try{
    const {data,error}=await _sb.rpc('rwdent_importar_pacientes_csv',{p_clinica:s.cid,p_linhas:ready.map(r=>r.value)});
    if(t!==ticket||!good(s))return;
    if(error||!Number.isInteger(data?.inseridos)||!Number.isInteger(data?.duplicados)||data.inseridos<0||data.duplicados<0||data.inseridos+data.duplicados!==ready.length){
      reset();
      note(error?.code==='PGRST202'?'Importação indisponível neste ambiente. Não há cópia alternativa direta.':'Importação não confirmada. Confira a lista antes de reenviar o CSV.');
      return;
    }
    reset();note(data.inseridos+' incluído(s), '+data.duplicados+' duplicado(s) ignorado(s). Atualize a página para ver a lista atualizada.');
  }catch(_){if(t===ticket&&good(s)){reset();note('Importação não confirmada. Confira a lista antes de reenviar o CSV.');}}
  finally{busy=false;ui.file.disabled=false;ui.cancel.disabled=false;}
}
function init(){
  const host=byId('config-content');if(!host||byId('rw-setup-panel'))return;
  const panel=doc.createElement('section');panel.id='rw-setup-panel';panel.className='rw-setup';panel.hidden=true;
  panel.innerHTML='<div class="rw-setup-head"><div><span>PRIMEIROS PASSOS</span><h3>Prepare sua clínica</h3><p>Configure no seu ritmo. Nenhum passo altera preços, estoque ou atendimentos.</p></div></div>'+
    '<div class="rw-setup-steps"><button type="button" class="btn-secondary" data-step="cfg-nome-cli"><b>1. Identidade</b><span>Nome e contato</span></button><button type="button" class="btn-secondary" data-step="cfg-cor-marca"><b>2. Marca</b><span>Logo e cor principal</span></button><button type="button" class="btn-secondary" data-step="sec-email"><b>3. Equipe</b><span>Acessos individuais</span></button></div>'+
    '<details class="rw-setup-import"><summary>4. Importar pacientes por CSV</summary><p>Use o modelo em UTF-8. Até 200 registros. Menores precisam de responsável na ficha e não entram pelo CSV.</p><div class="rw-setup-actions"><button type="button" class="btn-secondary" data-act="model">Baixar modelo</button><label for="rw-setup-file" class="btn-secondary">Escolha um CSV</label><input id="rw-setup-file" type="file" accept=".csv,text/csv"><button type="button" class="btn-secondary" data-act="cancel">Limpar prévia</button></div>'+
    '<p data-status role="status" aria-live="polite"></p><div class="rw-setup-preview" hidden tabindex="0" aria-label="Prévia de importação"><table><thead><tr><th scope="col">Linha</th><th scope="col">Nome</th><th scope="col">Nascimento</th><th scope="col">Situação</th></tr></thead><tbody></tbody></table></div>'+
    '<label class="rw-setup-confirm"><input type="checkbox" disabled> Revisei o arquivo e autorizo incluir somente as linhas prontas, sem sobrescrever pacientes.</label><button type="button" class="btn-primary" data-act="commit" disabled>Confirmar importação</button></details>';
  host.prepend(panel);
  const q=s=>panel.querySelector(s);
  ui={panel,file:q('input[type=file]'),ack:q('input[type=checkbox]'),table:q('.rw-setup-preview'),rows:q('tbody'),status:q('[data-status]'),commit:q('[data-act=commit]'),cancel:q('[data-act=cancel]')};
  q('[data-act=model]').addEventListener('click',template);ui.cancel.addEventListener('click',reset);
  ui.file.addEventListener('change',read);ui.commit.addEventListener('click',commit);
  ui.ack.addEventListener('change',()=>{ui.commit.disabled=busy||!ui.ack.checked||!draft?.ready.length||!good(draft.s);});
  panel.querySelectorAll('[data-step]').forEach(btn=>btn.addEventListener('click',()=>go(btn.dataset.step)));
  const page=byId('tab-configuracoes'),app=byId('app');
  const observer=new MutationObserver(()=>{
    update();
    if(page?.style.display==='none'||app?.style.display==='none'){if(draft||ui.status.textContent)reset();}
  });
  for(const target of [page,app].filter(Boolean))observer.observe(target,{attributes:true,attributeFilter:['style']});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden&&draft&&!busy)reset();});
  update();
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(typeof window==='object'?window:globalThis);
