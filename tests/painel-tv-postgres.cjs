'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const database = process.env.PGDATABASE || '';
const port = Number(process.env.PGPORT || '5432');
assert.match(database, /^rwdent_tv_test_[a-zA-Z0-9_]+$/, 'Use a fresh disposable rwdent_tv_test_* local database.');
assert.ok(Number.isInteger(port) && port>0 && port<=65535, 'Invalid PostgreSQL port.');
const connect = () => new Client({host:'127.0.0.1',port,database,user:process.env.PGUSER,password:process.env.PGPASSWORD,ssl:false,connectionTimeoutMillis:2500});
const bootstrap = "do $$ begin\n if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;\n if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;\nend $$;\ncreate schema auth;\ncreate function auth.uid() returns uuid language sql stable as $$\n  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid\n$$;\ncreate table public.clinicas(id integer primary key, user_id uuid not null, status text, expira_em timestamptz);\ncreate table public.clinica_membros(clinica_id integer, user_id uuid);\ninsert into public.clinicas values\n (1,'00000000-0000-0000-0000-000000000001','aprovado',now()+interval '1 day'),\n (2,'00000000-0000-0000-0000-000000000002','aprovado',now()+interval '1 day');\ninsert into public.clinica_membros values (1,'00000000-0000-0000-0000-000000000003');";
const assertions = "set role anon;\ndo $$ begin\n if public.rw_painel_tv_exibir(repeat('x',64)) is not null then raise exception 'unknown token accepted'; end if;\n begin\n   perform public.rw_painel_tv_operar('1','adicionar');\n   raise exception 'anon operated panel';\n exception when insufficient_privilege then null; end;\n begin\n   perform * from public.rw_painel_tv_state;\n   raise exception 'anon read raw state';\n exception when insufficient_privilege then null; end;\nend $$;\nreset role;\n\nset role authenticated;\nset request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';\ndo $$ declare o jsonb; begin\n o:=public.rw_painel_tv_operar('1','parear',null,repeat('a',64));\n if o->>'pareada' is distinct from 'true' then raise exception 'pair failed'; end if;\n if (public.rw_painel_tv_operar('1','adicionar')->'fila'->0->>'primeiro_nome') is not null then raise exception 'default not anonymous'; end if;\n perform public.rw_painel_tv_operar('1','adicionar','Bia');\n begin\n  perform public.rw_painel_tv_operar('1','adicionar','Paciente001');\n  raise exception 'unsafe name accepted';\n exception when invalid_parameter_value then null; end;\n if public.rw_painel_tv_operar('1','chamar')->'atual'->>'numero' is distinct from '1' then raise exception 'FIFO 1'; end if;\n if public.rw_painel_tv_operar('1','chamar')->'atual'->>'numero' is distinct from '2' then raise exception 'FIFO 2'; end if;\nend $$;\nreset role;\n\nset role authenticated;\nset request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';\ndo $$ begin\n begin\n   perform public.rw_painel_tv_operar('1','listar');\n   raise exception 'cross-clinic read succeeded';\n exception when insufficient_privilege then null; end;\n begin\n   perform public.rw_painel_tv_operar('1','chamar');\n   raise exception 'cross-clinic operation succeeded';\n exception when insufficient_privilege then null; end;\n perform public.rw_painel_tv_operar('2','parear',null,repeat('b',64));\n perform public.rw_painel_tv_operar('2','adicionar','Lia');\n perform public.rw_painel_tv_operar('2','chamar');\nend $$;\nreset role;\n\nset role anon;\ndo $$ declare x jsonb; begin\n x:=public.rw_painel_tv_exibir(repeat('a',64));\n if x->>'numero' is distinct from '2' or x->>'primeiro_nome' is distinct from 'Bia'\n    or (select array_agg(k order by k) from jsonb_object_keys(x) k) is distinct from array['chamado_em','numero','primeiro_nome']::text[]\n then raise exception 'missing display data or extra patient fields: %',x; end if;\n if public.rw_painel_tv_exibir(repeat('b',64))->>'primeiro_nome' is distinct from 'Lia' then raise exception 'credential scopes wrong clinic'; end if;\nend $$;\nreset role;\n\nset role authenticated;\nset request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';\ndo $$ begin\n perform public.rw_painel_tv_operar('1','repetir');\n begin\n   perform public.rw_painel_tv_operar('1','parear',null,repeat('c',64));\n   raise exception 'member paired TV';\n exception when insufficient_privilege then null; end;\nend $$;\nreset role;\n\n-- Force time states locally; no waiting and no production rows.\nupdate public.rw_painel_tv_state set atual=jsonb_set(atual,'{chamado_em}',to_jsonb(clock_timestamp()-interval '3 minutes')) where clinic_key='1';\ndo $$ begin\n if public.rw_painel_tv_exibir(repeat('a',64))->>'numero' is not null then raise exception 'old call still visible'; end if;\nend $$;\nupdate public.rw_painel_tv_state set token_vence=now()-interval '1 second' where clinic_key='2';\ndo $$ begin if public.rw_painel_tv_exibir(repeat('b',64)) is not null then raise exception 'expired key accepted'; end if; end $$;\n\nset role authenticated;\nset request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';\ndo $$ begin\n perform public.rw_painel_tv_operar('1','parear',null,repeat('d',64));\n if public.rw_painel_tv_exibir(repeat('a',64)) is not null then raise exception 'rotation did not invalidate old key'; end if;\n perform public.rw_painel_tv_operar('1','repetir');\n if public.rw_painel_tv_exibir(repeat('d',64))->>'numero' is distinct from '2' then raise exception 'repeat did not refresh call'; end if;\n perform public.rw_painel_tv_operar('1','limpar');\n if public.rw_painel_tv_exibir(repeat('d',64))->>'numero' is not null then raise exception 'clear did not remove call'; end if;\n perform public.rw_painel_tv_operar('1','revogar');\n if public.rw_painel_tv_exibir(repeat('d',64)) is not null then raise exception 'revoked key accepted'; end if;\nend $$;\n\n-- Preload FIFO order, then test concurrent operators in separate connections.\ndo $$ begin\n for k in 1..12 loop perform public.rw_painel_tv_operar('1','adicionar'); end loop;\nend $$;\nreset role;";
const operator = '00000000-0000-0000-0000-000000000003';
async function callNext(){
  const client=connect();
  await client.connect();
  try {
    await client.query("set role authenticated");
    await client.query("select set_config('request.jwt.claim.sub',$1,false)",[operator]);
    const {rows}=await client.query("select public.rw_painel_tv_operar('1','chamar')->'atual'->>'numero' as numero");
    return Number(rows[0].numero);
  }finally{await client.end();}
}
async function main(){
  const root=connect();
  await root.connect();
  try{
    const {rows}=await root.query("select inet_server_addr()='127.0.0.1'::inet and current_database()=$1 and not exists(select 1 from pg_tables where schemaname in ('public','auth')) and not exists(select 1 from pg_namespace where nspname='auth') as fresh",[database]);
    assert.ok(rows[0].fresh,'Refusing to write to a database that is not fresh, disposable, and local.');
    await root.query(bootstrap);
    await root.query(fs.readFileSync(path.resolve(__dirname,'../docs/painel-tv-staging.sql'),'utf8'));
    await root.query(assertions);
    const all=await Promise.allSettled(Array.from({length:12},callNext));
    const failure=all.find(x=>x.status==='rejected');
    if(failure)throw failure.reason;
    assert.deepEqual(all.map(x=>x.value).sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+3));
    const snapshot=await root.query("select jsonb_array_length(fila) as queued from public.rw_painel_tv_state where clinic_key='1'");
    assert.equal(snapshot.rows[0].queued,0,'Queue was not drained');
    console.log('PASS: pairing, authorization, strict display shape, FIFO, 12 parallel calls, clear, expiry, and revocation.');
  }finally{await root.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});