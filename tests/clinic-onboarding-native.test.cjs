'use strict';
// Run only on an isolated disposable PostgreSQL bound to loopback.
const fs=require('node:fs'),assert=require('node:assert/strict');
if(!process.env.RWDENT_PG_PORT){console.log('SKIP: PostgreSQL descartável local não configurado.');process.exit(0)}
const {Client}=require('pg');
const port=Number(process.env.RWDENT_PG_PORT);assert(port>1024&&port<=65535);
const dbName='rw_csv_test_'+process.pid;
const connect=async database=>{const c=new Client({host:'127.0.0.1',port,database,user:'postgres',connectionTimeoutMillis:3000,statement_timeout:5000});await c.connect();return c};
const ids={one:'10000000-0000-4000-8000-000000000001',two:'20000000-0000-4000-8000-000000000002',owner:'11000000-0000-4000-8000-000000000011',foreign:'22000000-0000-4000-8000-000000000022'};
(async()=>{
 const m=await connect('postgres');let a,b,c,created=false;
 try{
  await m.query('create database '+dbName);created=true;
  [a,b,c]=await Promise.all([connect(dbName),connect(dbName),connect(dbName)]);
  const fixture=fs.readFileSync(__dirname+'/clinic-onboarding.test.cjs','utf8').split('await db.exec(`')[1].split('`);')[0]
   .replace('create role anon; create role authenticated;', ()=>"do $$ begin if not exists(select from pg_roles where rolname='anon') then create role anon;end if; if not exists(select from pg_roles where rolname='authenticated') then create role authenticated;end if;end $$;")
   .replace(/\$\{(\w+)\}/g,(_,k)=>ids[k]);
  await c.query(fixture);
  await c.query(fs.readFileSync(__dirname+'/../supabase/importacao-pacientes-csv-candidato.sql','utf8'));
  const as=async(c,who)=>{await c.query('set role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,false)",[who]);};
  const row={nome:'Paciente fictício',telefone:'99988887777',nascimento:'1989-01-01'};
  const run=async(c,id)=>(await c.query('select public.rwdent_importar_pacientes_csv($1,$2)::jsonb as r',[id,JSON.stringify([row])])).rows[0].r;
  await as(a,ids.owner);await as(b,ids.owner);await as(c,ids.foreign);
  await a.query('begin');assert.deepEqual(await run(a,ids.one),{inseridos:1,duplicados:0});
  await assert.rejects(run(b,ids.one),e=>e.code==='55P03');
  assert.deepEqual(await run(c,ids.two),{inseridos:1,duplicados:0});
  await a.query('commit');assert.deepEqual(await run(b,ids.one),{inseridos:0,duplicados:1});
  console.log('PASS concorrência de importação em PostgreSQL nativo, clínica independente e reenvio sem duplicar.');
 }finally{await Promise.allSettled([a?.end(),b?.end(),c?.end()]);if(created)await m.query('drop database '+dbName+' with (force)');await m.end()}
})().catch(e=>{console.error(e);process.exitCode=1});
