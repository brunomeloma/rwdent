'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {makeHandler,adapter}=require('../api/portal-paciente.js');
const {buildHandler}=require('../api/agendamento-online.js');
const ORIGIN='https://fixture.test',cid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',uid='00000000-0000-4000-8000-000000000003';
const clock=()=>Date.parse('2026-12-18T12:00:00Z');
function call(handler,body,headers={},method='POST'){
 const res={headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.code=code;return this},json(data){this.data=data;return this}};
 return handler({method,body,headers:{origin:ORIGIN,'content-type':'application/json','x-rwdent-portal':'1','sec-fetch-site':'same-origin','x-vercel-forwarded-for':'192.0.2.5',...headers}},res).then(()=>res);
}
test('Portal rejects parsed oversized body, cross-origin and bad proxy input before DB, blocks over-limit attempts',async()=>{
 let checks=0,reads=0,allow=true,keys=[];
 const h=makeHandler({rate:async(...args)=>{checks++;keys=args;return allow},read:async()=>{reads++;return null}},clock,{origin:ORIGIN,secret:'synthetic-key-never-used-for-production',vercel:true});
 a.equal((await call(h,{action:'read',padding:'a'.repeat(5000)})).code,400);
 a.equal((await call(h,{action:'read'},{origin:'https://different.test'})).code,403);
 a.equal((await call(h,{action:'read'},{origin:undefined})).code,403);
 a.equal((await call(h,{action:'read'},{'x-vercel-forwarded-for':'192.0.2.5, 192.0.2.8'})).code,503);
 a.equal((await call(h,{action:'read'},{'sec-fetch-site':'cross-site'})).code,403);
 a.equal((await call(h,{action:'read'},{'content-type':'text/plain'})).code,403);
 a.equal(checks,0);
 const token='A'.repeat(43);
 a.equal((await call(h,{action:'read'},{cookie:'__Host-rwdent-portal='+token+'; __Host-rwdent-portal='+token})).code,401);a.equal(reads,0);
 allow=false;const blocked=await call(h,{action:'read'},{cookie:'__Host-rwdent-portal='+token});a.equal(blocked.code,429);a.equal(blocked.headers['Retry-After'],'60');a.equal(reads,0);
 a.equal(keys.length,2);a.ok(keys.every(k=>/^[a-f0-9]{64}$/.test(k)));a.notEqual(keys[0],keys[1]);a.doesNotMatch(JSON.stringify(keys),/192\.0\.2\.5/);
 allow=null;a.equal((await call(h,{action:'read'})).code,503);
});
test('Portal server refuses ambiguous owners and membership even with a requested clinic ID',async()=>{
 const records={clinicas:[{id:cid,user_id:uid,status:'aprovado',expira_em:null,nome_cli:'Fixture'}],clinica_membros:[],pacientes:[{id:'1',clinica_id:cid,arquivado:false}]};
 const admin={from(name){let data=records[name].slice();return {select(){return this},eq(k,v){data=data.filter(r=>String(r[k])===String(v));return this},limit(n){return Promise.resolve({data:data.slice(0,n)})},maybeSingle(){return Promise.resolve({data:data.length===1?data[0]:null})}}}};
 const auth={auth:{getUser:async()=>({data:{user:{id:uid}}})}};
 const db=adapter((u,key)=>key==='svc'?admin:auth,{SUPABASE_URL:'https://fixture.test',SUPABASE_SERVICE_ROLE_KEY:'svc',SUPABASE_ANON_KEY:'anon'});
 a.equal((await db.owner('Bearer fixture',cid,clock())).id,cid);
 a.equal(await db.owner('Bearer fixture',other,clock()),null);
 records.clinicas.push({id:other,user_id:uid,status:'aprovado',expira_em:null});
 a.equal(await db.owner('Bearer fixture',cid,clock()),null);
 a.equal(await db.allowed({clinic_id:cid,patient_id:'1',created_by:uid},clock()),false);
 records.clinicas.pop();records.clinica_membros.push({clinica_id:other,user_id:uid});
 a.equal(await db.owner('Bearer fixture',cid,clock()),null);
 a.equal(await db.allowed({clinic_id:cid,patient_id:'1',created_by:uid},clock()),false);
});
test('Booking rejects large actual body and bogus origin or missing trusted IP before network',async()=>{
 let calls=0;const handler=buildHandler({env:{RWDENT_BOOKING_ENABLED:'true',RWDENT_BOOKING_RATE_SECRET:'only-synthetic-fixture-value-more-than-32-characters',RWDENT_BOOKING_ORIGIN:ORIGIN,SUPABASE_URL:'https://db.fixture.test',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture',VERCEL:'1'},request:async()=>{calls++;throw Error('No network')}});
 a.equal((await call(handler,{mode:'public',action:'listar',code:cid,padding:'a'.repeat(3000)})).code,400);
 a.equal((await call(handler,{mode:'public',action:'listar',code:cid},{origin:'https://different.test'})).code,403);
 a.equal((await call(handler,{mode:'public',action:'listar',code:cid},{'x-vercel-forwarded-for':undefined})).code,503);
 a.equal((await call(handler,{mode:'staff',action:'listar',clinic:cid})).code,401);
 a.equal(calls,0);
});
let PGlite;try{({PGlite}=require('@electric-sql/pglite'))}catch{}
test('Portal rate SQL has service-only execution, limits, cleanup, and no direct client access',{skip:!PGlite},async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create table public.clinicas(id uuid primary key);insert into public.clinicas values ('"+cid+"')");
 await db.exec(fs.readFileSync(__dirname+'/../supabase/portal-paciente-candidato.sql','utf8'));
 const sql=fs.readFileSync(__dirname+'/../supabase/portal-limites-candidato.sql','utf8');await db.exec(sql);await db.exec(sql);
 await db.query("insert into public.rw_patient_portal_shares(clinic_id,patient_id,created_by,code_hash,snapshot,created_at,expires_at) values($1,1,$2,repeat('d',64),'{}',now()-interval '3 hours',now()-interval '2 hours')",[cid,uid]);
 const req=()=>db.query("select public.rwdent_portal_rate_v1(repeat('a',64),repeat('b',64)) ok");
 await db.exec('set role anon');await a.rejects(req(),e=>e.code==='42501');
 await db.exec('reset role;set role authenticated');await a.rejects(req(),e=>e.code==='42501');
 await db.exec('reset role;set role service_role');
 for(let i=0;i<30;i++)a.equal((await req()).rows[0].ok,true);
 a.equal((await req()).rows[0].ok,false);
 await a.rejects(db.query('select * from rwdent_portal_guard.rate'),e=>e.code==='42501');
 a.equal(Number((await db.query('select count(*) n from public.rw_patient_portal_shares')).rows[0].n),0);
 }finally{await db.close()}
});
