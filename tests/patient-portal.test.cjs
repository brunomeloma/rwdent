const test=require('node:test');
const assert=require('node:assert/strict');
const {makeHandler,buildSnapshot}=require('../api/portal-paciente.js');
const cid='cccccccc-cccc-4ccc-accc-cccccccccccc',other='dddddddd-dddd-4ddd-addd-dddddddddddd';
const clinic={id:cid,user_id:'titular',nome_cli:'Clínica fictícia',status:'aprovado'};
const patient={id:1,nome:'Ana Teste',cpf:'SIGILO',termo_consentimento:{rwVersoes:[
 {date:'2026-12-18',patient:{id:1,cpf:'SIGILO'},clinic:{id:cid},text:'Termo fictício',signatures:{paciente:{image:'SIGILO'},profissional:{image:'SIGILO'}}},
 {date:'2026-12-18',patient:{id:2},clinic:{id:cid},text:'OUTRA FICHA',signatures:{paciente:{image:'a'},profissional:{image:'b'}}}
]}};
const input={patient,today:'2026-12-18',
 agendas:[{clinica_id:cid,paciente_id:1,data:'2026-12-19',horario:'09:00',obs:'SIGILO'}, {clinica_id:other,paciente_id:1,data:'2026-12-19',horario:'22:22'}],
 vendas:[{pacienteId:1,status:'orcamento',total:749.18,data:'2026-12-18',itens:[{nome:'Procedimento',custo:'SIGILO'}]}, {pacienteId:2,status:'orcamento',total:999999,data:'2026-12-18'}, {pacienteId:1,status:'finalizada',pagamentos:[{valor:38.17,data:'2026-12-18',forma:'pix',obs:'SIGILO'}]}]};
const selected=['consultas','orcamentos','termos','pagamentos'];
test('removes confidential fields, other patient and clinic; keeps original amounts',()=>{
 const r=buildSnapshot({...input,clinic,pid:'1',chosen:selected});
 assert.deepEqual(Object.values(r.secoes).map(x=>x.length),[1,1,1,1]);
 assert.equal(r.secoes.orcamentos[0].total,749.18);
 assert.equal(r.secoes.pagamentos[0].valor,38.17);
 assert.equal(r.secoes.termos[0].texto,'Termo fictício');
 assert.doesNotMatch(JSON.stringify(r),/SIGILO|OUTRA FICHA|999999|22:22/);
 assert.deepEqual(Object.keys(buildSnapshot({...input,clinic,pid:'1',chosen:['consultas']}).secoes),['consultas']);
});
test('HTTP state, owner, preview fidelity, header, one-time code, expiry, revoke',async()=>{
 let saved=null,now=Date.parse('2026-12-18T12:00:00Z'),archived=false,clinicName=clinic.nome_cli;
 const api=makeHandler({
  owner:async(auth,c)=>c===cid&&auth==='Bearer titular'?{...clinic,nome_cli:clinicName}:null,
  inputs:async(c,p)=>c===cid&&p==='1'&&!archived?input:null,
  allowed:async r=>r.clinic_id===cid&&r.patient_id==='1'&&!archived,
  issue:async r=>{saved={...r};},
  revoke:async()=>{saved=null;},
  read:async(s,ts)=>saved?.session_hash===s&&saved.session_expires_at>ts&&saved.expires_at>ts?saved:null,
  redeem:async(c,s,ts,exp)=>{if(saved?.code_hash!==c||saved.redeemed_at||saved.expires_at<=ts)return null;Object.assign(saved,{redeemed_at:ts,session_hash:s,session_expires_at:exp});return saved;},
  end:async s=>{if(saved?.session_hash===s)saved.session_hash=null;}
 },()=>now);
 const admin={authorization:'Bearer titular'},scope={clinicId:cid,patientId:'1',selected};
 async function req(body,headers={},method='POST'){
  const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(k){this.code=k;return this;},json(data){this.data=data;return this;}};
  await api({method,body,headers:{'content-type':'application/json','x-rwdent-portal':'1','sec-fetch-site':'same-origin',...headers}},response);
  return response;
 }
 assert.equal((await req({action:'preview',...scope})).code,403);
 assert.equal((await req({action:'preview',...scope,clinicId:other},admin)).code,403);
 assert.equal((await req({action:'preview',...scope,patientId:'2'},admin)).code,404);
 assert.equal((await req({action:'preview',...scope},{...admin,'sec-fetch-site':'cross-site'})).code,403);
 assert.equal((await req({action:'read'}, {},'GET')).code,405);
 const preview=await req({action:'preview',...scope},admin);assert.equal(preview.code,200);assert.equal(saved,null);
 const issue=()=>req({action:'issue',...scope,review:preview.data.review},admin);
 clinicName='Mudança fictícia';assert.equal((await issue()).code,409);clinicName=clinic.nome_cli;
 const one=await issue();assert.equal(one.code,200);assert.match(one.data.code,/^[A-Za-z0-9_-]{43}$/);
 assert.doesNotMatch(JSON.stringify(saved),new RegExp(one.data.code));
 const redeem=()=>req({action:'redeem',code:one.data.code});
 const race=await Promise.all([redeem(),redeem()]);
 assert.deepEqual(race.map(x=>x.code).sort(),[200,401]);
 const ok=race.find(x=>x.code===200),cookie=ok.headers['Set-Cookie'];
 assert.match(cookie,/Secure; HttpOnly; SameSite=Strict; Max-Age=900/);
 assert.equal(ok.headers['Cache-Control'],'private, no-store, max-age=0');
 assert.equal(ok.headers['Referrer-Policy'],'no-referrer');
 const read=()=>req({action:'read'},{cookie:cookie.split(';')[0]});
 assert.equal((await read()).data.snapshot.secoes.orcamentos[0].total,749.18);
 archived=true;assert.equal((await read()).code,401);archived=false;
 now+=15*60000;assert.equal((await read()).code,401);
 const two=await issue(),opened=await req({action:'redeem',code:two.data.code});
 assert.equal(opened.code,200);
 assert.equal((await req({action:'revoke',...scope},admin)).code,200);
 assert.equal((await req({action:'read'},{cookie:opened.headers['Set-Cookie'].split(';')[0]})).code,401);
 const expired=await issue();now+=24*3600000;
 assert.equal((await req({action:'redeem',code:expired.data.code})).code,401);
});
