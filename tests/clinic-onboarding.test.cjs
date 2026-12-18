// Run with node --test tests/clinic-onboarding.test.cjs (optional PGlite installed).
const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,preview,duplicate,validCPF}=require('../rw-clinic-onboarding.js');
const fixed=new Date('2026-12-18T16:00:00Z');
test('CSV real: BOM, CRLF, UTF-8, aspas, delimitador e acentos',()=>{
 const data=parse('\uFEFFnome;nascimento;telefone;email;cpf;plano\r\n"Ágata, de Lima";05/06/1994;+55 (99) 99999-9999;a@example.test;;"Plano ""Teste""; 1"\r\n',fixed);
 assert.deepEqual(data,[{line:2,error:'',value:{nome:'Ágata, de Lima',nascimento:'1994-06-05',telefone:'99999999999',email:'a@example.test',cpf:'',plano:'Plano "Teste"; 1'}}]);
 assert.equal(parse('nome,telefone\n"Nome, Teste",99999999999',fixed)[0].value.nome,'Nome, Teste');
});
test('restrições de importação e duplicatas preservam original',()=>{
 const rows=parse('nome;nascimento;telefone;cpf\nMaria Ávila;1992-04-17;;\nMaria Avila;1992-04-17;;\nJoão;2000-02-31;;\nMenor;2020-01-01;;\nCPF errado;;;11111111111\nSem contato;;;',fixed);
 assert.deepEqual(preview(rows,[]).map(x=>x.status),['ready','repeat','invalid','invalid','invalid','invalid']);
 assert.deepEqual(preview(rows,[{nome:' Maria   de Souza ',nascimento:'1992-04-17'}]).map(x=>x.status),['ready','repeat','invalid','invalid','invalid','invalid']);
 assert.equal(preview(rows,[{nome:'MARIA AVILA',nascimento:'1992-04-17',arquivado:true}])[0].status,'existing');
 assert.equal(duplicate({nome:'ABC',telefone:'99999999999'},{nome:'abc',telefone:'+55 (99) 99999-9999'}),true);
 assert.equal(validCPF('52998224725'),true);
 assert.throws(()=>parse('nome;clinica_id\nPessoa;uuid'),/cabeçalhos/);
 assert.throws(()=>parse('nome;nome\nPessoa;Paciente'),/cabeçalhos/);
 assert.throws(()=>parse('nome;telefone\n"Paciente;99999999999'),/aspas/);
 assert.throws(()=>parse('nome;telefone\n'+('Paciente;99999999999\n'.repeat(201))),/200 linhas/);
});
let PGlite;
try{({PGlite}=require('@electric-sql/pglite'));}catch(_){}
test('RPC owner/RLS, atomicidade, deduplicação entre importações, clínica independente', {skip:!PGlite},async()=>{
 const db=new PGlite();
 const fs=require('node:fs');
 const one='10000000-0000-4000-8000-000000000001',two='20000000-0000-4000-8000-000000000002';
 const owner='11000000-0000-4000-8000-000000000011',foreign='22000000-0000-4000-8000-000000000022',staff='33000000-0000-4000-8000-000000000033';
 try{
 await db.exec(`
 create role anon; create role authenticated; create schema auth; create schema rwdent_guard;
 grant usage on schema auth,rwdent_guard to authenticated,anon;
 create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
 create table public.clinicas(id uuid primary key,user_id uuid,status text);
 create table public.pacientes(id bigint generated always as identity primary key, clinica_id uuid not null
 references public.clinicas(id), nome text not null,nascimento date,telefone text,email text,cpf text,plano text,arquivado boolean default false);
 create function rwdent_guard.clinicas_ativas() returns setof uuid language sql stable as
 'select id from public.clinicas where status=''aprovado'' and user_id=auth.uid()';
 grant select on public.clinicas to authenticated;
 grant select,insert on public.pacientes to authenticated;
 grant usage,select on sequence public.pacientes_id_seq to authenticated;
 alter table public.pacientes enable row level security;
 create policy rw_test_scope on public.pacientes for all to authenticated
 using (clinica_id in (select rwdent_guard.clinicas_ativas()))
 with check (clinica_id in (select rwdent_guard.clinicas_ativas()));
 insert into public.clinicas values ('${one}','${owner}','aprovado'),('${two}','${foreign}','aprovado');
 insert into public.pacientes(clinica_id,nome,nascimento,telefone,cpf,plano,arquivado)
 values ('${one}','Nome Ávila','1994-06-05','(99) 99999-9999','529.982.247-25','Preservar',true);
 `);
 await db.exec(fs.readFileSync(new URL('../supabase/importacao-pacientes-csv-candidato.sql','file://'+__filename),'utf8'));
 const role=async(rl,user)=>db.exec(`reset role; set role ${rl}; set request.jwt.claim.sub='${user||''}';`);
 const run=async(cid,rows)=>(await db.query('select public.rwdent_importar_pacientes_csv($1,$2) as r',[cid,JSON.stringify(rows)])).rows[0].r;
 const a={nome:'Nome Avila',nascimento:'1994-06-05',telefone:'',cpf:'52998224725',plano:'Nunca sobrescrever'};
 const b={nome:'Pessoa fictícia',nascimento:'1989-01-01',telefone:'99988887777',cpf:''};
 await role('anon','');await assert.rejects(run(one,[a]),/permission denied/);
 await role('authenticated',staff);await assert.rejects(run(one,[a]),/titular/);
 await role('authenticated',owner);await assert.rejects(run(two,[a]),/titular/);
 assert.deepEqual(await run(one,[a,b,b]),{inseridos:1,duplicados:2});
 assert.deepEqual(await run(one,[b]),{inseridos:0,duplicados:1});
 await assert.rejects(run(one,[{...b,nome:'Rollback'},{...b,nome:'Inválido',nascimento:'2000-02-31'}]),/data inválida/);
 await assert.rejects(run(one,[{...b,nome:'Menor',nascimento:'2020-01-01'}]),/menor/);
 await assert.rejects(run(one,[{...b,clinica_id:two}]),/Coluna/);
 const all=(await db.query('select nome,plano,arquivado from public.pacientes order by id')).rows;
 assert.deepEqual(all,[{nome:'Nome Ávila',plano:'Preservar',arquivado:true},{nome:'Pessoa fictícia',plano:'',arquivado:false}]);
 await role('authenticated',foreign);assert.deepEqual(await run(two,[a]),{inseridos:1,duplicados:0});
 await db.exec('reset role; update public.clinicas set status=\'suspenso\' where id=\''+one+'\';');
 await role('authenticated',owner);await assert.rejects(run(one,[b]),/titular/);
 }finally{await db.close();}
});
