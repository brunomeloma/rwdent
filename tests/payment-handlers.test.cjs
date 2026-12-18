// Runs the real handlers with injected in-memory test dependencies. No network,
// production credentials, database connection, checkout creation or charges.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const crypto = require('node:crypto');
const loadHandler = file => readFileSync(join(__dirname, '..', 'api', file), 'utf8');
test('renewal: 12 scenarios against a fake Mercado Pago, clinic and login', async () => {
  const fixtureSub={id:'mp-1',external_reference:'clinic',status:'pending',init_point:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=mp-1',auto_recurring:{currency_id:'BRL',transaction_amount:69.90,frequency:1,frequency_type:'months'}};
  const env={SUPABASE_URL:'stub',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',MERCADOPAGO_ACCESS_TOKEN:'stub'};
  const m={exports:{}};
  let clinic,user,search,prior,reserved,posts,writes,failWrite,postFail;
  function reset(){clinic={id:'clinic',nome_cli:'Teste',status:'aprovado',expira_em:'2020-01-01T00:00:00Z',mp_subscription_id:null};user={id:'user',email:'owner@example.test',email_confirmed_at:'2019-01-01'};search=[];prior=null;reserved=false;posts=0;writes=0;failWrite=false;postFail=false;}
  function createClient(url,key){if(key==='anon')return {auth:{getUser:async()=>({data:{user},error:null})}};
  return {from(table){if(table==='rwdent_renewal_attempts')return {insert:async()=>{if(reserved)return {error:{code:'23505'}};reserved=true;return {error:null}}};
  let update=null;return {eq(){return this},is(){return this},select(){return this},update(x){update=x;return this},async maybeSingle(){if(!update)return {data:{...clinic}};writes++;if(failWrite)return {error:true};clinic.mp_subscription_id=update.mp_subscription_id;return {data:{mp_subscription_id:update.mp_subscription_id}};}}}}}
  async function fakeFetch(url,opts){if(url.includes('/search?'))return {ok:true,json:async()=>({paging:{total:search.length},results:search.slice()})};
  if(opts.method==='POST'){posts++;if(postFail)throw Error('timeout');return {ok:true,json:async()=>({...fixtureSub})};}
  const id=url.split('/').at(-1);const result=prior?.id===id?prior:search.find(x=>x.id===id);return {ok:!!result,json:async()=>result};}
  new Function('require','module','process','fetch','console',loadHandler('mercadopago-renovar.js'))(()=>({createClient}),m,{env},fakeFetch,{error(){}});
  async function run(expected){let code,body;await m.exports({method:'POST',headers:{authorization:'Bearer synthetic'}},{setHeader(){},status(x){code=x;return this},json(x){body=x}});assert.equal(code,expected);if(expected!==200)assert.equal(body.link,undefined);return body;}
  reset();let out=await run(200);assert.equal(out.link,fixtureSub.init_point);assert.equal(posts,1);assert.equal(writes,1);
  prior=fixtureSub;await run(200);assert.equal(posts,1);assert.equal(writes,1);
  reset();clinic.status='pendente';await run(403);assert.equal(posts,0);
  reset();clinic.status='rejeitado';await run(403);assert.equal(posts,0);
  reset();user.email_confirmed_at=null;await run(403);assert.equal(posts,0);
  reset();clinic.expira_em='2099-01-01';await run(403);assert.equal(posts,0);
  reset();clinic.mp_subscription_id='mp-1';prior={...fixtureSub,status:'authorized'};await run(409);assert.equal(posts,0);
  reset();failWrite=true;await run(503);assert.equal(posts,1);await run(409);assert.equal(posts,1);search=[fixtureSub];failWrite=false;await run(200);assert.equal(posts,1);
  reset();postFail=true;await run(503);await run(409);assert.equal(posts,1);
  reset();await Promise.all([run(200),run(409)]);assert.equal(posts,1);
  reset();search=[{...fixtureSub,init_point:'https://evil.example/subscriptions/checkout?preapproval_id=mp-1'}];await run(409);assert.equal(writes,0);
  reset();search=[fixtureSub,{...fixtureSub,id:'mp-2'}];await run(409);assert.equal(posts,0);
});

test('webhook: authenticated notification and replay-safe payment handling', async () => {
  const module = {exports:{}};
  const env = {
    SUPABASE_URL:'stub', SUPABASE_SERVICE_ROLE_KEY:'stub', MERCADOPAGO_ACCESS_TOKEN:'stub',
    MERCADOPAGO_WEBHOOK_SECRET:'fake-testing-secret'
  };
  const approved = new Date(Date.now()-60_000).toISOString();
  const expectedExpiry = new Date(Date.parse(approved)+31*86400000).toISOString();
  let calls, fetches, writes, database, sub, payment;
  const reset = () => {
    calls=0; fetches=0; writes=0;
    database={id:'clinic',mp_subscription_id:'sub1',status:'aprovado',expira_em:'2020-01-01T00:00:00Z'};
    sub={id:'sub1',external_reference:'clinic',status:'authorized',auto_recurring:{currency_id:'BRL',transaction_amount:69.90}};
    payment={id:1,status:'approved',external_reference:'clinic',currency_id:'BRL',transaction_amount:69.90,date_approved:approved};
  };
  function createClient() {
    calls++;
    return {from(table){
      assert.equal(table,'clinicas');
      let update;
      const filters = {};
      return {
        update(fields){ update=fields; return this; },
        eq(field,value){ filters[field]=value; return this; },
        neq(field,value){ assert.equal(field,'status'); assert.equal(value,'rejeitado'); return this; },
        async or(filter){
          assert.equal(filter,'and(status.neq.aprovado,expira_em.is.null),expira_em.lt.'+update.expira_em);
          if (database.status !== 'rejeitado' &&
              filters.id === database.id && filters.mp_subscription_id === database.mp_subscription_id &&
              ((!database.expira_em && database.status !== 'aprovado') ||
                (database.expira_em && database.expira_em < update.expira_em))) {
            writes++; Object.assign(database, update);
          }
          return {error:null};
        }
      };
    }};
  }
  async function fakeFetch(url) {
    const u=new URL(url); fetches++;
    assert.equal(u.origin,'https://api.mercadopago.com');
    const resources={
      '/v1/payments/1':payment,
      '/preapproval/sub1':sub,
      '/authorized_payments/search':{results:[{payment:{id:1},preapproval_id:'sub1'}]},
      '/authorized_payments/20':{payment:{id:1},preapproval_id:'sub1'}
    };
    assert.ok(resources[u.pathname],u.pathname);
    return {ok:true,json:async()=>resources[u.pathname]};
  }
  new Function('require','module','process','fetch','console',loadHandler('mercadopago-webhook.js'))(
    x=>x==='crypto'?crypto:{createClient}, module, {env}, fakeFetch, {error(){},warn(){},log(){}}
  );
  const ts=String(Math.floor(Date.now()/1000)), requestId='testing-id';
  function makeRequest(topic='payment',id='1'){
    const h=crypto.createHmac('sha256',env.MERCADOPAGO_WEBHOOK_SECRET)
      .update('id:'+id+';request-id:'+requestId+';ts:'+ts+';').digest('hex');
    return {method:'POST',query:{'data.id':id,type:topic},body:{type:topic,data:{id}},
      headers:{'x-signature':'ts='+ts+',v1='+h,'x-request-id':requestId}};
  }
  async function send(req, expected){
    let status;
    await module.exports(req,{status(n){status=n;return this;},json(){}});
    assert.equal(status,expected);
  }
  reset();
  for (const [change,status] of [
    [r=>delete r.headers['x-signature'],401],
    [r=>delete r.headers['x-request-id'],401],
    [r=>r.headers['x-signature']=r.headers['x-signature'].replace(/v1=.*/, 'v1='+'0'.repeat(64)),401],
    [r=>r.body.data.id='tampered',401],
    [r=>r.query['data.id']='tampered',401],
    [r=>delete r.query['data.id'],401],
    [r=>r.body.type='subscription_preapproval',400],
    [r=>r.method='GET',405]
  ]) {
    const r=makeRequest(); change(r); await send(r,status);
  }
  const noConfig=makeRequest(), original=env.MERCADOPAGO_WEBHOOK_SECRET;
  delete env.MERCADOPAGO_WEBHOOK_SECRET; await send(noConfig,503);
  env.MERCADOPAGO_WEBHOOK_SECRET=original;
  assert.equal(calls,0); assert.equal(fetches,0); assert.equal(writes,0);

  await send(makeRequest(),200);
  assert.equal(writes,1); assert.equal(database.expira_em,expectedExpiry);
  await send(makeRequest(),200);
  assert.equal(writes,1); assert.equal(database.expira_em,expectedExpiry);
  reset();
  await send(makeRequest('subscription_authorized_payment','20'),200);
  assert.equal(writes,1); assert.equal(database.expira_em,expectedExpiry);
  for (const mutate of [
    ()=>payment.transaction_amount=1, ()=>payment.currency_id='USD',
    ()=>payment.transaction_amount_refunded=69.90, ()=>payment.external_reference='other',
    ()=>payment.status='rejected', ()=>sub.status='paused', ()=>sub.status='cancelled',
    ()=>database.status='rejeitado', ()=>database.mp_subscription_id='already-replaced',
    ()=>database.expira_em=new Date(Date.now()+60*86400000).toISOString()
  ]) {
    reset(); mutate(); await send(makeRequest(),200); assert.equal(writes,0);
  }
});
