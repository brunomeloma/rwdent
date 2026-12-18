'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('tela antiga não sobrescreve registros nem cobra por clique',async()=>{
 const src=fs.readFileSync('app.js','utf8'),calls=[];
 const ctx=vm.createContext({showToast:m=>calls.push(m)});
 for(const name of ['odontoFaceGridClick','odontoSalvarDente','odontoSalvarAtendimento']){
  const start=src.indexOf('async function '+name+'('),end=start+1+src.slice(start+1).search(/\n(?:async )?function [\w$]+\(/);
  vm.runInContext(src.slice(start,end),ctx);
  assert.equal(await vm.runInContext(name+'()',ctx),false);
 }
 assert.equal(calls.length,3);
});
