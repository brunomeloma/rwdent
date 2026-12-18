const t=require('node:test');
const a=require('node:assert/strict');
const {restorePlan}=require('../rw-invoice-review');
const mats=[{id:1,nome:'Luva',unid:'unid',preco:71},{id:2,nome:'Resina',unid:'g',preco:13},{id:3,nome:'Antigo',unid:'unid',arquivado:true}];
const stock={1:{atual:7,min:3,compra:10},2:{atual:4.5,min:2,compra:6},3:{atual:3,min:1,compra:4}};
t('restauração prévia preserva itens ausentes e não altera dados de origem',()=>{
 const payload={versao:1,estoque:{1:{atual:2,min:1,compra:5}}};
 const p=restorePlan(payload,mats,stock,()=>false);
 a.deepEqual(p.changed.map(x=>[x.id,x.before.atual,x.after.atual]),[['1',7,2]]);
 a.deepEqual(p.stock[2],stock[2]);a.deepEqual(p.stock[3],stock[3]);a.equal(stock[1].atual,7);a.equal(mats[0].preco,71);
});
t('restauração rejeita arquivados, desconhecidos, nulos, negativos, frações de peças e valores ambíguos',()=>{
 for(const x of [null,{},[{}],{3:{atual:1,min:0,compra:0}},{8:{atual:1,min:0,compra:0}},{1:{atual:1.1,min:0,compra:0}},{1:{atual:-1,min:0,compra:0}},{1:{atual:'1',min:0,compra:0}},{1:{atual:Infinity,min:0,compra:0}},{1:{atual:1,min:0}},{estoque:null}]){
  a.throws(()=>restorePlan(x,mats,stock,()=>false));
 }
 a.equal(restorePlan({2:{atual:1.5,min:0,compra:0}},mats,stock,()=>false).stock[2].atual,1.5);
});
