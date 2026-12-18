import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const sql=await readFile(new URL('../supabase/estoque-lotes-candidato.sql',import.meta.url),'utf8');
const isolation=await readFile(new URL('../supabase/isolamento-clinica-candidato.sql',import.meta.url),'utf8');
const helper=isolation.match(/create or replace function rwdent_guard\.clinicas_ativas\(\)[\s\S]+?grant execute on function rwdent_guard\.clinicas_ativas\(\) to anon, authenticated;/)?.[0];
assert.ok(helper);
const db=new PGlite();
const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002';
const u='20000000-0000-0000-0000-000000000001',v='20000000-0000-0000-0000-000000000002';
await db.exec([
  'create role anon; create role authenticated; create schema auth; grant usage on schema auth to authenticated,anon;',
  "create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true),'''')::uuid';",
  'create schema rwdent_guard; grant usage on schema rwdent_guard to authenticated,anon;',
  'create table public.clinicas(id uuid primary key,user_id uuid,status text,expira_em timestamptz);',
  'create table public.clinica_membros(clinica_id uuid,user_id uuid);',
  'create table public.financeiro_config(clinica_id uuid,mats text,estoque text);',
  "insert into public.clinicas values ('"+a+"','"+u+"','aprovado',null),('"+b+"','"+v+"','aprovado',null);",
  "insert into public.financeiro_config values ('"+a+"','[{\"id\":5,\"preco\":749.18},{\"id\":9,\"arquivado\":true}]','{\"5\":{\"atual\":11}}'),('"+b+"','[{\"id\":6,\"preco\":888.88}]','{\"6\":{\"atual\":12}}');"
].join('\n'));
await db.exec(helper);
await db.exec('alter table public.financeiro_config enable row level security;grant select on public.financeiro_config to authenticated;create policy fixture_clinica on public.financeiro_config for select to authenticated using (clinica_id in(select rwdent_guard.clinicas_ativas()));');
const old=(await db.query('select * from public.financeiro_config order by clinica_id')).rows;
await db.exec(sql);
async function auth(role,uid=''){
  await db.exec('reset role; set role '+role);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
}
const insert=(clinic,material,code)=>db.query("insert into public.estoque_lotes(clinica_id,material_id,codigo,validade) values($1,$2,$3,'2030-01-02') returning id,revisao",[clinic,material,code]);
await auth('anon');
await assert.rejects(db.query('select id from public.estoque_lotes'),{code:'42501'});
await auth('authenticated',u);
const key=(await insert(a,5,'ABC')).rows[0].id;
await assert.rejects(insert(a,5,'abc'),{code:'23505'});
await assert.rejects(insert(a,9,'ARQUIVADO'),{code:'23514'});
await assert.rejects(insert(a,6,'NAO EXISTE'),{code:'23514'});
await assert.rejects(insert(b,6,'OUTRA CLINICA'),{code:'42501'});
await auth('authenticated',v);
assert.equal((await db.query('select id from public.estoque_lotes')).rows.length,0);
assert.equal((await db.query("update public.estoque_lotes set codigo='OUTRO' where id=$1 returning id",[key])).rows.length,0);
await auth('authenticated',u);
await assert.rejects(db.query('update public.estoque_lotes set clinica_id=$1 where id=$2',[b,key]),{code:'42501'});
await assert.rejects(db.query('delete from public.estoque_lotes where id=$1',[key]),{code:'42501'});
assert.deepEqual((await db.query("update public.estoque_lotes set codigo='ABC2' where id=$1 and revisao=1 returning revisao",[key])).rows,[{revisao:2}]);
assert.equal((await db.query("update public.estoque_lotes set codigo='ANTIGO' where id=$1 and revisao=1 returning id",[key])).rows.length,0);
assert.deepEqual((await db.query("update public.estoque_lotes set arquivado=true where id=$1 and revisao=2 returning revisao,arquivado",[key])).rows,[{revisao:3,arquivado:true}]);
assert.equal((await db.query("update public.estoque_lotes set arquivado=false where id=$1 returning id",[key])).rows.length,0);
await insert(a,5,'ABC2');
await db.exec('reset role');
await db.query("update public.clinicas set expira_em=now()-interval '1 day' where id=$1",[a]);
await auth('authenticated',u);
assert.equal((await db.query('select id from public.estoque_lotes')).rows.length,0);
await assert.rejects(insert(a,5,'VENCIDA'),{code:'42501'});
await db.exec('reset role');
assert.deepEqual((await db.query('select * from public.financeiro_config order by clinica_id')).rows,old);
await db.close();
console.log('PASS lote: escopo, sem exclusão, duplicidade, revisão, arquivamento e financeiro intacto');
