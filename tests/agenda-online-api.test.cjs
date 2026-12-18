const {test}=require('node:test');
const a=require('node:assert/strict');
const {buildHandler}=require('../api/agendamento-online.js');
const U='00000000-0000-0000-0000-000000000001',V='00000000-0000-0000-0000-000000000002';
const env={RWDENT_BOOKING_ENABLED:'true',RWDENT_BOOKING_ORIGIN:'https://fixture.test',RWDENT_BOOKING_RATE_SECRET:'fixture-secret-only-not-production-000',
 SUPABASE_URL:'https://database.test',SUPABASE_ANON_KEY:'public-fixture',SUPABASE_SERVICE_ROLE_KEY:'service-fixture',VERCEL:'1'};
const response=(b,status=200)=>({ok:status===200,status,json:async()=>b});
function fixture(data,override={}){
 let calls=[];
 const handler=buildHandler({env:{...env,...override},request:async(url,opt)=>{
  calls.push([url,opt,obj(opt.body)]);
  if(url.endsWith('/auth/v1/user'))return response({id:U});
  return response(data);
 }});
 const obj=s=>s?JSON.parse(s):null;
 return {calls,async call(body,headers={},method='POST'){
  let ret,head={};const res={setHeader(k,v){head[k]=v;},status(s){this.s=s;return this;},json(v){ret={data:v,status:this.s,head};}};
  await handler({method,body,headers:{origin:env.RWDENT_BOOKING_ORIGIN,'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.20',...headers}},res);return ret;
 }};
}
test('Public payload projection and cache policy',async()=>{
 const f=fixture({code:'ok',clinic:'Clínica teste',slots:[{id:U,date:'2030-10-02',time:'08:30',phone:'0000',professional:'hidden'}]});
 const r=await f.call({mode:'public',action:'listar',code:U});
 a.equal(r.status,200);a.equal(r.head['Cache-Control'],'private, no-store');
 a.deepEqual(r.data.slots,[{id:U,date:'2030-10-02',time:'08:30'}]);
 const p=f.calls[0][2];a.match(p.p_rede,/^[a-f0-9]{64}$/);a.equal(p.p_nome,null);
});
test('Booking hashes idempotency and validates input without leaking server data',async()=>{
 const f=fixture({code:'ok',status:'pendente',expires:'2030-10-02T10:00:00Z'});
 const r=await f.call({mode:'public',action:'solicitar',code:U,slot:V,key:V,name:'Pessoa Fictícia',phone:'+55 (99) 90000-0001'});
 a.equal(r.status,200);a.deepEqual(Object.keys(r.data).sort(),['expires','ok','status']);
 a.notEqual(f.calls[0][2].p_chave,V);a.equal(f.calls[0][2].p_telefone,'99900000001');
 a.equal((await f.call({mode:'public',action:'solicitar',code:U,slot:V,key:V,name:'x',phone:'abc'})).status,400);
 a.equal((await f.call({mode:'public',action:'listar',code:U},{'x-vercel-forwarded-for':'192.0.2.20, 192.0.2.21'})).status,503);
 a.equal(f.calls.length,1);
});
test('Requires verified staff identity and disabled/external origins fail closed',async()=>{
 const f=fixture({code:'ok',owner:false,enabled:true,requests:[]});
 a.equal((await f.call({mode:'staff',action:'listar',clinic:V})).status,401);
 a.equal((await f.call({mode:'staff',action:'listar',clinic:V,p_usuario:V},{authorization:'Bearer fixture-token-00000000000'})).status,200);
 a.equal(f.calls[1][2].p_usuario,U);a.equal(f.calls[1][2].p_clinica,V);
 a.equal((await f.call({mode:'public',action:'listar',code:U},{origin:'https://other.test'})).status,403);
 const off=fixture({code:'ok'},{RWDENT_BOOKING_ENABLED:'false'});
 a.equal((await off.call({mode:'public',action:'listar',code:U})).status,503);a.equal(off.calls.length,0);
});
test('HTTP maps conflicts and rate limits',async()=>{
 const f=fixture({code:'rate'});
 const r=await f.call({mode:'public',action:'listar',code:U});
 a.equal(r.status,429);a.equal(r.head['Retry-After'],'60');
});
