'use strict';
// Validation harness, intentionally accepts only a marked disposable localhost database.
// Never run the migrations through this test on a deployed database.
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const migrations=[
 'isolamento-clinica','protecao-estrutura','agenda-concorrencia','assinaturas-revisao',
 'anamnese-publica','financeiro-cas-finalizacao','nota-fiscal-atomica','mercadopago-eventos',
 'painel-tv','push-agendador-assinado','push-teste-dispositivo','estoque-lotes',
 'orcamento-acompanhamento','importacao-pacientes-csv','agenda-online','portal-paciente','portal-limites','renewal-attempts'
];
const quote=s=>'"'+s.replace(/"/g,'""')+'"';
const full=t=>quote(t.schema)+'.'+quote(t.name);
function stripWrapper(string){
 const lines=string.split(/\r?\n/);
 const wrappers=lines.flatMap((l,i)=>/^\s*(begin|commit|rollback)\s*;\s*$/i.test(l)?[{i,kind:l.trim().toLowerCase()}]:[]);
 if(wrappers.length!==2||wrappers[0].kind!=='begin;'||wrappers[1].kind!=='commit;')throw Error('Wrapper inesperado: não montar transação.');
 const body=lines.slice(wrappers[0].i+1,wrappers[1].i).join('\n');
 if(!body.trim())throw Error('Migration vazia.');
 return body;
}
test('as 18 alterações têm exatamente um par de fronteiras',()=>{
 for(const name of migrations){const body=stripWrapper(readFileSync(resolve(__dirname,'../supabase',name==='renewal-attempts'?'renewal-attempts.sql':name+'-candidato.sql'),'utf8'));assert.ok(body.length>50);}
 assert.throws(()=>stripWrapper('begin;\nselect 1;\ncommit;\nbegin;\ncommit;'),/Wrapper/);
});
async function tableList(client){
 return (await client.query(`select n.nspname schema,c.relname name,c.oid
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p') and (n.nspname='public' or n.nspname='auth' and c.relname='users' or n.nspname='storage' and c.relname in ('buckets','objects'))
 order by n.nspname,c.relname`)).rows;
}
async function columns(client,t){
 return (await client.query('select attname name,format_type(atttypid,atttypmod) type from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped order by attnum',[full(t)])).rows;
}
async function fingerprint(client,t,cols){
 const names=cols.map(c=>quote(c.name)).join(',');
 return (await client.query(`select count(*)::text n,
 encode(sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex') fingerprint
 from (select encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') h from (select ${names} from ${full(t)}) r) hashed`)).rows[0];
}
async function snapshot(client){
 const tables=await tableList(client);const result=[];
 for(const t of tables){
   await client.query('LOCK TABLE '+full(t)+' IN SHARE ROW EXCLUSIVE MODE');
   const cols=await columns(client,t);
   result.push({t,cols,digest:await fingerprint(client,t,cols)});
 }
 return result;
}
async function verify(client,before){
 for(const {t,cols,digest} of before){
   const current=await columns(client,t);
   const byName=new Map(current.map(c=>[c.name,c.type]));
   for(const c of cols)if(byName.get(c.name)!==c.type)throw Error('Estrutura original alterada: '+full(t)+'.'+c.name);
   const now=await fingerprint(client,t,cols);
   if(now.n!==digest.n||now.fingerprint!==digest.fingerprint)throw Error('Dados originais divergiram: '+full(t));
 }
}
async function guarded(client,mutateForTest){
 await client.query('BEGIN');
 try{
   await client.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s'; SET LOCAL idle_in_transaction_session_timeout='30s';");
   const before=await snapshot(client);
   for(const name of migrations){const body=stripWrapper(readFileSync(resolve(__dirname,'../supabase',name==='renewal-attempts'?'renewal-attempts.sql':name+'-candidato.sql'),'utf8'));await client.query(body);}
   if(mutateForTest)await mutateForTest(client);
   await verify(client,before);
   await client.query('COMMIT');
   return before.length;
 }catch(error){await client.query('ROLLBACK');throw error;}
}
test('transação integral: mutação fictícia aborta tudo; versão correta preserva todos os dados', {skip:!process.env.RWDENT_GUARD_LOCAL_PORT},async()=>{
 const port=Number(process.env.RWDENT_GUARD_LOCAL_PORT);
 if(!Number.isInteger(port)||port<=1024||port>65535)throw Error('Porta local inválida.');
 const {Client}=require(process.env.RWDENT_GUARD_PG_MODULE||'pg');
 const client=new Client({host:'127.0.0.1',port,user:'postgres',database:'rwdent_guard_synthetic',statement_timeout:40000});
 await client.connect();
 try{
  const marker=await client.query("select name from rw_synthetic_fixture.marker where name='rwdent-atomic-guard-disposable'");
  assert.equal(marker.rowCount,1,'Somente banco sintético descartável.');
  const old=await fingerprint(client,{schema:'public',name:'financeiro_config'},await columns(client,{schema:'public',name:'financeiro_config'}));
  await assert.rejects(()=>guarded(client,async c=>{await c.query("update public.financeiro_config set estoque='{}' where id=1")}),/Dados originais divergiram/);
  assert.equal((await client.query("select to_regclass('public.estoque_lotes') v")).rows[0].v,null);
  assert.equal((await client.query("select to_regclass('public.rwdent_renewal_attempts') v")).rows[0].v,null);
  assert.deepEqual(await fingerprint(client,{schema:'public',name:'financeiro_config'},await columns(client,{schema:'public',name:'financeiro_config'})),old);
  const n=await guarded(client);
  assert.equal((await client.query("select to_regclass('public.estoque_lotes') v")).rows[0].v,'estoque_lotes');
  assert.equal((await client.query("select to_regclass('public.rwdent_renewal_attempts') v")).rows[0].v,'rwdent_renewal_attempts');
  assert.deepEqual(await fingerprint(client,{schema:'public',name:'financeiro_config'},await columns(client,{schema:'public',name:'financeiro_config'})),old);
  console.log(n+' tabelas originais preservadas, incluindo Auth/Storage sintéticos; falha injetada desfez as 18 alterações.');
 }finally{await client.end();}
});
