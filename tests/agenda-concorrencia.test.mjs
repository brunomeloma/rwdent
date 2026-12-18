
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const migration=process.env.RW_SCHED_SQL||readFileSync(new URL('../supabase/agenda-concorrencia-candidato.sql',import.meta.url),'utf8');
const db=new PGlite();
await db.exec(`create table agendamentos(id int primary key,clinica_id uuid not null,prof_id int,data date,horario time,obs text,duracao numeric);
  create table profissionais(id int,clinica_id uuid,primary key(id,clinica_id));
  insert into profissionais values(1,'00000000-0000-0000-0000-000000000001'),(2,'00000000-0000-0000-0000-000000000001'),(3,'00000000-0000-0000-0000-000000000001'),(1,'00000000-0000-0000-0000-000000000002'),(7,'00000000-0000-0000-0000-000000000002');
  create role equipe_a;
  grant select,insert,update,delete on agendamentos to equipe_a;
  alter table agendamentos enable row level security;
  create policy a on agendamentos for all to equipe_a using (clinica_id='00000000-0000-0000-0000-000000000001' and id<>31)
    with check (clinica_id='00000000-0000-0000-0000-000000000001' and id<>31);
  insert into agendamentos values(1,'00000000-0000-0000-0000-000000000001',1,'2026-12-18','09:00','legado',45),
  (2,'00000000-0000-0000-0000-000000000001',1,'2026-12-18','09:30','legado sobreposto',30),
  (31,'00000000-0000-0000-0000-000000000001',1,'2026-12-18','15:00','indisponível para leitura da equipe',30),
  (3,'00000000-0000-0000-0000-000000000002',1,'2026-12-18','10:00','clínica B',30);`);
await db.exec(migration);
await db.exec(migration);
const A='00000000-0000-0000-0000-000000000001',B='00000000-0000-0000-0000-000000000002';
const ins=(id,clinic,prof,day,hour,obs='',dur=null)=>db.query('insert into agendamentos values($1,$2,$3,$4,$5,$6,$7)',[id,clinic,prof,day,hour,obs,dur]);
const rejects=(fn,code)=>assert.rejects(fn,err=>err.code===code,code);
assert.equal((await db.query('select count(*)::integer as n from agendamentos')).rows[0].n,4);
await db.exec("update agendamentos set obs='nota administrativa sem mudar ocupação' where id=1;");
await rejects(()=>ins(4,A,1,'2026-12-18','09:45'),'23P01');
await ins(4,A,1,'2026-12-18','10:00');
await ins(5,A,2,'2026-12-18','09:45');
await rejects(()=>ins(17,A,7,'2026-12-18','09:45'),'23514');
await ins(6,A,null,'2026-12-18','09:45');await ins(7,A,null,'2026-12-18','09:45');
await rejects(()=>db.exec('update agendamentos set prof_id=1 where id=7'),'23P01');
await ins(16,A,3,'2026-12-18','13:45','<!--AGSTATUS:indefinido:com-dois-pontos:AGSTATUS--><!--AGSTATUS:cancelado:AGSTATUS-->',30);
await rejects(()=>ins(18,A,3,'2026-12-18','14:00'),'23P01');
await ins(8,A,3,'2026-12-18','23:45','',30);
await rejects(()=>ins(9,A,3,'2026-12-19','00:00'),'23P01');
await ins(9,A,3,'2026-12-19','00:15');
await db.exec("update agendamentos set obs='<!--AGSTATUS:cancelado:AGSTATUS-->' where id=4;");
await ins(10,A,1,'2026-12-18','10:00');
await rejects(()=>db.exec("update agendamentos set obs='' where id=4;"),'23P01');
await db.exec('set role equipe_a');
await rejects(()=>ins(11,B,1,'2026-12-18','10:00'),'42501');
assert.equal((await db.query('select id from agendamentos where id=31')).rows.length,0);
await rejects(()=>ins(12,A,1,'2026-12-18','15:05'),'23P01');
await db.exec('reset role');
await db.exec('begin isolation level repeatable read');
await rejects(()=>ins(13,A,1,'2026-12-18','14:00'),'0A000');
await db.exec('rollback');
await assert.rejects(db.exec("insert into agendamentos values(21,'00000000-0000-0000-0000-000000000001',3,'2026-12-18','13:00','',30),(22,'00000000-0000-0000-0000-000000000001',3,'2026-12-18','13:15','',30);"),e=>e.code==='23P01');
assert.equal((await db.query('select count(*)::integer as n from agendamentos where id in (21,22)')).rows[0].n,0);
await db.close();
console.log('PASS PGlite sintético: migração repetível sem alterar legado; duração, meia-noite, cancelados, RLS, lote e isolamento incompatível.');
