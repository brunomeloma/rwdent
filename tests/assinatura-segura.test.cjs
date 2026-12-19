'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHmac,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const web=fs.readFileSync(path.join(__dirname,'../api/mercadopago-webhook.js'),'utf8');
const bill=fs.readFileSync(path.join(__dirname,'../lib/rwdent-billing.js'),'utf8');
const del=fs.readFileSync(path.join(__dirname,'../api/admin-deletar-clinica.js'),'utf8');
const clinic='00000000-0000-4000-8000-000000000101';
const holder='00000000-0000-4000-8000-000000000102';
const secret='fixture-signing-key-not-real';
const env={RWDENT_ENABLE_LEGACY_MP_WEBHOOK:'1',SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',SUPABASE_ANON_KEY:'fixture-anon',MERCADOPAGO_ACCESS_TOKEN:'fixture-provider',MERCADOPAGO_WEBHOOK_SECRET:secret};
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
function signed(type,id='500',timestamp=Date.now()){
 const ts=String(Math.floor(timestamp/1000)),reqId='fixture-request';
 const h=createHmac('sha256',secret).update('id:'+id.toLowerCase()+';request-id:'+reqId+';ts:'+ts+';').digest('hex');
 return {method:'POST',query:{'data.id':id,type},body:{type,data:{id}},headers:{'x-request-id':reqId,'x-signature':'ts='+ts+',v1='+h}};
}
function mockPayment(options={}){
 const observed=[],receipt=[];
 const start=new Date(Date.now()-86400000).toISOString();
 const sub={id:'assinatura-ficticia',status:'authorized',date_created:start,external_reference:clinic,
   auto_recurring:{frequency:1,frequency_type:'months',transaction_amount:69.9,currency_id:'BRL'}};
 if(options.trial) sub.auto_recurring.free_trial={frequency:3,frequency_type:'days'};
 const data={'/authorized_payments/500':{id:500,preapproval_id:sub.id,transaction_amount:69.9,currency_id:'BRL',payment:{id:600}},
  '/v1/payments/600':{id:600,status:'approved',currency_id:'BRL',transaction_amount:options.badAmount?68:69.9,
  date_approved:start,transaction_amount_refunded:options.refunded?69.9:0},
  '/authorized_payments/search?payment_id=600&limit=2':{results:[{id:500,payment:{id:600}}]},
  ['/preapproval/'+sub.id]:sub};
 const h=sandbox(web,{createClient:()=>({rpc:async(name,args)=>{receipt.push({name,args});return options.dbError?{error:{message:'fixture'}}:{data:'aplicado'};}}),
  fetch:async url=>{const u=new URL(url);assert.equal(u.hostname,'api.mercadopago.com');observed.push(u.pathname+u.search);
   assert.ok(data[u.pathname+u.search]);return {ok:true,json:async()=>data[u.pathname+u.search]};}});
 return {h,receipt,observed,start};
}
test('aviso sem assinatura, assinaturas inválidas, ID divergente, expiração ou método indevido não consultam provedor',async()=>{
 const h=sandbox(web,{});
 const no=signed('payment','600');no.headers={};
 assert.equal((await call(h,no)).status,401);
 const altered=signed('payment','600');altered.body.data.id='601';
 assert.equal((await call(h,altered)).status,401);
 const malformed=signed('payment','600');malformed.headers['x-signature']+='00';
 assert.equal((await call(h,malformed)).status,401);
 assert.equal((await call(h,signed('payment','600',Date.now()-9*86400000))).status,401);
 assert.equal((await call(h,{method:'GET'})).status,405);
});
test('assinatura apenas autorizada não libera mensalidade; trial explícito usa data do provedor',async()=>{
 const a=mockPayment(), r=await call(a.h,signed('subscription_preapproval','assinatura-ficticia'));
 assert.equal(r.status,200);assert.equal(a.receipt.length,0);
 const f=mockPayment({trial:true});
 assert.equal((await call(f.h,signed('subscription_preapproval','assinatura-ficticia'))).status,200);
 assert.equal(f.receipt[0].args.p_tipo,'trial');
 assert.equal(f.receipt[0].args.p_inicio,f.start);
});
test('pagamento recorrente precisa de comprovante na mesma assinatura e mantém chave canônica do pagamento',async()=>{
 const f=mockPayment();
 assert.equal((await call(f.h,signed('subscription_authorized_payment'))).status,200);
 assert.equal((await call(f.h,signed('payment','600'))).status,200);
 assert.equal(f.receipt[0].args.p_evento,'600');
 assert.equal(f.receipt[1].args.p_evento,'600');
 assert.equal(f.receipt[0].args.p_inicio,f.start);
 assert.equal(f.receipt[0].args.p_assinatura,'assinatura-ficticia');
 assert.equal(f.receipt[0].args.p_clinica,clinic);
 for(const params of [{badAmount:true},{refunded:true}]){
  const wrong=mockPayment(params);
  assert.equal((await call(wrong.h,signed('subscription_authorized_payment'))).status,200);
  assert.equal(wrong.receipt.length,0);
 }
});
test('falha de persistência deixa entrega pendente para retry',async()=>{
 const f=mockPayment({dbError:true});
 assert.equal((await call(f.h,signed('subscription_authorized_payment'))).status,503);
});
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
test('webhook desligado por padrao nunca acessa a rede nem o banco',async()=>{
 const h=sandbox(web,{overrides:{RWDENT_ENABLE_LEGACY_MP_WEBHOOK:undefined}});
 for(const req of [signed('payment','600'),{method:'POST'},{method:'GET'}]){
  const r=await call(h,req);
  assert.equal(r.status,410);assert.equal(r.data.code,'WEBHOOK_DESATIVADO');
 }
});
