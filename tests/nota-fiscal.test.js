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
  const mats = [
    {id:1,nome:'Luva',qtde:100,unid:'unid',preco:100},
    {id:2,nome:'Clareamento de consultório',qtde:1,unid:'unid',preco:120},
    {id:3,nome:'Clareamento caseiro',qtde:1,unid:'unid',preco:70}
  ];
  const module = {exports:{}};
  const deps = {
    openai: { OpenAI: class {
      chat = {completions:{create: async () => ({choices:[{message:{content:JSON.stringify({itens:casos})}}]})}};
    }},
    '@supabase/supabase-js': {createClient: () => ({
      auth: {getUser: async () => ({data:{user:{id:'u'}}})},
      from: table => {
        const where={};
        const q={select(){return q},eq(k,v){where[k]=v;return q},
          async maybeSingle(){
            if(table==='clinica_membros'&&where.user_id==='u'&&where.clinica_id==='fixture-clinic')return {data:{clinica_id:'fixture-clinic'}};
            return {data:null};
          },
          async limit(){
            assert.equal(table,'financeiro_config');
            assert.equal(where.clinica_id,'fixture-clinic');
            return {data:[{mats:JSON.stringify(mats)}]};
          }};
        return q;
      }
    })}
  };
  runInNewContext(readFileSync('api/ler-nota-fiscal.js','utf8'), {
    require: k => deps[k], module, console:{log(){},error(){}}, setTimeout,
    process:{env:{GEMINI_API_KEY:'fake',SUPABASE_URL:'fake',SUPABASE_ANON_KEY:'fake',SUPABASE_SERVICE_ROLE_KEY:'fake'}}
  });
  let res={setHeader(){},status(n){this.code=n;return this},json(x){this.out=x}};
  await module.exports({method:'POST',body:{clinicaId:'fixture-clinic',textoPdf:'nota fictícia'},headers:{authorization:'Bearer dummy'}},res);
  const wrong={setHeader(){},status(n){this.code=n;return this},json(x){this.out=x}};
  await module.exports({method:'POST',body:{clinicaId:'outra-clinica',textoPdf:'nota fictícia'},headers:{authorization:'Bearer dummy'}},wrong);
  assert.equal(wrong.code,403);
  const a=res.out.itens;
  assert.equal(res.code,200);
  assert.deepEqual(Array.from(a,x=>x.quantidade),[300,4,0,300,0,0,0]);
  assert.deepEqual(Array.from(a,x=>x.revisar_quantidade),[false,false,true,true,true,true,true]);
  assert.equal(a[0].valor_unitario,.45);
  assert.equal(a[2].valor_unitario,null);
  assert.equal(mats[0].preco,100);

  const produto = 'KIT PROMOCIONAL: 3 clareamentos de consultório + 3 clareamentos caseiros grátis';
  const componentes = [
    {nome:'Clareamento de consultório',quantidade_por_kit:3,trecho_nota:'3 clareamentos de consultório',material_id:2,bonificacao:false},
    {nome:'Clareamento caseiro',quantidade_por_kit:3,trecho_nota:'3 clareamentos caseiros grátis',material_id:3,bonificacao:true}
  ];
  const kit = {produto_nota:produto,quantidade:1,unidade_nota:'KIT',valor_unitario:300,
    material_id:0,confianca:'alta',componentes};
  const post = async (itens, linhas) => {
    casos.splice(0,casos.length,...itens);
    await module.exports({method:'POST',body:{clinicaId:'fixture-clinic',textoPdf:'DADOS DOS PRODUTOS - DANFE FICTÍCIA\n'+linhas},headers:{authorization:'Bearer dummy'}},res);
    assert.equal(res.code,200);
    return res.out.itens;
  };
  for(const qtd of [1,2]){
    const resultado = await post([{...kit,quantidade:qtd}], '001  '+produto+'  30000000  000  5102  KIT  '+qtd+',0000  300,00  '+qtd*300+',00');
    assert.deepEqual(Array.from(resultado,x=>x.material_id),[2,3]);
    assert.deepEqual(Array.from(resultado,x=>x.quantidade),[qtd*3,qtd*3]);
    assert.ok(resultado.every(x=>x.valor_unitario===null && x.revisar_quantidade));
    assert.match(resultado[1].observacao,/Bonificação/);
  }
  const ambiguo = await post([{...kit,produto_nota:'KIT CLAREAMENTO PROMOCIONAL'}],
    '002  KIT CLAREAMENTO PROMOCIONAL  30000000  000  5102  KIT  1,0000  300,00  300,00');
  assert.equal(ambiguo.length,1);
  assert.equal(ambiguo[0].quantidade,0);
  assert.equal(ambiguo[0].revisar_quantidade,true);
  const separado={produto_nota:'Clareamento caseiro grátis',quantidade:3,unidade_nota:'UN',valor_unitario:0,material_id:3,confianca:'alta'};
  const duplicado=await post([kit,separado], '001  '+produto+'  KIT  1,0000  300,00\n003  Clareamento caseiro grátis  UN  3,0000  0,00');
  assert.deepEqual(Array.from(duplicado,x=>[x.material_id,x.quantidade]),[[null,0],[3,3]]);
  assert.deepEqual(mats.map(x=>x.preco),[100,120,70]);
});
