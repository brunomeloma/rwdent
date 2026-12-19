'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHmac,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const bill=fs.readFileSync(path.join(__dirname,'../lib/rwdent-billing.js'),'utf8');
const del=fs.readFileSync(path.join(__dirname,'../api/admin-deletar-clinica.js'),'utf8');
const clinic='00000000-0000-4000-8000-000000000101';
const holder='00000000-0000-4000-8000-000000000102';
const secret='fixture-signing-key-not-real';
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',SUPABASE_ANON_KEY:'fixture-anon',MERCADOPAGO_ACCESS_TOKEN:'fixture-provider',MERCADOPAGO_WEBHOOK_SECRET:secret};
function sandbox(code,{createClient=()=>{throw Error('db desautorizado');},fetch=()=>{throw Error('rede desautorizada');},overrides={}}={}){
 const c={module:{exports:{}},require:n=>n==='crypto'?{createHmac,timingSafeEqual}:{createClient},fetch,process:{env:{...env,...overrides}},
  Date,Buffer,AbortSignal,URL,console:{warn(){}},JSON};
 new vm.Script(code).runInNewContext(c);
 return c.module.exports;
}
async function call(handler,req){
 const output={};
 const r={setHeader(){},status(n){output.status=n;return r;},json(data){output.data=data;return output;}};
 await handler(req,r);
 return output;
}
function mockCheckout(options={}){
 const operations=[], reservations=new Set();
 const cli={id:clinic,user_id:holder,status:options.status||'aprovado',email:options.email??'fixture@invalid.example',
  expira_em:new Date(Date.now()-60000).toISOString(),mp_subscription_id:options.previous??null};
 const admin={
  from(table){
   const q={select(){return q;},eq(){return q;},is(){return q;},limit(){return q;},
    maybeSingle(){return Promise.resolve({data:table==='clinicas'?cli:null,error:null});},
    update(payload){operations.push('save');return {eq(){return this;},is(){return this;},select(){return this;},
     maybeSingle(){return Promise.resolve(options.noSave?{data:null,error:null}:{data:{id:clinic,mp_subscription_id:payload.mp_subscription_id},error:null});}};},
    insert(row){
     const key=row.anterior_id;
     if(reservations.has(key)) return Promise.resolve({error:{code:'23505'}});
     reservations.add(key);operations.push('reserve');return Promise.resolve({error:null});
    },
    then(resolve){
     return Promise.resolve({data:options.member?[{clinica_id:clinic}]:[],error:null}).then(resolve);
    }};
   return q;
  }
 };
 const mod=sandbox(bill,{overrides:options.overrides||{},createClient:(_u,key)=>key===env.SUPABASE_ANON_KEY?{auth:{getUser:async()=>({data:{user:{id:holder}}})},rpc:async()=>({data:!!options.admin})}:admin,
 fetch:async (url,request)=>{
  const out=options.checkoutUrl||'https://www.mercadopago.com.br/subscriptions/checkout?fixture=1';
  assert.equal(new URL(url).hostname,'api.mercadopago.com');
  if(request.method==='POST'){operations.push('post');if(options.providerError)return {ok:false,status:options.providerError,json:async()=>({message:'fixture provider error'})};return {ok:true,status:200,json:async()=>({id:'nova-ficticia',init_point:out})};}
  return {ok:true,json:async()=>({id:optsPrevious(),external_reference:clinic,status:options.previousStatus||'pending'})};
 }});
 function optsPrevious(){return options.previous??null;}
 const req={method:'POST',headers:{authorization:'Bearer fixture'},body:{clinicaId:clinic}};
 return {h:mod.makeHandler(options.admin?'admin':'owner'),req,operations};
}
test('renovação não libera checkout duplicado em concorrência nem inclui nova cobrança com assinatura pendente',async()=>{
 const f=mockCheckout();
 const pair=await Promise.all([call(f.h,f.req),call(f.h,f.req)]);
 assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
 assert.deepEqual(f.operations,['reserve','post','save']);
 const pending=mockCheckout({previous:'assinatura-antiga'});
 assert.equal((await call(pending.h,pending.req)).status,409);
 assert.deepEqual(pending.operations,[]);
});
test('checkout não é entregue sem vínculo salvo, origem confiável, titularidade ou clínica elegível',async()=>{
 for(const [options,expect] of [[{noSave:true},503],[{member:true},403],[{status:'rejeitado'},403],
   [{checkoutUrl:'https://checkout.fixture.invalid'},502]]){
  const f=mockCheckout(options);
  const r=await call(f.h,f.req);assert.equal(r.status,expect);assert.equal(r.data.link,undefined);
 }
});
test('endpoint de exclusão definitiva não chama banco nem Auth',async()=>{
 const h=sandbox(del,{});
 assert.equal((await call(h,{method:'POST'})).status,423);
});

test('provider rejection keeps original reservation and blocks another POST',async()=>{
 for(const status of [400,401,403,429,500,502]){
  const f=mockCheckout({providerError:status});
  assert.equal((await call(f.h,f.req)).status,502);
  assert.equal((await call(f.h,f.req)).status,409);
  assert.deepEqual(f.operations,['reserve','post']);
 }
});
test('invalid local configuration never takes a payment reservation',async()=>{
 for(const options of [{email:'invalid'},{overrides:{APP_URL:'not a url'}},{overrides:{APP_URL:'http://rwdent.com.br'}}]){
  const f=mockCheckout(options);
  const r=await call(f.h,f.req);
  assert.ok(r.status===400||r.status===503);
  assert.deepEqual(f.operations,[]);
 }
});
