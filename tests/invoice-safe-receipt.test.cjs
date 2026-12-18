const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const rw=require('../rw-invoice-review.js');

const mats=[{id:1,nome:'Clareamento de consultório',unid:'unid',custo:151.5},
{id:2,nome:'Clareamento caseiro',unid:'unid',custo:87.2},{id:3,nome:'Resina',unid:'g',custo:3}];
const saldo={1:{atual:7,min:4,compra:10},2:{atual:2,min:3,compra:10},3:{atual:5,min:0,compra:1}};

test('duas caixas de promoção 3+3 viram 6 de cada, sem alterar custos ou fontes',()=>{
  const a=JSON.stringify(mats),b=JSON.stringify(saldo);
  const plan=rw.plan([{id:1,mode:'kit',per:3,qty:2,group:'1'},{id:2,mode:'kit',per:3,qty:2,group:'1'}],mats,saldo,Math.round,()=>true);
  assert.deepEqual(plan.summary.map(x=>[x.before,x.delta,x.after]),[[7,6,13],[2,6,8]]);
  assert.deepEqual(plan.stock[3],saldo[3]);
  assert.equal(JSON.stringify(mats),a);assert.equal(JSON.stringify(saldo),b);
});
test('quantidade ambígua, embalagem fracionária ou unidade incompatível bloqueiam',()=>{
  for(const a of [[2,'kit','', 'unid'],['1.2','kit',3,'unid'],[2,'box',3,'ml'],[2,'box',3,'caixa'],[2,'box','0x3','unid']])
    assert.throws(()=>rw.amount(...a));
  assert.throws(()=>rw.plan([{id:1,mode:'stock',qty:1},{id:3,mode:'box',qty:2,per:3}],mats,saldo,Math.round,()=>true));
  assert.throws(()=>rw.plan([{id:1,mode:'kit',group:'1',qty:1,per:3},{id:1,mode:'kit',group:'1',qty:1,per:3}],mats,saldo,Math.round,()=>true));
});
test('sugestão fiscal exige evidência de cada componente e não atribui preço ao kit',()=>{
  // Load the pure converter with dependencies stubbed. No network or model.
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../api/ler-nota-fiscal.js'),'utf8'),{module,require:()=>({})});
  const convert=module.exports.linhasRevisao, byId=new Map(mats.map(m=>[m.id,m]));
  const desc='KIT: 3 clareamentos de consultório + 3 clareamentos caseiros grátis';
  const row={produto_nota:desc,unidade_nota:'CX',quantidade:2,material_id:0,
    componentes:[{nome:mats[0].nome,quantidade_por_kit:3,trecho_nota:'3 clareamentos de consultório',material_id:1},
    {nome:mats[1].nome,quantidade_por_kit:3,trecho_nota:'3 clareamentos caseiros grátis',material_id:2,bonificacao:true}]};
  const result=convert(row,byId,desc,[row],5);
  assert.equal(result.length,2);
  for(const r of result){
    assert.equal(r.grupo_kit,5);assert.equal(r.kits_nota,2);assert.equal(r.unidades_por_kit,3);
    assert.equal(r.quantidade,6); assert.equal(r.valor_unitario,null);assert.equal(r.revisar_quantidade,true);
  }
  const wrong={...row,produto_nota:'KIT Clareador 3 ml'};
  assert.equal(convert(wrong,byId,wrong.produto_nota,[wrong],5)[0].kit_sem_composicao,true);
});
test('resumo local tem contagens, sem dados de pacientes e sem áreas bloqueadas',()=>{
  const s=rw.pendencias({agenda:[{data:'2026-12-18',nome:'Pessoa fictícia',status:'confirmado'}],vendas:[{status:'orcamento'}],mats,estoque:saldo,hoje:'2026-12-18',status:a=>a.status,financeiro:false});
  assert.deepEqual(s.map(x=>x.count),[1,0]);
  assert.ok(!JSON.stringify(s).includes('fictícia'));
});
