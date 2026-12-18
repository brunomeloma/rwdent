'use strict';
const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),{test}=require('node:test'),d=require('../rw-documentos.js');
const fixture={kind:'atestado',mode:'rascunho',patient:'Paciente Fictício',date:'2026-12-18',body:'Texto fictício.',professional:{name:'Dra. Teste',cro:'MA-0000'},clinic:'Clínica Fictícia'};
test('rascunho exige paciente, data válida, texto e profissional com CRO',()=>{
 assert.equal(d.modelOf(fixture).kind,'atestado');
 for(const fields of [{patient:''},{date:'2026-02-31'},{body:''},{professional:{name:'Dra. Teste'}}])assert.throws(()=>d.modelOf({...fixture,...fields}));
});
test('modelo em branco não carrega dados do paciente, data ou texto',()=>{
 const value=d.modelOf({...fixture,mode:'modelo'});
 assert.equal(value.model,true);assert.equal(value.patient,'');assert.equal(value.date,'');assert.equal(value.body,'');
});
test('SHA-256 estável na reordenação de JSON, muda com alteração do conteúdo e preserva marcas do papel anterior',async()=>{
 const base={id:1,clinica:'C',conteudo:{texto:'Fictício',outraChave:8}};
 const other={conteudo:{outraChave:8,texto:'Fictício'},clinica:'C',id:1};
 const first=await d.audit('paciente',{},base,'imagem ficticia 1','operador','2026-12-18T12:00:00Z',webcrypto);
 const second=await d.audit('profissional',first,other,'imagem ficticia 2','operador','2026-12-19T12:00:00Z',webcrypto);
 assert.equal(second.rw_meta_profissional.sha256,first.rw_meta_paciente.sha256);
 assert.notEqual(second.rw_meta_profissional.marcaSha256,first.rw_meta_paciente.marcaSha256);
 assert.notEqual(await d.digest({...base,conteudo:{texto:'Alterado'}},webcrypto),first.rw_meta_paciente.sha256);
 assert.deepEqual(second.rw_meta_paciente,first.rw_meta_paciente);
 assert.equal(second.paciente,first.paciente);assert.equal(second.rw_meta_profissional.hora,'dispositivo');
 await assert.rejects(d.audit('paciente',second,base,'nova','operador','2026-12-20T12:00:00Z',webcrypto));
});
