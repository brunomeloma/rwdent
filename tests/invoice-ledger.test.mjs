import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const root=process.env.RW_PGLITE_FIXTURE_ROOT;
const { PGlite }=require(root?require.resolve('@electric-sql/pglite',{paths:[root]}):'@electric-sql/pglite');
const db=new PGlite();
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
const owner='00000000-0000-4000-8000-000000000011', other='00000000-0000-4000-8000-000000000022', staff='00000000-0000-4000-8000-000000000033';
const rev='2026-12-18T00:00:00.000Z';
const exact='f:'+'a'.repeat(64), exact2='f:'+'b'.repeat(64), key='k:'+'1'.repeat(64), fresh='f:'+'c'.repeat(64);
const doc=String(fs.readFileSync(new URL('./isolamento-clinica.test.mjs',import.meta.url),'utf8'));
const layout=doc.slice(doc.indexOf('const fixture=`')+15,doc.indexOf('`;',doc.indexOf('const fixture=`'))).replace(/\$\{(\w+)\}/g,(_,name)=>({a,b,owner,other,member:staff,ambiguous:'00000000-0000-4000-8000-000000000044'})[name]);
const catalog=[{id:1,unid:'unid',nome:'Consultório teste',preco:135},{id:2,unid:'unid',nome:'Caseiro teste',custo:52},{id:3,unid:'ml',nome:'Líquido teste'},{id:4,arquivado:true,unid:'unid',nome:'Arquivado teste'}];
const original={1:{atual:7,min:2,compra:10},2:{atual:8,min:3,compra:10},3:{atual:1.25,min:0,compra:0},8:{atual:100,min:0,compra:0}};
const requests={'1':{qtd:6,final:13},'2':{qtd:6,final:14}};
const rows=async(q,args=[])=>(await db.query(q,args)).rows;
const role=async token=>{await db.exec('reset role; set role '+(token?'authenticated':'anon'));await rows("select set_config('request.jwt.claim.sub',$1,false)",[token||'']);};
const rpc=async(cid,id,revision,sigs,delta)=>rows('select * from public.rwdent_receber_nota($1,$2,$3,$4,$5)',[cid,id,revision,sigs,JSON.stringify(delta)]);
const ledger=async()=>Number((await rows('select count(*) n from rwdent_guard.nf_recebida'))[0].n);
test('PostgreSQL sintético: entrada e deduplicação por clínica com rollback',async()=>{
 try {
  await db.exec(layout);
  await db.exec("alter table public.financeiro_config add column mats text,add column estoque text,add column updated_at timestamptz,add column procs text default 'preço-fixo-fixture',add column proc_insumos text default 'receita-fixa-fixture'");
  await rows('update public.financeiro_config set mats=$1,estoque=$2,updated_at=$3',[JSON.stringify(catalog),JSON.stringify(original),rev]);
  for(const script of ['isolamento-clinica-candidato.sql','nota-fiscal-atomica-candidato.sql','nota-fiscal-atomica-candidato.sql'])
    await db.exec(fs.readFileSync(new URL('../supabase/'+script,import.meta.url),'utf8'));
  await role(null);
  await assert.rejects(rpc(a,1,rev,[exact],requests),/permission denied/);
  await role(other);
  await assert.rejects(rpc(a,1,rev,[exact],requests),/NF_SEM_ACESSO/);
  await role(owner);
  assert.equal(await ledger(),0);
  await assert.rejects(rpc(a,1,rev,[exact],{'4':{qtd:1,final:1}}),/NF_MATERIAL_INVALIDO/);
  await assert.rejects(rpc(a,1,rev,[exact],{'1':{qtd:0.1,final:7.1}}),/NF_QTD_INVALIDA/);
  await assert.rejects(rpc(a,1,rev,[exact],{'1':{qtd:-1,final:6}}),/NF_QTD_INVALIDA/);
  await assert.rejects(rpc(a,1,rev,[exact],{'1':{qtd:6,final:12}}),/NF_PREVIA_DIVERGENTE/);
  assert.equal(await ledger(),0);
  const [saved]=await rpc(a,1,rev,[exact,key],requests);
  let newer=saved.updated_at;
  assert.ok(new Date(newer)>new Date(rev));
  assert.deepEqual(JSON.parse(saved.estoque),{...original,1:{...original[1],atual:13},2:{...original[2],atual:14}});
  assert.equal(await ledger(),2);
  await role(staff); // second authenticated session, same clinic
  await assert.rejects(rpc(a,1,newer,[exact],requests),/NF_JA_RECEBIDA/);
  await assert.rejects(rpc(a,1,newer,[exact2,key],requests),/NF_JA_RECEBIDA/);
  await assert.rejects(rpc(a,1,rev,[fresh],requests),/NF_REVISAO_MUDOU/);
  assert.equal(await ledger(),2,'failed transactions must not leave signatures');
  const [mm]=await rpc(a,1,newer,[fresh],{'3':{qtd:0.125,final:1.375}});
  newer=mm.updated_at;
  assert.equal(JSON.parse(mm.estoque)['3'].atual,1.375);
  await role(other);
  assert.equal(await ledger(),0,'hashes are clinic-scoped');
  await rpc(b,2,rev,[exact,key],requests);
  await db.exec('reset role');
  const fixed=await rows('select mats,preco,procs,proc_insumos from public.financeiro_config order by id');
  assert.deepEqual(fixed.map(x=>[JSON.parse(x.mats),x.preco,x.procs,x.proc_insumos]),[[catalog,735,'preço-fixo-fixture','receita-fixa-fixture'],[catalog,997,'preço-fixo-fixture','receita-fixa-fixture']]);
  // Existing restrictive policy can deny mutation even when the user sees
  // the clinic and inserted a provisional signature. All must roll back.
  await db.exec("create policy deny_stock_fixture on public.financeiro_config as restrictive for update to authenticated using(false) with check(false)");
  await role(owner);
  await assert.rejects(rpc(a,1,newer,[exact2],{'1':{qtd:1,final:14}}),/NF_CONFIG_AMBIGUA|NF_REVISAO_MUDOU/);
  assert.equal(await ledger(),3);
  await db.exec('reset role');
  await db.exec('drop policy deny_stock_fixture on public.financeiro_config');
  await rows('insert into public.financeiro_config(id,clinica_id,mats,estoque,updated_at) values(3,$1,$2,$3,$4)',[a,JSON.stringify(catalog),JSON.stringify(original),rev]);
  await role(owner);
  await assert.rejects(rpc(a,1,newer,[exact2],{'1':{qtd:1,final:14}}),/NF_CONFIG_AMBIGUA/);
  assert.equal(await ledger(),3);
 }finally{await db.close();}
});
