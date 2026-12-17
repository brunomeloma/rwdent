// Run from the repository root: node --test tests/nota-fiscal.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

test('POST: reconcilia unidade comercial sem gravar no estoque', async () => {
  const casos = [
    ['Luva C/100 UN',3,'CX',45,1],
    ['Luva',4,'UN',2,1],
    ['Luva C/50 UN',2,'CX',50,1],
    ['Luva',3,'CX',30,1],
    ['Kit c/100 un',4,'CX',92,1],
    ['Luva',0,'UN',0,1],
    ['Material novo',1,'UN',40,0]
  ].map(([produto_nota,quantidade,unidade_nota,valor_unitario,material_id]) => ({
    produto_nota, quantidade, unidade_nota, valor_unitario, material_id, confianca:'alta'
  }));
  const mats = [{id:1,nome:'Luva',qtde:100,unid:'unid',preco:100}];
  const module = {exports:{}};
  const deps = {
    openai: { OpenAI: class {
      chat = {completions:{create: async () => ({choices:[{message:{content:JSON.stringify({itens:casos})}}]})}};
    }},
    '@supabase/supabase-js': {createClient: () => ({
      auth: {getUser: async () => ({data:{user:{id:'u'}}})},
      from: table => ({select: () => ({eq: () => ({
        limit: async () => ({ data:[{clinica_id:1}] }),
        order: () => ({limit: async () => ({data:[{mats:JSON.stringify(mats)}]})})
      })})})
    })}
  };
  runInNewContext(readFileSync('api/ler-nota-fiscal.js','utf8'), {
    require: k => deps[k], module, console:{log(){},error(){}}, setTimeout,
    process:{env:{GEMINI_API_KEY:'fake',SUPABASE_URL:'fake',SUPABASE_ANON_KEY:'fake',SUPABASE_SERVICE_ROLE_KEY:'fake'}}
  });
  let res={setHeader(){},status(n){this.code=n;return this},json(x){this.out=x}};
  await module.exports({method:'POST',body:{textoPdf:'nota fictícia'},headers:{authorization:'Bearer dummy'}},res);
  const a=res.out.itens;
  assert.equal(res.code,200);
  assert.deepEqual(Array.from(a,x=>x.quantidade),[300,4,0,300,0,0,0]);
  assert.deepEqual(Array.from(a,x=>x.revisar_quantidade),[false,false,true,true,true,true,true]);
  assert.equal(a[0].valor_unitario,.45);
  assert.equal(a[2].valor_unitario,null);
  assert.equal(mats[0].preco,100);
});
