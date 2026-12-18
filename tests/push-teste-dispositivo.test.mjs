import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const ddl=readFileSync(new URL('../supabase/push-teste-dispositivo-candidato.sql',import.meta.url),'utf8');
const db=new PGlite();
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
try{
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 `);
 await db.exec(ddl);await db.exec(ddl);
 const reserve=async id=>(await db.query('select public.rwdent_reservar_teste_push($1) as ok',[id])).rows[0].ok;
 await db.exec('set role anon');await assert.rejects(reserve(a),/permission denied/);
 await db.exec('reset role;set role authenticated');
 await assert.rejects(reserve(a),/permission denied/);
 await assert.rejects(db.query('select * from public.rwdent_teste_push'),/permission denied/);
 await db.exec('reset role;set role service_role');
 assert.equal(await reserve(a),true);
 assert.equal(await reserve(a),false);
 assert.equal(await reserve(b),true);
 assert.equal(await reserve(null),false);
 await db.query("update public.rwdent_teste_push set reservado_em=now()-interval '61 sec' where usuario=$1",[a]);
 assert.equal(await reserve(a),true);
 console.log('OK: reserva por conta, janela de 60 segundos, schema idempotente e sem acesso público.');
}finally{await db.close();}
