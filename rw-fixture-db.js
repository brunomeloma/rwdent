/* TESTE ISOLADO: sem Supabase real, sem API externa e sem persistência de registros. */
(function(){
 'use strict';
 const sessionKey='rw-fixture-session-v1';
 const roleKey='rw-fixture-role-v1',stateKey='rw-fixture-state-v1',params=new URLSearchParams(location.search),requested=params.get('perfil');
 if(requested==='secretaria'||requested==='titular'){sessionStorage.setItem(roleKey,requested);sessionStorage.setItem(stateKey,['vencida','revogada'].includes(params.get('estado'))?params.get('estado'):'ativa');sessionStorage.removeItem(sessionKey);}
 const fixtureState=sessionStorage.getItem(stateKey)||'ativa';
 const staff=sessionStorage.getItem(roleKey)==='secretaria';
 const owner={id:'demo-fixture-user',email:'demo@example.test'};
 const member={id:'demo-fixture-staff',email:'secretaria@example.test'};
 const user=staff?member:owner;
 const clinic={id:'demo-fixture-clinic',user_id:owner.id,status:fixtureState==='revogada'?'rejeitado':'aprovado',nome_cli:'Clínica Demonstração',nome_resp:'Equipe de demonstração',cor_marca:null,expira_em:fixtureState==='vencida'?'2020-01-01T00:00:00Z':null,telefone:'',email:user.email};
 const now=new Date(), date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
 const copy=x=>JSON.parse(JSON.stringify(x));
 const ci=clinic.id;
 const pts=['Paciente Ana (teste)','Paciente Bruno (teste)','Paciente Camila (teste)','Paciente Daniel (teste)'].map((nome,i)=>({id:i+1,clinica_id:ci,nome,telefone:'',email:'',cpf:'',nascimento:'1990-01-01',plano:'Particular',notas:'Registro de teste',prontuarios:[],arquivado:false}));
 const profs=[{id:1,clinica_id:ci,nome:'Dentista demonstração',especialidade:'Clínica geral',cro:'',cor:'#d4735a',principal:true}];
 const appts=pts.map((p,i)=>({id:i+1,clinica_id:ci,paciente_id:p.id,nome:p.nome,data:date,horario:['08:30','10:00','14:00','15:30'][i],duracao:30,procedimento:['Avaliação inicial','Limpeza','Manutenção ortodôntica','Retorno'][i],telefone:'',prof_id:1,prof_nome:profs[0].nome,obs:i<2?'<!--AGSTATUS:'+['compareceu','confirmado'][i]+':AGSTATUS-->':''}));
 const tables={clinicas:[clinic],clinica_membros:[{id:1,user_id:member.id,clinica_id:ci,papel:'secretaria'}],agendamentos:appts,profissionais:profs,pacientes:pts,anamneses:[],anamnese_links:[],lista_espera:[],procedimentos_dentes:[],atendimentos_odonto:[],plano_tratamento:[],log_atividades:[],
 financeiro_config:[{id:1,clinica_id:ci,procs:'[]',mats:'[]',estoque:JSON.stringify({5:{atual:37,min:20,compra:100},8:{atual:12,min:20,compra:100}}),proc_insumos:'{}',vendas:'[]',despesas:'[]',combos:'[]',updated_at:new Date().toISOString()}]};

 const auditWrites=[];let auditBefore=null;
 function seedFinancialFixture(){
   if(auditBefore)return;
   const row=tables.financeiro_config[0];
   const prices=copy(DEFAULT_PROCS_FIN),materials=copy(DEFAULT_MATS_FIN),recipes=copy(DEFAULT_PROC_INSUMOS_DATA);
   const fixed=prices.find(p=>p.id===5);fixed.precoFinal=749.18;fixed._precoManual=true;
   const legacy=prices.find(p=>p.id===6);legacy.precoFinal=611.23;delete legacy._precoManual;
   const mat=materials.find(m=>m.id===5);mat.preco=38.17;mat.custo=0.3817;
   if(recipes[5]?.length)recipes[5][0].qtd=0.27;
   // Demonstration-only material records; no real clinical inventory is read.
   materials.push({id:901,nome:'Clareamento de consultório — unidade (TESTE)',cat:'Clareamento',unid:'unid',qtde:1,preco:100,custo:100});
   materials.push({id:902,nome:'Clareamento caseiro — unidade (TESTE)',cat:'Clareamento',unid:'unid',qtde:1,preco:60,custo:60});
   Object.assign(row,{procs:JSON.stringify(prices),mats:JSON.stringify(materials),estoque:JSON.stringify({5:{atual:11,min:20,compra:100},8:{atual:12,min:20,compra:100},901:{atual:6,min:2,compra:8},902:{atual:7,min:2,compra:8}}),proc_insumos:JSON.stringify(recipes),combos:JSON.stringify(copy(DEFAULT_COMBOS_FIN)),cfg:JSON.stringify(copy(cfg)),taxas_cfg:JSON.stringify({...copy(taxasCfg),debito:2,credito:[5,...(taxasCfg.credito||[]).slice(1)]}),desc_cfg:JSON.stringify(copy(descCfg))});
   auditBefore=copy(row);
 }
 window.rwFixtureAudit={get initial(){return copy(auditBefore)},get current(){return copy(tables.financeiro_config[0])},get writes(){return copy(auditWrites)}};
 const err={message:'Ação externa desativada nesta demonstração.'};
 function createQuery(name){
  if(name==='financeiro_config')seedFinancialFixture();
  const table=tables[name]||(tables[name]=[]);let filters=[],sorts=[],cap=null,start=0,one=false,operation='select',payload=null,columns='*';
  const match=row=>filters.every(f=>f(row));
  const q={
   select(cols='*'){columns=cols;return this},
   eq(k,v){filters.push(r=>String(r[k])===String(v));return this},
   neq(k,v){filters.push(r=>String(r[k])!==String(v));return this},
   is(k,v){filters.push(r=>v===null?r[k]==null:r[k]===v);return this},
   in(k,v){filters.push(r=>Array.isArray(v)&&v.some(x=>String(x)===String(r[k])));return this},
   gt(k,v){filters.push(r=>r[k]>v);return this},gte(k,v){filters.push(r=>r[k]>=v);return this},lt(k,v){filters.push(r=>r[k]<v);return this},lte(k,v){filters.push(r=>r[k]<=v);return this},
   ilike(k,v){filters.push(r=>String(r[k]??'').toLowerCase().includes(String(v).replace(/%/g,'').toLowerCase()));return this},
   like(k,v){return this.ilike(k,v)},not(k,op,v){filters.push(r=>op==='is'?r[k]!=v:String(r[k])!==String(v));return this},
   or(){return this},filter(k,op,v){return typeof this[op]==='function'?this[op](k,v):this},
   order(k,opts={}){sorts.push([k,opts.ascending!==false]);return this},limit(n){cap=n;return this},range(a,b){start=a;cap=b-a+1;return this},
   single(){one=true;return this},maybeSingle(){one=true;return this},
   insert(v){operation='insert';payload=v;return this},update(v){operation='update';payload=v;return this},upsert(v){operation='upsert';payload=v;return this},delete(){operation='delete';return this},
   then(resolve,reject){
    try{
      if(operation!=='select')auditWrites.push({table:name,operation});
      let found=table.filter(match);
      if(operation==='insert'||operation==='upsert'){found=[];for(const raw of Array.isArray(payload)?payload:[payload]){const value=copy(raw);let old=operation==='upsert'?table.find(r=>value.id!=null&&r.id===value.id):null;if(old){Object.assign(old,value);found.push(old)}else{if(value.id==null)value.id=Math.max(0,...table.map(r=>Number(r.id)||0))+1;table.push(value);found.push(value)}}}
      if(operation==='update')found.forEach(r=>Object.assign(r,copy(payload)));
      if(operation==='delete')for(let i=table.length-1;i>=0;i--)if(match(table[i]))table.splice(i,1);
      if(sorts.length)found=[...found].sort((a,b)=>{for(const [key,asc] of sorts){const x=a[key],y=b[key];if(x!==y)return (x==null?-1:y==null?1:x<y?-1:1)*(asc?1:-1)}return 0});
      const count=found.length;found=found.slice(start,cap==null?undefined:start+cap);
      const data=copy(one?found[0]||null:found);return Promise.resolve({data,error:null,count}).then(resolve,reject);
    }catch(e){return Promise.resolve({data:one?null:[],error:{message:e.message}}).then(resolve,reject)}
   }
  };return q
 }
 const session=()=>sessionStorage.getItem(sessionKey)==='1'?{user,access_token:'fixture-only-not-a-real-token'}:null;
 const tvKey='rw-demo-tv-v1';
 function tvMock(params){
   if(params.p_clinica!==ci||!session())return {data:null,error:err};
   let state;try{state=JSON.parse(localStorage.getItem(tvKey)||'null')}catch{}
   state=state||{prox:1,fila:[],atual:null,token:null};
   if(params.p_acao==='adicionar'){state.fila.push({numero:state.prox++,primeiro_nome:params.p_nome?'Marina (teste)':null});}
   if(params.p_acao==='chamar'&&state.fila.length){state.atual={...state.fila.shift(),chamado_em:Date.now()}}
   if(params.p_acao==='repetir'&&state.atual)state.atual.chamado_em=Date.now();
   if(params.p_acao==='limpar')state.atual=null;
   if(params.p_acao==='parear'){if(staff)return {data:null,error:err};state.token=params.p_token;state.expira=Date.now()+8*3600000;}
   if(params.p_acao==='revogar'){if(staff)return {data:null,error:err};state.token=null;state.atual=null;}
   if(params.p_acao!=='listar')localStorage.setItem(tvKey,JSON.stringify(state));
   const atual=state.atual&&Date.now()-state.atual.chamado_em<120000?state.atual:null;
   return {data:{fila:state.fila,atual,dono:!staff,pareada:!!state.token},error:null};
 }
 const api={auth:{getSession:async()=>({data:{session:session()},error:null}),signInWithPassword:async({email})=>{if(email!==owner.email&&email!==member.email)return {data:null,error:{message:'Use apenas a conta fictícia exibida.'}};sessionStorage.setItem(sessionKey,'1');return {data:{user,session:session()},error:null}},signOut:async()=>{sessionStorage.removeItem(sessionKey);return {error:null}},signUp:async({email})=>{if(email!=='nova-clinica@example.test')return {error:err};localStorage.setItem('rw-demo-alert-v1',JSON.stringify({at:new Date().toISOString(),read:false}));return {data:{user:{id:'fake-new-titular'},session:null},error:null}},resetPasswordForEmail:async()=>({error:err}),updateUser:async()=>({error:err}),getUser:async()=>({data:{user},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from:createQuery,rpc:async(name,params)=>name==='rw_painel_tv_operar'?tvMock(params||{}):({data:(name==='rwdent_minha_clinica'||name==='rwdent_minha_clinica_v2')?copy({...clinic,feature_alinhadores:false}):false,error:null}),
 storage:{from:()=>({list:async()=>({data:[],error:null}),upload:async()=>({error:err}),remove:async()=>({error:err}),createSignedUrl:async()=>({data:null,error:err}),getPublicUrl:()=>({data:{publicUrl:''}})})}};
 window.supabase={createClient:()=>api};
 // Second safety barrier in addition to connect-src 'none' in both HTML documents.
 window.fetch=async()=>new Response(JSON.stringify({error:err.message}),{status:403,headers:{'Content-Type':'application/json'}});
 window.open=()=>{if(typeof showToast==='function')showToast('Links externos estão bloqueados nesta demonstração.','warn');return null};
 document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(!a)return;const u=new URL(a.href,location.href);if(u.protocol==='blob:'||u.protocol==='data:'||u.hash&&u.pathname===location.pathname)return;if(u.origin===location.origin&&['/','/app.html','/index.html','/tests/fixtures/danfe-kit-ficticia.pdf','/painel-tv.html','/comercial.html','/admin-demo.html','/privacidade.html','/termos.html'].includes(u.pathname))return;e.preventDefault();if(typeof showToast==='function')showToast('Link externo desativado neste ambiente de teste.','warn');},true);
 try{localStorage.setItem('rwdent_tour_visto_'+user.id,'1');localStorage.removeItem('rwdent-push-on')}catch{}
 window.rwExemploNotaKit=function(){
  if(typeof nfAbrirRevisao!=='function')return;
  nfAbrirRevisao([{material_id:901,produto_nota:'KIT PROMOCIONAL — 3 clareamentos de consultório',quantidade_nota:3,unidade_nota:'UN',quantidade:3,material_unid:'unid',valor_unitario:null,revisar_quantidade:true,confianca:'baixa',observacao:'Composição explícita de 1 kit: 3 clareamentos de consultório. Confira a unidade cadastrada. Preço total do kit não atribuído ao componente.'},
  {material_id:902,produto_nota:'KIT PROMOCIONAL — 3 clareamentos caseiros grátis',quantidade_nota:3,unidade_nota:'UN',quantidade:3,material_unid:'unid',valor_unitario:null,revisar_quantidade:true,confianca:'baixa',observacao:'Composição explícita de 1 kit: 3 clareamentos caseiros de bonificação. Não atribuir custo do kit a este item.'}]);
 };
 window.rwExemploNota=function(){
  if(typeof nfAbrirRevisao!=='function')return;
  nfAbrirRevisao([{material_id:5,produto_nota:'AGULHA CURTA CX 100 UN — exemplo de nota',quantidade_nota:3,unidade_nota:'CX',quantidade:300,material_unid:'UNID',valor_unitario:.45,revisar_quantidade:false,observacao:'3 caixas × 100 unidades'},
  {material_id:8,produto_nota:'BABADOR PCT — embalagem não especificada',quantidade_nota:2,unidade_nota:'PCT',quantidade:null,material_unid:'unid',valor_unitario:null,revisar_quantidade:true,observacao:'Confira quantas unidades existem em cada pacote antes de adicionar.'}]);
 };
})();
