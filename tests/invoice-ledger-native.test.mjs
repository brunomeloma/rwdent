import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const root=process.env.RW_NATIVE_PG_FIXTURE_ROOT;
const port=Number(process.env.RW_NATIVE_PG_FIXTURE_PORT);
if(!root||!Number.isInteger(port)||port<1024||port>65535)throw Error('Configure dependência e porta do PostgreSQL local descartável para o teste.');
const {Client,types}=require(require.resolve('pg',{paths:[root]}));
// Same string values as PostgREST; otherwise the driver discards microseconds.
types.setTypeParser(1184,x=>x);
const named='nf_concurrency_test_'+process.pid;
const opts={host:'127.0.0.1',port,user:'postgres',connectionTimeoutMillis:2500};
const admin=new Client({...opts,database:'postgres'});
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
const owner='00000000-0000-4000-8000-000000000011', other='00000000-0000-4000-8000-000000000022', member='00000000-0000-4000-8000-000000000033', ambiguous='00000000-0000-4000-8000-000000000044';
const rev='2026-12-18T00:00:00.000Z';
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const doc=read('./isolamento-clinica.test.mjs');
const layout=doc.slice(doc.indexOf('const fixture=`')+15,doc.indexOf('`;',doc.indexOf('const fixture=`')))
  .replace(/\$\{(\w+)\}/g,(_,n)=>({a,b,owner,other,member,ambiguous})[n])
  // Roles are cluster-wide, not DB-local. Reuse only in this synthetic cluster.
  .replace(/^create role (?:anon|authenticated);\n/gm,'');
const sig=x=>['f:'+x.repeat(64)];
async function signed(client,id){
  await client.query("set role authenticated");await client.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
}
async function receipt(client,hash,revision,qtd,final){
 return (await client.query('select * from public.rwdent_receber_nota($1,1,$2,$3,$4)',[a,revision,sig(hash),JSON.stringify({'1':{qtd,final}})])).rows[0];
}
test('PostgreSQL nativo: mesma nota em paralelo aplica uma vez e nota distinta antiga não sobrescreve',async()=>{
 let created=false;const clients=[];
 const make=async()=>{const c=new Client({...opts,database:named});clients.push(c);await c.connect();return c;};
 await admin.connect();
 try{
  await admin.query(`create database ${named}`);created=true;
  const db=await make(),first=await make(),second=await make();
  await db.query(`do $$ begin
      if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
      if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    end $$`);
  await db.query(layout);
  await db.query('alter table public.financeiro_config add column mats text,add column estoque text,add column updated_at timestamptz,add column procs text default \'fixture-original\'');
  await db.query('update public.financeiro_config set mats=$1,estoque=$2,updated_at=$3',[JSON.stringify([{id:1,nome:'Fixture',unid:'unid',preco:44}]),'{"1":{"atual":7,"min":2,"compra":10}}',rev]);
  await db.query(read('../supabase/isolamento-clinica-candidato.sql'));
  await db.query(read('../supabase/nota-fiscal-atomica-candidato.sql'));
  await signed(first,owner);await signed(second,member);
  async function blockedByRowLock(){
    let lock=false;
    for(let i=0;i<25&&!lock;i++){
      const r=await db.query('select wait_event_type from pg_stat_activity where pid=$1',[second.processID]);
      lock=r.rows[0]?.wait_event_type==='Lock';
      if(!lock)await new Promise(r=>setTimeout(r,12));
    }
    assert.ok(lock,'segunda sessão deve esperar a trava da configuração');
  }
  await first.query('begin');
  const s=await receipt(first,'a',rev,6,13);
  const duplicate=receipt(second,'a',rev,6,13).then(value=>({value}),error=>({error}));
  await blockedByRowLock();
  await first.query('commit');
  assert.match((await duplicate).error.message,/NF_JA_RECEBIDA/);
  await first.query('begin');
  const s2=await receipt(first,'b',s.updated_at,2,15);
  const stale=receipt(second,'c',s.updated_at,3,16).then(value=>({value}),error=>({error}));
  await blockedByRowLock();
  await first.query('commit');
  assert.match((await stale).error.message,/NF_REVISAO_MUDOU/);
  assert.equal((await db.query('select count(*)::int n from rwdent_guard.nf_recebida')).rows[0].n,2);
  const s3=await receipt(second,'c',s2.updated_at,3,18);
  assert.equal(JSON.parse(s3.estoque)['1'].atual,18);
  assert.deepEqual((await db.query('select preco,procs,estoque from public.financeiro_config order by id')).rows.map(x=>[x.preco,x.procs,JSON.parse(x.estoque)['1'].atual]),[[735,'fixture-original',18],[997,'fixture-original',7]]);
 }finally{
  for(const c of clients)await c.end();
  if(created)await admin.query(`drop database ${named}`);
  await admin.end();
 }
});
