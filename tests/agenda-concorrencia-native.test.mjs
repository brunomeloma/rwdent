
import {readFileSync,statSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const {Client}=await import(process.env.RW_PG_MODULE||'pg').then(m=>m.default||m);
const localTcp=process.env.RW_PG_TEST_LOOPBACK==='1';
const host=localTcp?'127.0.0.1':process.env.RW_PG_TEST_SOCKET;
const port=Number(process.env.RW_PG_TEST_PORT||'55439');
const database='agenda_concurrency_test';
assert.ok(Number.isInteger(port)&&port>1024&&port<=65535,'Porta local inválida.');
if(!localTcp){
  assert.ok(host&&path.isAbsolute(host)&&host.startsWith('/tmp/rwdent-'),'Informe socket privado sintético no /tmp/rwdent-*.');
  assert.ok(statSync(path.join(host,'.s.PGSQL.'+port)).isSocket(),'O endereço precisa ser um socket UNIX local.');
}
const sql=process.env.RW_SCHED_SQL||readFileSync(new URL('../supabase/agenda-concorrencia-candidato.sql',import.meta.url),'utf8');
const conn=application_name=>new Client({host,port,database,user:'postgres',application_name,connectionTimeoutMillis:2000,statement_timeout:8000});
const a=conn('rw_agenda_test_A'), b=conn('rw_agenda_test_B'), c=conn('rw_agenda_test_watch');
const A='00000000-0000-0000-0000-000000000001',B='00000000-0000-0000-0000-000000000002';
const ins=(db,id,clinic,prof,day,hour)=>db.query('insert into agendamentos(id,clinica_id,prof_id,data,horario,obs) values($1,$2,$3,$4,$5,null)',[id,clinic,prof,day,hour]);
const nap=ms=>new Promise(r=>setTimeout(r,ms));
const pending=(...args)=>ins(...args).then(r=>({ok:true,r}),e=>({ok:false,e}));
async function waiting(){
  for(let i=0;i<80;i++){
    if((await c.query("select 1 from pg_stat_activity where application_name='rw_agenda_test_B' and datname=current_database() and wait_event='advisory'")).rowCount===1)return;
    await nap(40);
  }
  throw new Error('A sessão B não esperou o lock consultado nesta agenda.');
}
try{
 await Promise.all([a.connect(),b.connect(),c.connect()]);
 const safety=(await c.query("select current_database() as db, host(inet_server_addr()) as addr, to_regclass('public.agendamentos') is null and to_regclass('public.profissionais') is null as empty")).rows[0];
 assert.deepEqual(safety,{db:database,addr:localTcp?'127.0.0.1':null,empty:true},'Use um novo banco sintético e vazio. Nenhuma tabela preexistente pode ser tocada.');
 // Replica os tipos do schema atual, sem as colunas opcionais duracao e status.
 await c.query("create table profissionais (id bigint primary key, clinica_id uuid not null); create table agendamentos (id bigint primary key,clinica_id uuid,prof_id bigint,data date not null,horario text not null,obs text)");
 await c.query('insert into profissionais values(1,$1),(2,$1),(3,$2)',[A,B]);
 await c.query(sql);
 await a.query('begin');
 await ins(a,1,A,1,'2026-12-18','09:00');
 const clash=pending(b,2,A,1,'2026-12-18','09:15');
 await waiting();
 // Nem o mesmo horário noutro profissional/clínica disputa o lock.
 await ins(c,3,A,2,'2026-12-18','09:15');
 await ins(c,4,B,3,'2026-12-18','09:15');
 await a.query('commit');
 const lost=await clash;assert.equal(lost.ok,false);assert.equal(lost.e.code,'23P01');
 assert.equal((await c.query('select id from agendamentos where id=2')).rowCount,0);
 await a.query('begin');
 await ins(a,5,A,1,'2026-12-18','10:00');
 const afterRollback=pending(b,6,A,1,'2026-12-18','10:15');
 await waiting();
 await a.query('rollback');
 assert.equal((await afterRollback).ok,true);
 await a.query('begin');
 await a.query("update agendamentos set obs='<!--AGSTATUS:cancelado:AGSTATUS-->' where id=6");
 const afterCancel=pending(b,7,A,1,'2026-12-18','10:15');
 await waiting();
 await a.query('commit');
 assert.equal((await afterCancel).ok,true);
 await a.query('begin');
 await a.query("update agendamentos set horario='11:00' where id=1");
 const clashMove=pending(b,8,A,1,'2026-12-18','11:00');
 await waiting();
 await a.query('commit');
 const moveLost=await clashMove;assert.equal(moveLost.ok,false);assert.equal(moveLost.e.code,'23P01');
 console.log('PASS PostgreSQL nativo: duas sessões realmente esperaram; uma colisão perdeu, rollback e cancelamento liberaram, remarcação reservou o novo horário, escopos distintos prosseguiram. Sem duracao/status.');
}finally{
 await a.query('rollback').catch(()=>{});
 await Promise.allSettled([a.end(),b.end(),c.end()]);
}
