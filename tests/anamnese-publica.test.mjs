import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const migration=readFileSync(new URL('../supabase/anamnese-publica-candidato.sql',import.meta.url),'utf8');
const guard=readFileSync(new URL('../supabase/assinaturas-revisao-candidato.sql',import.meta.url),'utf8');
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
const old='00000000-0000-4000-8000-000000000011',expired='00000000-0000-4000-8000-000000000012',cross='00000000-0000-4000-8000-000000000013';
const fetchRows=async (sql,args=[]) => (await db.query(sql,args)).rows;
const context=async token=>fetchRows('select * from public.rwdent_get_anamnese_context_v2($1)',[token]);
const write=async(token,data)=>db.query('select public.rwdent_submit_anamnese_v2($1,$2)',[token,JSON.stringify(data)]);
const fresh=async(pac=1,cli=a)=>(await fetchRows('insert into public.anamnese_links(paciente_id,clinica_id) values($1,$2) returning token',[pac,cli]))[0].token;
try{
 await db.exec(`
 create role anon;
 create role authenticated;
 create table public.clinicas(id uuid primary key,nome_cli text,status text,expira_em timestamptz);
 create table public.pacientes(id bigint primary key,clinica_id uuid,nome text,anamnese jsonb,termo_consentimento jsonb);
 create table public.anamneses(id bigint generated always as identity primary key,paciente_id bigint unique,clinica_id uuid,dados jsonb);
 create table public.atendimentos_odonto(id bigint primary key,paciente_id bigint,clinica_id uuid,assinaturas jsonb);
 create table public.anamnese_links(token uuid primary key default gen_random_uuid(),paciente_id bigint,clinica_id uuid,expires_at timestamptz not null default now()+interval '7 days',used_at timestamptz,created_at timestamptz not null default now());
 grant select,insert,update on public.anamnese_links to anon,authenticated;
 create function public.rwdent_get_anamnese_context(p_token text) returns text language sql as $$ select 'legado'::text $$;
 create function public.rwdent_submit_anamnese(p_token text,p_dados jsonb) returns void language sql as $$ select null::void $$;
 insert into public.clinicas values ('${a}','Clínica A','aprovado',null),('${b}','Clínica B','aprovado',null);
 insert into public.pacientes values (1,'${a}','Pessoa fictícia',null,null),(2,'${a}','Pessoa assinada',null,null),(3,'${b}','Pessoa outra clínica',null,null),(4,'${a}','Pessoa revisão',null,null);
 insert into public.anamneses(paciente_id,clinica_id,dados) values (2,'${a}','{"queixa":"original","assinaturas":{"paciente":"sintetica"}}'::jsonb),(4,'${a}','{"marcador":"preservado"}'::jsonb);
 insert into public.anamnese_links(token,paciente_id,clinica_id,expires_at) values
 ('${old}',1,'${a}',now()+interval '1 day'),('${expired}',1,'${a}',now()-interval '1 second'),('${cross}',3,'${a}',now()+interval '1 day');
 `);
 await db.exec(guard);await db.exec(migration);await db.exec(migration);
 const signed=await fresh(2),first=await fresh(4),second=await fresh(4);
 await db.exec('set role anon');
 assert.deepEqual(await context(old),[{clinica_nome:'Clínica A'}]);
 for(const bad of [expired,cross,signed]){assert.deepEqual(await context(bad),[]);await assert.rejects(write(bad,{queixa:'inválida'}),/Link indisponível/);}
 await assert.rejects(write(old,{queixa:'sintética',assinaturas:{paciente:'não autorizado'}}),/Ficha inválida/);
 await assert.rejects(write(old,{doencas:{hiv:'string'}}),/Ficha inválida/);
 await assert.rejects(db.query('select public.rwdent_get_anamnese_context($1::text)',[old]),/permission denied/);
 await assert.rejects(db.query('select public.rwdent_submit_anamnese($1::text,$2)',[old,{}]),/permission denied/);
 await assert.rejects(db.query('select token from public.anamnese_links'),/permission denied/);
 await write(old,{queixa:'primeira ficha',doencas:{anemia:false}});
 assert.deepEqual(await context(old),[]);
 await assert.rejects(write(old,{queixa:'repetição'}),/Link indisponível/);
 await write(first,{queixa:'edição vinculada'});
 assert.deepEqual(await context(second),[]);
 await assert.rejects(write(second,{queixa:'edição concorrente não aplicada'}),/Link indisponível/);
 await db.exec('reset role; set role authenticated');
 await assert.rejects(db.query('update public.anamnese_links set used_at=null'),/permission denied/);
 await db.exec('reset role');
 const result=await fetchRows('select paciente_id,dados from public.anamneses order by paciente_id');
 assert.equal(result[0].dados.queixa,'primeira ficha');
 assert.equal(result[1].dados.assinaturas.paciente,'sintetica');
 assert.deepEqual(result[2].dados,{marcador:'preservado',queixa:'edição vinculada'});
 console.log('OK: token sem dados clínicos, uso único, vencido, cruzado, formulário assinado, revisão e API legada desligada.');
}finally{await db.close();}
