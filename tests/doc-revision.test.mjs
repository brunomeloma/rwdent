import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
try{
 await db.exec("create table pacientes(id int primary key, termo_consentimento jsonb, anamnese jsonb);create table anamneses(id int primary key,dados jsonb);create table atendimentos_odonto(id int primary key,assinaturas text);insert into pacientes values(1,'{\"antigo\":true}',null);insert into anamneses values(1,'{}');insert into atendimentos_odonto values(1,'{}')");
 const sql=readFileSync(new URL('../supabase/assinaturas-revisao-candidato.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);
 assert.equal((await db.query('select termo_consentimento from pacientes')).rows[0].termo_consentimento.antigo,true);
 for(const [t,col] of [['pacientes','termo_consentimento'],['anamneses','dados'],['atendimentos_odonto','assinaturas']]){
  const rev=(await db.query('select rw_doc_rev from '+t)).rows[0].rw_doc_rev;assert.equal(Number(rev),0);
  const doc=t==="atendimentos_odonto"?"{}":'{ "fixture": true }';
  const a=await db.query("update "+t+" set "+col+"=$1 where id=1 and rw_doc_rev=0 returning rw_doc_rev",[doc]);
  assert.equal(Number(a.rows[0].rw_doc_rev),1);
  const stale=await db.query("update "+t+" set "+col+"='{}' where id=1 and rw_doc_rev=0 returning id");assert.equal(stale.rows.length,0);
  await db.exec("update "+t+" set rw_doc_rev=0 where id=1");assert.equal(Number((await db.query('select rw_doc_rev from '+t)).rows[0].rw_doc_rev),2);
 }

 await db.exec(`update pacientes set termo_consentimento='{"rwVersoes":[{"date":"2020-01-01","text":"texto fictício","signatures":{"paciente":{"image":"fake"}}}]}' where id=1;`);
 await assert.rejects(db.exec(`update pacientes set termo_consentimento='{"rwVersoes":[{"date":"2030-01-01","text":"outro","signatures":{"paciente":{"image":"fake"}}}]}' where id=1`),/Versão assinada/);
 await assert.rejects(db.exec("update pacientes set termo_consentimento='{}' where id=1"),/termo anterior/);
 await db.exec(`update pacientes set termo_consentimento='{"rwVersoes":[{"date":"2020-01-01","text":"texto fictício","signatures":{"paciente":{"image":"fake"},"profissional":{"image":"fake2"}}}]}' where id=1;`);
 assert.equal((await db.query('select termo_consentimento from pacientes where id=1')).rows[0].termo_consentimento.rwVersoes[0].signatures.paciente.image,'fake');
 await db.exec(`update anamneses set dados='{"queixa":"fictícia","assinaturas":{"paciente":"fake"}}' where id=1;`);
 await assert.rejects(db.exec(`update anamneses set dados='{"queixa":"outra","assinaturas":{"paciente":"fake"}}' where id=1;`),/Anamnese assinada/);
 await assert.rejects(db.exec('delete from anamneses where id=1'),/Anamnese assinada/);
 await db.exec(`update anamneses set dados='{"queixa":"fictícia","assinaturas":{"paciente":"fake","profissional":"fake2"}}' where id=1;`);
 await db.exec(`update atendimentos_odonto set assinaturas='{"paciente":"fake"}' where id=1;`);
 await assert.rejects(db.exec(`update atendimentos_odonto set assinaturas='{}' where id=1;`),/Atendimento assinado/);
 await assert.rejects(db.exec('delete from atendimentos_odonto where id=1'),/Atendimento assinado/);
 await db.exec(`update atendimentos_odonto set assinaturas='{"paciente":"fake","profissional":"fake2"}' where id=1;`);
 await db.exec("create role authenticated;grant usage on schema public to authenticated;grant select,update,delete on pacientes,anamneses,atendimentos_odonto to authenticated;set role authenticated");
 await assert.rejects(db.exec("update pacientes set id=2 where id=1"),/Identificação do registro/);
 await assert.rejects(db.exec("update pacientes set termo_consentimento='{}' where id=1"),/termo anterior/);
 await assert.rejects(db.exec("delete from pacientes where id=1"),/termo anterior/);
 await db.exec(`update pacientes set termo_consentimento='{"rwVersoes":[{"date":"2020-01-01","text":"texto fictício","signatures":{"paciente":{"image":"fake"},"profissional":{"image":"fake2"}}},{"date":"2020-01-02","text":"nova versão","signatures":{}}]}' where id=1`);
 await db.exec('reset role');
 console.log('PASS revisão pequena: concorrência rejeitada, legado mantido, trigger idempotente, marcas existentes protegidas e nova versão permitida');

}finally{await db.close()}
