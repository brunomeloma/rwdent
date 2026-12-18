'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const api=readFileSync(path.join(__dirname,'../api/criar-secretaria.js'),'utf8');
const app=readFileSync(path.join(__dirname,'../app.js'),'utf8');
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
const owner='00000000-0000-4000-8000-000000000011';
const own='00000000-0000-4000-8000-000000000012', other='00000000-0000-4000-8000-000000000013';
function fixture(options={}){
 const adminWrites=[];
 const tables={clinicas:[{id:a,user_id:owner,status:'aprovado'}],clinica_membros:[
  {user_id:own,clinica_id:a,papel:'secretaria',restringe_edicao_profissionais:false},
  {user_id:other,clinica_id:b,papel:'secretaria',restringe_edicao_profissionais:false}
 ]};
 if(options.shared) tables.clinica_membros.push({user_id:own,clinica_id:b,papel:'secretaria'});
 const admin={from(table){
  const filters=[];let op='select', payload, cap=100, single=false;
  function result(){
   if(options.failMembership && table==='clinica_membros') return {data:null,error:{message:'fixture offline'}};
   const rows=tables[table].filter(r=>filters.every(([k,v])=>r[k]===v)).slice(0,cap);
   if(op==='update' && rows.length){ rows.forEach(r=>Object.assign(r,payload)); adminWrites.push({table,op,rows:rows.length}); }
   if(op==='delete' && rows.length){ tables[table]=tables[table].filter(r=>!rows.includes(r)); adminWrites.push({table,op,rows:rows.length}); }
   return {data:single?rows[0]||null:rows,error:null};
  }
  const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},limit(n){cap=n;return q;},
   order(){return q;},maybeSingle(){single=true;return q;},update(v){op='update';payload=v;return q;},delete(){op='delete';return q;},
   then(resolve){return Promise.resolve(result()).then(resolve);}};
  return q;
 },auth:{admin:{
   async createUser(){ return {data:null,error:{message:'already registered'}}; },
   async updateUserById(){ adminWrites.push({table:'auth',op:'update'}); return {error:null}; },
   async deleteUser(){ adminWrites.push({table:'auth',op:'delete'}); return {error:null}; },
   async getUserById(){ return {data:{user:{email:'teste@invalid.example'}}}; }
 }}};
 const ctx={module:{exports:{}},require:()=>({createClient:(_url,key)=>key==='anon'?{auth:{getUser:async()=>({data:{user:{id:owner}},error:null})}}:admin}),
  process:{env:{SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'synth'}},console};
 vm.runInNewContext(api,ctx);
 async function send(body){
  const out={};
  await ctx.module.exports({method:'POST',headers:{authorization:'Bearer fixture'},body},{
   setHeader(){},status(n){out.code=n;return this;},json(d){out.data=d;return out;}
  });
  return out;
 }
 return {send,adminWrites,tables};
}
test('conta preexistente não é reaproveitada, banida ou excluída',async()=>{
 const f=fixture(), r=await f.send({action:'criar',email:'teste@invalid.example',senha:'SenhaFicticia'});
 assert.equal(r.code,409); assert.equal(f.adminWrites.length,0);
});
test('permissão individual só se aplica ao vínculo da clínica autenticada',async()=>{
 const f=fixture();
 assert.equal((await f.send({action:'permissao-profissionais',userId:other,clinicaId:b,somenteLeitura:true})).code,404);
 assert.equal(f.adminWrites.length,0);
 assert.equal((await f.send({action:'permissao-profissionais',userId:own,somenteLeitura:'true'})).code,400);
 const good=await f.send({action:'permissao-profissionais',userId:own,somenteLeitura:true});
 assert.equal(good.code,200); assert.equal(good.data.profissionaisSomenteLeitura,true);
 assert.equal(f.tables.clinica_membros[1].restringe_edicao_profissionais,false);
});
test('revogar acesso altera apenas o vínculo, sem tocar na conta ou nos dados pessoais',async()=>{
 const f=fixture({shared:true});
 assert.equal((await f.send({action:'remover',userId:other})).code,404);
 assert.equal((await f.send({action:'remover',userId:own})).code,200);
 assert.deepEqual(f.adminWrites,[{table:'clinica_membros',op:'delete',rows:1}]);
 assert.ok(f.tables.clinica_membros.some(r=>r.user_id===own && r.clinica_id===b));
});
test('senha em conta compartilhada ou busca de titularidade irresolvida falha fechada',async()=>{
 let f=fixture({shared:true});
 assert.equal((await f.send({action:'resetar-senha',userId:own,senha:'SenhaFicticia'})).code,409);
 assert.equal(f.adminWrites.length,0);
 f=fixture({failMembership:true});
 assert.equal((await f.send({action:'listar'})).code,503);
 assert.equal(f.adminWrites.length,0);
});
test('marca persiste só na clínica e no titular esperados, sem depender do financeiro',async()=>{
 const start=app.indexOf('function _logoHttps(');
 const end=app.indexOf('async function rwLogoRaster(',start);
 assert.ok(start>=0 && end>start);
 const touched=[], header={};
 const ctx={
  clinicaId:a,clinicaData:{id:a,nome_cli:'Original'},currentUser:{id:owner},
  _titularDaClinica:()=>true, limparCorMarca(){}, aplicarCorMarca(){}, URL,
  document:{getElementById(id){return id==='header-clinica'?header:null;},querySelectorAll(){return [];}},
  _sb:{from(table){touched.push(table);return {
   update(vals){touched.push(vals.nome_cli);return this;},eq(k,v){touched.push([k,v]);return this;},
   select(){return this;},single(){return Promise.resolve({data:{id:a,nome_cli:'Nova'},error:null});}
  };}}
 };
 vm.runInNewContext(app.slice(start,end),ctx);
 assert.equal(ctx._logoHttps('javascript:void(0)'),null);
 assert.equal(ctx._logoHttps('https://exemplo.invalid/logo.png'),'https://exemplo.invalid/logo.png');
 await ctx.rwBrandPersist({nome_cli:'Nova'});
 assert.deepEqual(touched,['clinicas','Nova',['id',a],['user_id',owner]]);
 assert.equal(header.textContent,'Nova');
 ctx.clinicaData.nome_cli='Antiga';
 ctx._sb.from=function(){return {update(){return this;},eq(){return this;},select(){return this;},single(){return Promise.resolve({data:null,error:null});}};};
 await assert.rejects(ctx.rwBrandPersist({nome_cli:'Nova'}),/confirmar/);
 assert.equal(ctx.clinicaData.nome_cli,'Antiga');
});

test('clínica vencida não administra acessos',async()=>{
 const f=fixture();f.tables.clinicas[0].expira_em='2020-01-01T00:00:00Z';
 assert.equal((await f.send({action:'remover',userId:own})).code,403);
 assert.equal(f.adminWrites.length,0);
});
