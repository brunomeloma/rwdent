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
 const pts=['Paciente Ana (teste)','Paciente Bruno (teste)','Paciente Camila (teste)','Paciente Daniel (teste)'].map((nome,i)=>({id:i+1,clinica_id:ci,nome,telefone:'',email:'',cpf:'',nascimento:i<2?'1990-'+String(now.getMonth()+1).padStart(2,'0')+'-'+(i===0?'15':'23'):'1990-01-01',plano:'Particular',notas:'Registro de teste',prontuarios:[],arquivado:false,rw_doc_rev:0}));
 const profs=[{id:1,clinica_id:ci,nome:'Dentista demonstração',especialidade:'Clínica geral',cro:'CRO-MA 0000 (TESTE)',cor:'#d4735a',principal:true}];
 const appts=pts.map((p,i)=>({id:i+1,clinica_id:ci,paciente_id:p.id,nome:p.nome,data:date,horario:['08:30','10:00','14:00','15:30'][i],duracao:30,procedimento:['Avaliação inicial','Limpeza','Manutenção ortodôntica','Retorno'][i],telefone:'',prof_id:1,prof_nome:profs[0].nome,obs:i<2?'<!--AGSTATUS:'+['compareceu','confirmado'][i]+':AGSTATUS-->':''}));
 const tables={clinicas:[clinic],clinica_membros:[{id:1,user_id:member.id,clinica_id:ci,papel:'secretaria'}],agendamentos:appts,profissionais:profs,pacientes:pts,anamneses:[],anamnese_links:[],lista_espera:[],procedimentos_dentes:[],atendimentos_odonto:[],plano_tratamento:[],log_atividades:[],
 financeiro_config:[{id:1,clinica_id:ci,procs:'[]',mats:'[]',estoque:JSON.stringify({5:{atual:37,min:20,compra:100},8:{atual:12,min:20,compra:100}}),proc_insumos:'{}',vendas:'[]',despesas:'[]',combos:'[]',updated_at:new Date().toISOString()}]};

 const signedTables=['pacientes','anamneses','atendimentos_odonto'];
 if(params.has('perfil'))sessionStorage.removeItem('rw-fixture-signed-records');
 try {const persisted=JSON.parse(sessionStorage.getItem('rw-fixture-signed-records')||'null');if(persisted)for(const name of signedTables)if(Array.isArray(persisted[name]))tables[name]=persisted[name];}catch{}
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
      if(operation==='insert'||operation==='upsert'){found=[];for(const raw of Array.isArray(payload)?payload:[payload]){const value=copy(raw);if(signedTables.includes(name)&&value.rw_doc_rev==null)value.rw_doc_rev=0;let old=operation==='upsert'?table.find(r=>value.id!=null&&r.id===value.id):null;if(old){Object.assign(old,value);found.push(old)}else{if(value.id==null)value.id=Math.max(0,...table.map(r=>Number(r.id)||0))+1;table.push(value);found.push(value)}}}
      if(operation==='update')found.forEach(r=>{const rev=r.rw_doc_rev;Object.assign(r,copy(payload));if(signedTables.includes(name))r.rw_doc_rev=Number(rev||0)+1;});
      if(operation!=='select'&&signedTables.includes(name))sessionStorage.setItem('rw-fixture-signed-records',JSON.stringify(Object.fromEntries(signedTables.map(t=>[t,tables[t]]))));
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
 const receivedNoteFixtures=new Set();
 function receiptMock(params){
   if(!session()||params.p_clinica!==ci)return {data:null,error:{message:'NF_SEM_ACESSO'}};
   const row=tables.financeiro_config.find(r=>r.id===params.p_id);
   const hashes=params.p_assinaturas||[];
   if(!row||!hashes.length||!hashes.every(x=>/^[fk]:[a-f0-9]{64}$/.test(x)))return {data:null,error:{message:'NF_ENTRADA_INVALIDA'}};
   if(hashes.some(x=>receivedNoteFixtures.has(x)))return {data:null,error:{message:'NF_JA_RECEBIDA'}};
   if(row.updated_at!==params.p_revisao)return {data:null,error:{message:'NF_REVISAO_MUDOU'}};
   const stock=JSON.parse(row.estoque);
   for(const [id, entry] of Object.entries(params.p_entradas||{})){
     const mat=JSON.parse(row.mats).find(m=>String(m.id)===id&&!m.arquivado);
     const old=stock[id]||{atual:0,min:0,compra:0};
     if(!mat||!(entry.qtd>0)||Number(old.atual)+entry.qtd!==entry.final)return {data:null,error:{message:'NF_PREVIA_DIVERGENTE'}};
     stock[id]={...old,atual:entry.final};
   }
   hashes.forEach(x=>receivedNoteFixtures.add(x));
   row.estoque=JSON.stringify(stock);
   row.updated_at=new Date(Math.max(Date.now(),Date.parse(row.updated_at)+1)).toISOString();
   auditWrites.push({table:'financeiro_config',operation:'rwdent_receber_nota'});
   return {data:[{id:row.id,updated_at:row.updated_at,estoque:row.estoque}],error:null};
 }
 const api={auth:{getSession:async()=>({data:{session:session()},error:null}),signInWithPassword:async({email})=>{if(email!==owner.email&&email!==member.email)return {data:null,error:{message:'Use apenas a conta fictícia exibida.'}};sessionStorage.setItem(sessionKey,'1');return {data:{user,session:session()},error:null}},signOut:async()=>{sessionStorage.removeItem(sessionKey);return {error:null}},signUp:async({email})=>{if(email!=='nova-clinica@example.test')return {error:err};localStorage.setItem('rw-demo-alert-v1',JSON.stringify({at:new Date().toISOString(),read:false}));return {data:{user:{id:'fake-new-titular'},session:null},error:null}},resetPasswordForEmail:async()=>({error:err}),updateUser:async()=>({error:err}),getUser:async()=>({data:{user},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from:createQuery,rpc:async(name,params)=>name==='rwdent_receber_nota'?receiptMock(params||{}):name==='rw_painel_tv_operar'?tvMock(params||{}):({data:(name==='rwdent_minha_clinica'||name==='rwdent_minha_clinica_v2')?copy({...clinic,feature_alinhadores:false}):false,error:null}),
 storage:{from:()=>({list:async()=>({data:[],error:null}),upload:async()=>({error:err}),remove:async()=>({error:err}),createSignedUrl:async()=>({data:null,error:err}),getPublicUrl:()=>({data:{publicUrl:''}})})}};
  // RPC de checkout existe só no banco sintético; preserva rotas de fixture de outros módulos.
 const rwOtherFixtureRpc=api.rpc;
 api.rpc=async(name,p)=>{
   if(name!=='rwdent_fin_finalizar_itens')return rwOtherFixtureRpc(name,p);
   if(!session()||p.p_clinica!==ci)return {data:null,error:{code:'42501',message:'Clínica fixture inválida'}};
   seedFinancialFixture();
   const f=tables.financeiro_config.find(r=>String(r.id)===String(p.p_fin_id)&&r.clinica_id===ci&&r.updated_at===p.p_revisao);
   const patient=tables.pacientes.find(r=>String(r.id)===String(p.p_paciente)&&r.clinica_id===ci);
   const plan=(p.p_planos||[]).map(id=>tables.plano_tratamento.find(r=>String(r.id)===String(id)&&r.clinica_id===ci&&String(r.paciente_id)===String(p.p_paciente)&&r.status==='aprovado'));
   if(!f||!patient||plan.some(x=>!x))return {data:null,error:{code:'40001',message:'Snapshot fixture não confirmado'}};
   if(window.rwFixtureRejectPartial)return {data:null,error:{code:'23514',message:'Recusa atômica fixture'}};
   const previous=JSON.parse(f.vendas||'[]').find(v=>String(v.id)===String(p.p_aberta_id)&&v.status==='orcamento');
   const target=JSON.parse(p.p_vendas).find(v=>String(v.id)===String(p.p_fechada_id)&&v.status==='finalizada');
   if(!previous||!target)return {data:null,error:{code:'22023',message:'Venda fixture não confirmada'}};
   const atendimentos=tables.atendimentos_odonto;
   const row={...copy(p.p_atendimento),id:Math.max(0,...atendimentos.map(r=>Number(r.id)||0))+1,clinica_id:ci,paciente_id:patient.id};
   f.updated_at=new Date(Math.max(Date.now(),Date.parse(f.updated_at||0)+1)).toISOString();
   f.vendas=p.p_vendas; f.estoque=p.p_estoque;
   for(const r of plan)r.status='realizado';
   atendimentos.push(row);
   auditWrites.push({table:'financeiro_config',operation:'update'},{table:'plano_tratamento',operation:'update'},{table:'atendimentos_odonto',operation:'insert'});
   return {data:[{id:f.id,updated_at:f.updated_at,atendimento:copy(row)}],error:null};
 };
window.supabase={createClient:()=>api};
 // Second safety barrier in addition to connect-src 'none' in both HTML documents.

 /* AI demonstration only: never reaches an external provider or modifies fixture records. */
 const demoAiProposals=new Map();
 function demoAiNormalize(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
 const demoAiMoney=v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 function demoAiProposal(action,label,target){
   const id='fixture-review-'+Math.random().toString(36).slice(2);
   const proposal={id,action,label,target,args:{}};
   demoAiProposals.set(id,{...proposal,expires:Date.now()+5*60*1000});
   return proposal;
 }
 function demoAiAgenda(data){
   const wanted=typeof data==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(data)?data:date;
   const ap=tables.agendamentos.filter(a=>a.data===wanted);
   const counts={};ap.forEach(a=>{const h=String(a.horario||'').slice(0,5);counts[h]=(counts[h]||0)+1;});
   return {ok:true,tipo:'agenda',data:wanted,total:ap.length,parcial:false,horarios:Object.entries(counts).sort().map(([hora,quantidade])=>({hora,quantidade})),mensagem:'Horários registrados no cenário fictício; confirme a disponibilidade na agenda.'};
 }
 function demoAiLookup(name,args){
   if(name==='ver_agenda')return demoAiAgenda(args?.data);
   if(name==='buscar_paciente'){
     const q=demoAiNormalize(args?.nome);if(q.length<3)return {ok:false,codigo:'entrada_invalida',mensagem:'Informe ao menos três letras do nome.'};
     const found=tables.pacientes.filter(p=>!p.arquivado&&demoAiNormalize(p.nome).includes(q));
     return {ok:true,tipo:'pacientes',total:found.length,parcial:found.length>20,pacientes:found.slice(0,20).map(p=>({nome:p.nome}))};
   }
   if(name==='aniversariantes_mes'){
     const mes=Number(args?.mes||now.getMonth()+1);if(!Number.isInteger(mes)||mes<1||mes>12)return {ok:false,codigo:'entrada_invalida',mensagem:'Escolha um mês de 1 a 12.'};
     const found=tables.pacientes.filter(p=>!p.arquivado&&Number(String(p.nascimento).slice(5,7))===mes);
     return {ok:true,tipo:'aniversariantes',mes,total:found.length,parcial:found.length>20,aniversariantes:found.slice(0,20).map(p=>({nome:p.nome,dia:Number(String(p.nascimento).slice(8,10))}))};
   }
   if(name==='retornos_atrasados')return {ok:false,codigo:'revisao_nativa',tela:'resgate',mensagem:'Confira os retornos na tela do sistema. Uma consulta agendada nem sempre significa atendimento realizado.'};
   seedFinancialFixture();
   const config=tables.financeiro_config[0];
   if(!window.rwDemoClinicTools?.executeClinicTool)return {ok:false,codigo:'indisponivel',mensagem:'Consulta de demonstração indisponível.'};
   return window.rwDemoClinicTools.executeClinicTool(name,args,config);
 }
 function demoAiResponse(body){
   if(!session()||fixtureState!=='ativa')return {status:401,body:{error:'Entre em uma conta fictícia ativa para continuar.'}};
   if(body.action==='review_proposal'){
     const p=body.proposal||{},saved=demoAiProposals.get(p.id);
     if(!saved||saved.expires<Date.now()||p.action!==saved.action||p.label!==saved.label||p.target!==saved.target||JSON.stringify(p.args||{})!==JSON.stringify(saved.args))return {status:409,body:{error:'Revisão expirada ou inválida. Peça novamente.'}};
     demoAiProposals.delete(p.id);
     return {status:200,body:{ok:true,navigation:{action:saved.action,target:saved.target,args:{}},refreshApp:false,simulated:true}};
   }
   if(body.action==='clinic_lookup'){
     const tool=body.tool||{},result=demoAiLookup(tool.name,tool.args||{});
     return {status:200,body:{result,refreshApp:false,simulated:true}};
   }
   const msg=String(body.messages?.filter(m=>m.role==='user').at(-1)?.content||body.message||body.query||'');
   const q=demoAiNormalize(msg);
   if(!q)return {status:400,body:{error:'Digite uma mensagem.'}};
   let reply='',result,proposals=[];
   if(/\b(agendar|marcar|remarcar|reagendar|cancelar)\b/.test(q)){
     reply='Abra a agenda para revisar os dados e confirmar no formulário original. Nenhuma consulta foi alterada.';
     proposals=[demoAiProposal('abrir_agenda','Revisar na agenda','calendario')];
   } else if(/(estoque|material|insumo|nota|kit)/.test(q)&&/(adicion|repor|entrada|nota|kit|lancar|venda)/.test(q)){
     reply='A entrada de insumos precisa de conferência. Para o kit promocional fictício: 3 clareamentos de consultório e 3 caseiros. Abra o estoque e revise antes de confirmar; nenhum saldo ou valor foi alterado.';
     proposals=[demoAiProposal('abrir_estoque','Revisar entrada','estoque_fin')];
   } else if(/(orcamento|dente|dentes|proposta)/.test(q)){
     reply='Use o formulário de prévia do orçamento para indicar procedimento, dentes e forma de pagamento. Os valores vêm do catálogo fictício e não serão salvos nem recalculados.';
     proposals=[demoAiProposal('abrir_orcamentos','Revisar orçamento do paciente','pacientes')];
   } else if(/(preco|valor|quanto custa|profilaxia|limpeza)/.test(q)){
     const query=q.replace(/^(?:quanto custa|qual (?:e )?o (?:preco|valor)|quanto e|preco|valor|consulte|mostre)\s*(?:da |do |de )?/,'').replace(/[?.!]$/,'').trim();
     if(query.length>2){result=demoAiLookup('buscar_preco_procedimento',{nome:query});reply=result.ok?'Preço consultado no catálogo fictício.':result.mensagem;}
     else {reply='Informe o nome do procedimento para consultar o preço cadastrado.';}
     proposals=[demoAiProposal('abrir_procedimentos','Revisar tabela de preços','procedimentos_fin')];
   } else if(/(estoque|insumo|material|acabando|baixo)/.test(q)){
     result=demoAiLookup('consultar_estoque',{somente_baixo:true});
     reply=result.ok?'Materiais fictícios abaixo do mínimo, sem alteração de saldo.':result.mensagem;
     proposals=[demoAiProposal('abrir_estoque','Ver estoque','estoque_fin')];
   } else if(/horario.*livre|vaga|livre/.test(q)){
     result=demoAiAgenda();reply='Veja os horários registrados na agenda fictícia. Para saber quais vagas estão livres, confira o profissional e a duração na agenda antes de marcar.';
     proposals=[demoAiProposal('abrir_agenda','Conferir agenda','calendario')];
   } else if(/agenda|consulta.*hoje|atendimento.*hoje/.test(q)){
     result=demoAiAgenda();reply='Há '+result.total+' agendamentos de demonstração hoje. Confira os detalhes na agenda.';
     proposals=[demoAiProposal('abrir_agenda','Abrir agenda','calendario')];
   } else if(/retorno|resgate/.test(q)){
     reply='Confira os retornos atrasados na tela do sistema, com o histórico de atendimento. Não alterei registros.';
     proposals=[demoAiProposal('abrir_retornos','Revisar retornos','resgate')];
   } else if(/aniversari/.test(q)){
     result=demoAiLookup('aniversariantes_mes',{});reply='Aniversariantes fictícios do mês.';
   } else if(/paciente/.test(q)){
     reply='Os pacientes desta prévia são fictícios. Para localizar alguém ou revisar retornos, abra a lista de pacientes.';
     proposals=[demoAiProposal('abrir_pacientes','Abrir pacientes','pacientes')];
   } else if(/venda|recebi|despesa|paguei|pix|maquininha/.test(q)){
     reply='Abra a tela de vendas para conferir forma de pagamento, taxa e valor. Nenhum lançamento foi realizado.';
     proposals=[demoAiProposal('abrir_vendas','Revisar venda','vendas_fin')];
   } else {
     reply='Estou na demonstração isolada. Posso mostrar agenda, horários, estoque, preços e prévia de orçamento. Para ações de escrita, abro somente a tela de revisão.';
   }
   return {status:200,body:{reply,result,proposals,refreshApp:false,simulated:true}};
 }
 function demoFetch(input,opts={}){
   let url;try{url=new URL(typeof input==='string'?input:input.url,location.href)}catch{}
   if(url?.origin===location.origin&&url.pathname==='/api/chat'&&String(opts.method||'GET').toUpperCase()==='POST'){
     try{const r=demoAiResponse(JSON.parse(opts.body||'{}'));return Promise.resolve(new Response(JSON.stringify(r.body),{status:r.status,headers:{'Content-Type':'application/json'}}));}catch(e){return Promise.resolve(new Response(JSON.stringify({error:'Falha na demonstração.'}),{status:400,headers:{'Content-Type':'application/json'}}));}
   }
   return Promise.resolve(new Response(JSON.stringify({error:err.message}),{status:403,headers:{'Content-Type':'application/json'}}));
 }
 window.fetch=demoFetch;
 window.open=()=>{if(typeof showToast==='function')showToast('Links externos estão bloqueados nesta demonstração.','warn');return null};
 document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(!a)return;const u=new URL(a.href,location.href);if(u.protocol==='blob:'||u.protocol==='data:'||u.hash&&u.pathname===location.pathname)return;if(u.origin===location.origin&&['/','/app.html','/index.html','/tests/fixtures/danfe-kit-ficticia.pdf','/painel-tv.html','/comercial.html','/admin-demo.html','/privacidade.html','/termos.html'].includes(u.pathname))return;e.preventDefault();if(typeof showToast==='function')showToast('Link externo desativado neste ambiente de teste.','warn');},true);
 try{localStorage.setItem('rwdent_tour_visto_'+user.id,'1');localStorage.removeItem('rwdent-push-on')}catch{}
 window.rwExemploNotaKit=async function(){
  if(typeof nfAbrirRevisao!=='function'||!window.RW_INVOICE)return;
  nfAbrirRevisao([{material_id:901,componente_kit:true,grupo_kit:'demo',kits_nota:1,unidades_por_kit:3,produto_nota:'KIT PROMOCIONAL — 3 clareamentos de consultório',quantidade_nota:3,unidade_nota:'UN',quantidade:3,material_unid:'unid',valor_unitario:null,revisar_quantidade:true,confianca:'baixa',observacao:'Composição explícita de 1 kit: 3 clareamentos de consultório. Confira a unidade cadastrada. Preço total do kit não atribuído ao componente.'},
  {material_id:902,componente_kit:true,grupo_kit:'demo',kits_nota:1,unidades_por_kit:3,produto_nota:'KIT PROMOCIONAL — 3 clareamentos caseiros grátis',quantidade_nota:3,unidade_nota:'UN',quantidade:3,material_unid:'unid',valor_unitario:null,revisar_quantidade:true,confianca:'baixa',observacao:'Composição explícita de 1 kit: 3 clareamentos caseiros de bonificação. Não atribuir custo do kit a este item.'}],{assinatura:await RW_INVOICE.assinaturaArquivos([new Blob(['demo-kit-ficticio'])],ci)});
 };
 window.rwExemploNota=async function(){
  if(typeof nfAbrirRevisao!=='function'||!window.RW_INVOICE)return;
  nfAbrirRevisao([{material_id:5,unidades_por_embalagem:100,produto_nota:'AGULHA CURTA CX 100 UN — exemplo de nota',quantidade_nota:3,unidade_nota:'CX',quantidade:300,material_unid:'UNID',valor_unitario:.45,revisar_quantidade:false,observacao:'3 caixas × 100 unidades'},
  {material_id:8,produto_nota:'BABADOR PCT — embalagem não especificada',quantidade_nota:2,unidade_nota:'PCT',quantidade:null,material_unid:'unid',valor_unitario:null,revisar_quantidade:true,observacao:'Confira quantas unidades existem em cada pacote antes de adicionar.'}],{assinatura:await RW_INVOICE.assinaturaArquivos([new Blob(['demo-caixa-ficticia'])],ci)});
 };
})();
