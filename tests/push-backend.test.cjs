'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const source=readFileSync(join(__dirname,'../api/enviar-lembretes.js'),'utf8');
const pushSource=readFileSync(join(__dirname,'../api/push-subscribe.js'),'utf8');
const swSource=readFileSync(join(__dirname,'../sw.js'),'utf8');
const CLOCK=new Date('2026-12-19T02:55:00.000Z');
class Now extends Date {constructor(...args){super(...(args.length?args:[CLOCK]));}static now(){return +CLOCK;}}
const cfg={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'synthetic',SUPABASE_SERVICE_ROLE_KEY:'synthetic',
 LEMBRETES_SECRET:'chave-sintetica-nao-real',VAPID_PUBLIC_KEY:'simulada',VAPID_PRIVATE_KEY:'simulada'};
const EP='https://web.push.apple.com/fixture-', p256dh='B'.repeat(87), auth='A'.repeat(22);
const subscription=(id,user)=>({id,user_id:user,clinica_id:'a',endpoint:EP+id,p256dh,auth});
function authCron(ts=Math.floor(CLOCK/1000)){
 return {'x-rwdent-cron-ts':String(ts),'x-rwdent-cron-signature':crypto.createHmac('sha256',cfg.LEMBRETES_SECRET)
  .update('rwdent:enviar-lembretes:v1:'+ts).digest('hex')};
}
function app(code,{db,webpush,authUser='owner',env}={}){
 const mod={exports:{}};
 const fakeSupabase=(url,k)=>({from:db?.from,auth:{getUser:async()=>({data:{user:{id:authUser}},error:null})}});
 vm.runInNewContext(code,{module:mod,require:n=>n==='node:crypto'?crypto:n==='web-push'?webpush:{createClient:fakeSupabase},
  Buffer,URL,Intl,Date:Now,process:{env:{...cfg,...env}},console:{error(){}}});
 return mod.exports;
}
async function send(handler,req){
 const r={},headers={};
 await handler(req,{setHeader(k,v){headers[k]=v;},status(n){r.status=n;return this;},json(data){r.data=data;return r;}});
 return {...r,headers};
}
function mock(options={}){
 const events=[],sent=[],reservas=[],attempts=[];
 const raw={
  agendamentos:[
   {id:1,data:'2026-12-18',horario:'23:58',status:'confirmado',clinica_id:'a',nome:'Não enviar'},
   {id:2,data:'2026-12-19',horario:'00:02',status:'agendado',clinica_id:'a'},
   {id:3,data:'2026-12-18',horario:'23:57',status:'cancelado',clinica_id:'a'},
   {id:4,data:'2026-12-18',horario:'23:57',status:'compareceu',clinica_id:'a'},
   {id:5,data:'2026-12-18',horario:'23:57',status:'faltou',clinica_id:'a'},
   {id:6,data:'2026-12-18',horario:'23:57',status:'agendado',clinica_id:'vencida'},
   {id:7,data:'2026-12-18',horario:'22:00',status:'agendado',clinica_id:'a'}
  ],
  clinicas:[{id:'a',user_id:'owner',status:'aprovado',expira_em:null,lembrete_minutos:15},
   {id:'vencida',user_id:'outro',status:'aprovado',expira_em:'2021-01-01',lembrete_minutos:15}],
  clinica_membros:[
   {user_id:'membro',clinica_id:'a',papel:'secretaria'},
   {user_id:'ambiguo',clinica_id:'a',papel:'secretaria'},{user_id:'ambiguo',clinica_id:'b',papel:'secretaria'},
   {user_id:'outro',clinica_id:'b',papel:'secretaria'}],
  push_subscriptions:[subscription('dono','owner'),subscription('membro','membro'),
   subscription('revogado','sem-vinculo'),subscription('ambiguo','ambiguo'),subscription('alheio','outro')],
  push_enviados:reservas
 };
 if(options.onlyOwner)raw.push_subscriptions.splice(1);
 if(options.legacy)reservas.push({agendamento_id:1,tipo:'15min'});
 const db={from(table){
  let op='select',body,limit,single=false; const filters=[];
  function exec(){
   const all=raw[table]||[];
   const rows=all.filter(r=>filters.every(([k,v])=>Array.isArray(v)?v.includes(r[k]):r[k]===v)).slice(0,limit);
   events.push([table,op,filters,body]);
   if(op==='insert'){
    if(table==='push_enviados'&&reservas.some(r=>r.agendamento_id===body.agendamento_id&&r.tipo===body.tipo))return {error:{code:'23505'}};
    if(table==='push_subscriptions'&&all.some(r=>r.endpoint===body.endpoint))return {error:{code:'23505'}};
    all.push(body);return {error:null};
   }
   if(op==='update'){rows.forEach(r=>Object.assign(r,body));}
   if(op==='delete'){for(const r of rows)all.splice(all.indexOf(r),1);}
   return {data:single?rows[0]||null:rows,error:null};
  }
  const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},in(k,v){filters.push([k,v]);return q;},
   limit(v){limit=v;return q;},maybeSingle(){single=true;return q;},insert(v){op='insert';body=v;return q;},update(v){op='update';body=v;return q;},
   delete(){op='delete';return q;},then(resolve){return Promise.resolve(exec()).then(resolve);}};
  return q;
 }};
 const webpush={setVapidDetails(){},async sendNotification(s,p,o){
  attempts.push(s.endpoint);
  if(options.fail) throw Object.assign(Error('simulado'),{statusCode:options.fail});
  sent.push([s.endpoint,JSON.parse(p),o]);
 }};
 const req={method:'POST',headers:authCron(),query:{}};
 return {db,webpush,events,sent,attempts,raw,reservas,req};
}
test('cron autentica HMAC com validade, jamais lê segredo pela URL',async()=>{
 const f=mock(), h=app(source,f);
 assert.equal((await send(h,{method:'PUT',headers:authCron()})).status,405);
 assert.equal((await send(h,{method:'POST',headers:{},query:{secret:cfg.LEMBRETES_SECRET}})).status,401);
 assert.equal((await send(h,{method:'POST',headers:authCron(Math.floor(CLOCK/1000)-121)})).status,401);
 assert.equal((await send(h,{method:'POST',headers:{'x-cron-secret':cfg.LEMBRETES_SECRET}})).status,401);
 assert.equal(f.events.length,0);assert.equal(f.sent.length,0);
 assert.equal((await send(app(source,{...f,env:{RWDENT_CRON_ALLOW_LEGACY_HEADER:'1'}}),{method:'GET',headers:{'x-cron-secret':cfg.LEMBRETES_SECRET}})).status,200);
});
test('apenas consultas futuras ativas da clínica certa, incluindo meia-noite; sem nome ou detalhes no payload',async()=>{
 const f=mock(),h=app(source,f),r=await send(h,f.req);
 assert.equal(r.status,200);assert.equal(r.data.candidatas,2);
 assert.deepEqual(f.reservas.map(x=>x.agendamento_id),[1,2]);
 assert.deepEqual(f.sent.map(x=>x[0]),[EP+'dono',EP+'membro',EP+'dono',EP+'membro']);
 for(const [,payload,opt] of f.sent){assert.deepEqual(payload,{title:'RWDent',body:'Você tem um lembrete na agenda.'});assert.equal(opt.TTL,300);}
});
test('duplicidade entre chamadas evita reenvio e preserva reservas legadas',async()=>{
 const f=mock({legacy:true}), h=app(source,f);
 await Promise.all([send(h,f.req),send(h,f.req)]);
 assert.deepEqual(f.reservas.map(x=>[x.agendamento_id,x.tipo]),[[1,'15min'],[2,'agenda']]);
 assert.equal(f.sent.length,2);
});
test('desinstalação remove só o endpoint confirmado; falha transitória libera a próxima tentativa',async()=>{
 let f=mock({fail:410,onlyOwner:true}),r=await send(app(source,f),f.req);
 assert.equal(r.status,200);assert.equal(r.data.mortas,1);assert.equal(f.raw.push_subscriptions.length,0);
 const deletion=f.events.find(e=>e[0]==='push_subscriptions'&&e[1]==='delete');
 assert.equal(JSON.stringify(deletion[2]),JSON.stringify([['id','dono'],['user_id','owner'],['endpoint',EP+'dono'],['p256dh',p256dh],['auth',auth]]));
 f=mock({fail:503,onlyOwner:true});r=await send(app(source,f),f.req);
 assert.equal(r.status,503);assert.equal(f.reservas.length,0);
});
test('assinatura do aparelho exige opt-in e sessão, e não é reatribuída a outra conta',async()=>{
 const f=mock(),h=app(pushSource,{...f,authUser:'membro'});
 const sub={endpoint:EP+'novo',keys:{p256dh,auth}}, headers={authorization:'Bearer sintetico'};
 const result=await send(h,{method:'POST',headers,body:{action:'salvar',subscription:sub,clinicaId:'b'}});
 assert.equal(result.status,200);assert.equal(result.data.clinicaId,'a');assert.equal(result.headers['Cache-Control'],'no-store');
 assert.ok(f.raw.push_subscriptions.some(s=>s.endpoint===EP+'novo'&&s.user_id==='membro'&&s.clinica_id==='a'));
 assert.equal((await send(h,{method:'POST',headers:{},body:{action:'salvar',subscription:sub}})).status,401);
 assert.equal((await send(h,{method:'POST',headers,body:{action:'salvar',subscription:{...sub,endpoint:EP+'dono'}}})).status,409);
 assert.equal((await send(h,{method:'POST',headers,body:{action:'remover',endpoint:EP+'dono'}})).status,200);
 assert.ok(f.raw.push_subscriptions.some(s=>s.endpoint===EP+'dono'&&s.user_id==='owner'));
 await send(h,{method:'POST',headers,body:{action:'remover',endpoint:EP+'novo'}});
 assert.ok(!f.raw.push_subscriptions.some(s=>s.endpoint===EP+'novo'));
 assert.equal((await send(app(pushSource,{...f,authUser:'ambiguo'}),{method:'POST',headers,body:{action:'salvar',subscription:sub}})).status,409);
});
test('service worker ignora texto remoto e não divulga dado clínico na tela bloqueada',async()=>{
 const e={},out=[],sw={addEventListener(n,cb){e[n]=cb;},registration:{async showNotification(title,options){out.push({title,options});}}};
 vm.runInNewContext(swSource,{self:sw});
 let done;e.push({data:{json:()=>({title:'Dado clínico fictício',body:'Não exibir'})},waitUntil(p){done=p;}});
 await done;assert.equal(out[0].title,'RWDent');
 assert.equal(out[0].options.body,'Você tem um lembrete na agenda.');
});
