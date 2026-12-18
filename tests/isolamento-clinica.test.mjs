import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db=new PGlite();
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
const owner='00000000-0000-4000-8000-000000000011', other='00000000-0000-4000-8000-000000000022';
const member='00000000-0000-4000-8000-000000000033', ambiguous='00000000-0000-4000-8000-000000000044';
const fixture=`
create role anon;
create role authenticated;
create schema auth;
grant usage on schema auth to anon,authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create schema storage;
grant usage on schema storage to anon,authenticated;
create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
create table storage.objects(id bigint primary key,bucket_id text, name text);
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to anon,authenticated;
create policy legacy on storage.objects for all to anon,authenticated using(true) with check(true);
create table storage.buckets(id text primary key,public bool);
insert into storage.buckets values ('galeria',true),('branding',true);
create table public.clinicas(id uuid primary key, user_id uuid, status text, expira_em timestamptz);
grant select on public.clinicas to authenticated,anon;
insert into public.clinicas values ('${a}','${owner}','aprovado',null), ('${b}','${other}','aprovado',null);
create table public.clinica_membros(clinica_id uuid,user_id uuid);
grant select,insert,update,delete on public.clinica_membros to anon,authenticated;
insert into public.clinica_membros values ('${a}','${member}'),('${a}','${ambiguous}'),('${b}','${ambiguous}');
create table public.pacientes(id bigint primary key,clinica_id uuid);
insert into public.pacientes values (1,'${a}'),(2,'${b}');
create table public.profissionais(id bigint primary key,clinica_id uuid, principal bool, nome text);
insert into public.profissionais values (1,'${a}',true,'Responsável'),(2,'${a}',false,'Profissional A'),(3,'${b}',false,'Profissional B');
create table public.procedimentos_dentes(id bigint primary key,clinica_id uuid,paciente_id bigint);
create table public.plano_tratamento(id bigint primary key,clinica_id uuid,paciente_id bigint);
create table public.agendamentos(id bigint primary key,clinica_id uuid,paciente_id bigint);
insert into public.agendamentos values(1,'${a}',1),(2,'${b}',2);
create table public.financeiro_config(id bigint primary key,clinica_id uuid,preco int);
insert into public.financeiro_config values(1,'${a}',735),(2,'${b}',997);
create table public.prontuarios(id bigint primary key,paciente_id bigint);
insert into public.prontuarios values(1,1),(2,2);
insert into storage.objects values
  (1,'galeria','${a}/1/a.png'),(2,'galeria','${b}/2/b.png'),
  (3,'branding','${a}/a.png'),(4,'branding','${b}/b.png');
do $$ declare t text; begin
  foreach t in array array['pacientes','agendamentos','profissionais','procedimentos_dentes','plano_tratamento','financeiro_config','prontuarios'] loop
    execute format('grant select,insert,update,delete on public.%I to anon,authenticated',t);
    execute format('create policy legacy on public.%I for all to anon,authenticated using (true) with check (true)',t);
  end loop;
end $$;
`;
try{
  await db.exec(fixture);
  const migration=readFileSync(new URL('../supabase/isolamento-clinica-candidato.sql',import.meta.url),'utf8');
  await db.exec(migration);
  await db.exec(migration); // idempotência
  const rows=async(q)=>(await db.query(q)).rows;
  const ids=async(q)=>(await rows(q)).map(x=>Number(x.id));
  async function role(user){ await db.exec('reset role; set role '+(user?'authenticated':'anon')); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']); }
  await role(owner);
  assert.deepEqual(await ids('select id from pacientes'),[1]);
  assert.deepEqual(await ids('select id from prontuarios'),[1]);
  assert.deepEqual(await ids('select id from storage.objects order by id'),[1,3]);
  assert.deepEqual(await ids("update profissionais set nome='Nome fictício' where id=1 returning id"),[1]);
  assert.deepEqual(await ids('delete from profissionais where id=1 returning id'),[]);
  assert.deepEqual(await ids('update agendamentos set paciente_id=1 where id=2 returning id'),[]);
  await assert.rejects(db.query('insert into agendamentos values(3,$1,2)',[a]), /row-level security/);
  await role(other);
  assert.deepEqual(await ids('select id from pacientes'),[2]);
  assert.deepEqual(await ids('select id from storage.objects order by id'),[2,4]);
  await role(member);
  assert.deepEqual(await ids('select id from pacientes'),[1]);
  assert.deepEqual(await ids('select id from storage.objects order by id'),[1]);
  assert.deepEqual(await ids("update profissionais set nome='Não autorizado' where id=1 returning id"),[]);
  assert.deepEqual(await ids("update profissionais set nome='Equipada' where id=2 returning id"),[2]);
  await assert.rejects(db.query('update clinica_membros set restringe_edicao_profissionais=false'), /permission denied/);
  await db.exec('reset role');
  await db.query('update clinica_membros set restringe_edicao_profissionais=true where user_id=$1',[member]);
  await role(member);
  assert.deepEqual(await ids("update profissionais set nome='Não autorizado' where id=2 returning id"),[]);
  assert.deepEqual(await ids('select id from profissionais order by id'),[1,2]);
  await role(ambiguous);
  assert.deepEqual(await ids('select id from pacientes'),[]);
  await role(null);
  assert.deepEqual(await ids('select id from pacientes'),[]);
  assert.deepEqual(await ids('select id from storage.objects'),[]);
  await db.exec('reset role');
  await db.query("update clinicas set expira_em = now()-interval '1 day' where id=$1",[a]);
  await role(member);
  assert.deepEqual(await ids('select id from pacientes'),[]);
  await role(owner);
  assert.deepEqual(await rows('select preco from financeiro_config'),[]);
  assert.deepEqual(await ids('select id from pacientes'),[]);
  await db.exec('reset role');
  assert.deepEqual(await rows('select preco from financeiro_config order by id'),[{preco:735},{preco:997}]);
  assert.deepEqual(await rows("select public from storage.buckets where id='galeria'"),[{public:false}]);
  console.log('OK: duas clínicas, titular/equipe, perfis ambíguos e inativos, galeria privada, restrição individual, lógica idempotente e valores intocados.');
}finally{await db.close();}
