'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.resolve(__dirname,'../app.js'),'utf8');
const start=app.indexOf('let _saveLock = null;'), end=app.indexOf('// ── Helpers de cálculo',start);
const fin=app.slice(start,end);
const startReceipt=app.indexOf('function _rwFinReceiptMoney('),endReceipt=app.indexOf('function gerarRecibo(vendaId)',startReceipt);
const receipt=app.slice(startReceipt,endReceipt);
const rev='2026-12-18T12:00:00.000Z';
const base={id:10,clinica_id:'fixture-a',updated_at:rev,procs:'[{"id":5,"precoFinal":987.65}]',mats:'[{"id":5,"custo":2}]',estoque:'{"5":{"atual":10}}',vendas:'[]',despesas:'[]',cfg:'{}',combos:'[]',taxas_cfg:'{"debito":5}',desc_cfg:'{}',proc_insumos:'{"5":[{"matId":5,"qtd":2}]}'};
function makeDB(row=structuredClone(base)){
 const state={rows:Array.isArray(row)?row:row?[row]:[],updates:[],loss:false};
 return {state, from(name){
  assert.equal(name,'financeiro_config');
  let op='read', patch=null,filters=[],limit=Infinity;
  const q={
   select(){return q},eq(k,v){filters.push(r=>String(r[k])===String(v));return q},is(k,v){filters.push(r=>r[k]===v);return q},
   limit(n){limit=n;return q},update(value){op='update';patch=value;return q},
   upsert([value],opts){assert.deepEqual({...opts},{onConflict:'clinica_id',ignoreDuplicates:true});op='insert';patch=value;return q},
   then(resolve,reject){return Promise.resolve().then(()=>{
    let out=state.rows.filter(r=>filters.every(f=>f(r))).slice(0,limit);
    if(op==='update'){
      if(out.length) state.updates.push(structuredClone(patch));
      for(const r of out)Object.assign(r,structuredClone(patch));
      if(state.loss&&out.length){state.loss=false;return {error:{message:'transport lost'},data:null};}
    }
    if(op==='insert'){
      out=state.rows.some(r=>r.clinica_id===patch.clinica_id)?[]:[{...structuredClone(patch),id:state.rows.length+1}];
      state.rows.push(...out);if(out.length)state.updates.push(structuredClone(patch));
    }
    return {data:structuredClone(out),error:null};
   }).then(resolve,reject)}
  };return q
 }};
}
function session(db,cid='fixture-a',uid='fixture-owner'){
 const c=vm.createContext({
   clinicaId:cid,currentUser:{id:uid},_financeiroCarregado:false,
   procs:[],mats:[],vendas:[],despesas:[],combos:[],pagPac:[],estoque:{},procInsumos:{},cfg:{},taxasCfg:{},descCfg:{},
   DEFAULT_PROCS_FIN:[{id:99,precoFinal:432.10}],DEFAULT_MATS_FIN:[],DEFAULT_COMBOS_FIN:[],DEFAULT_PROC_INSUMOS_DATA:{},
   nextProcId:0,nextMatId:0,nextVendaId:0,nextComboId:0,nextDespesaId:0,_isRhaizaClinic:false,
   recalcularInsumos:()=>{},injetarNovosMatsOrto:()=>{},showToast:()=>{},_sb:db
 });
 vm.runInContext(fin+'\n'+receipt,c);
 return c;
}
test('duas sessões: operação atrasada não reenvia catálogo, receitas, taxa ou estoque de outra sessão',async()=>{
 const db=makeDB(), a=session(db),b=session(db);await Promise.all([a.loadFinanceiro(),b.loadFinanceiro()]);
 a.estoque['5'].atual=13;
 b.vendas.push({id:1,total:112});
 const outcomes=await Promise.all([a.saveFinanceiro(),b.saveFinanceiro()]);
 assert.equal(outcomes.filter(x=>x===null).length,1);
 assert.equal(outcomes.filter(x=>x?.message).length,1);
 assert.deepEqual(Object.keys(db.state.updates[0]).sort(),['estoque','updated_at']);
 assert.equal(db.state.rows[0].estoque,'{"5":{"atual":13}}');
 assert.equal(db.state.rows[0].procs,base.procs);assert.equal(db.state.rows[0].proc_insumos,base.proc_insumos);
 assert.equal(b._financeiroCarregado,false);assert.equal(db.state.rows[0].vendas,base.vendas);
 const stale=await b.saveFinanceiro();assert.ok(stale.message);
 await b.loadFinanceiro();assert.equal(b.vendas.length,0);assert.equal(b.estoque['5'].atual,13);
 b.vendas.push({id:1,total:112});
 await b.saveFinanceiro();assert.equal(db.state.rows[0].estoque,'{"5":{"atual":13}}');
 assert.deepEqual(Object.keys(db.state.updates[1]).sort(),['updated_at','vendas']);
});
test('NF: revisão avançada só se cópia inteira local já for a confirmada; nunca rebase revisão stale',async()=>{
 const db=makeDB(),a=session(db);await a.loadFinanceiro();
 const future='2026-12-18T12:00:01.000Z';
 assert.equal(a._rwFinCanStockRevision('fixture-a','fixture-owner',10,rev),true);
 db.state.rows[0].estoque='{"5":{"atual":19}}';db.state.rows[0].updated_at=future;
 const confirmed={'5':{atual:19}};
 assert.equal(a._rwFinAcceptStockRevision('fixture-a','fixture-owner',10,rev,future,confirmed),true);
 a.estoque=confirmed;a.vendas.push({id:1});
 await a.saveFinanceiro();assert.equal(db.state.rows[0].estoque,'{"5":{"atual":19}}');
 const b=session(db);await b.loadFinanceiro();
 assert.equal(b._rwFinCanStockRevision('fixture-a','fixture-owner',10,rev),false);
 assert.equal(b._rwFinAcceptStockRevision('fixture-a','fixture-owner',10,rev,future,confirmed),false);
 assert.equal(b._financeiroCarregado,false);
});
test('esperas concorrentes não avançam snapshot pendente; resposta perdida requer recarregar',async()=>{
 const db=makeDB(),a=session(db);await a.loadFinanceiro();
 a.vendas.push({id:1});
 const first=a.saveFinanceiro();
 a.vendas.push({id:2});
 const next=await Promise.all([first,a.saveFinanceiro(),a.saveFinanceiro()]);
 assert.equal(next.filter(x=>x===null).length,1);assert.equal(db.state.updates.length,1);
 assert.deepEqual(JSON.parse(db.state.rows[0].vendas),[{id:1}]);
 await a.loadFinanceiro();
 db.state.loss=true;a.vendas.push({id:3});assert.ok((await a.saveFinanceiro()).message);
 assert.equal(a._financeiroCarregado,false);assert.ok((await a.saveFinanceiro()).message);assert.equal(db.state.updates.length,2);
 await a.loadFinanceiro();assert.equal(a.vendas.length,2);assert.equal(a.vendas[1].id,3);
});
test('registro existente com revisão NULL atualiza por IS NULL; duplicata nunca aplica padrões',async()=>{
 const db=makeDB({...base,updated_at:null}),a=session(db),b=session(db);
 await Promise.all([a.loadFinanceiro(),b.loadFinanceiro()]);
 a.vendas.push({id:1});b.estoque['5'].atual=23;
 const writes=await Promise.all([a.saveFinanceiro(),b.saveFinanceiro()]);
 assert.equal(writes.filter(x=>x===null).length,1);assert.equal(db.state.rows[0].procs,base.procs);
 const dup=makeDB([{...base},{...base,id:11}]),c=session(dup);await c.loadFinanceiro();
 assert.equal(c._financeiroCarregado,false);assert.equal(dup.state.updates.length,0);
});
test('inicialização simultânea usa uma linha e não sobrescreve a vencedora',async()=>{
 const db=makeDB(null),a=session(db),b=session(db);
 await Promise.all([a.loadFinanceiro(),b.loadFinanceiro()]);
 assert.equal(db.state.rows.length,1);assert.equal(db.state.updates.length,1);
 assert.equal([a,b].filter(x=>x._financeiroCarregado).length,1);
});
test('recibo usa preço contratado, recebimento registrado e meio salvo; não conta total como pago',()=>{
 const a=session(makeDB()),v={itens:[{precoUnit:120,preco:3},{preco:63.95},{precoUnit:0}],total:223,desconto:5,pagamentos:[{valor:35,forma:'credito',parcelas_cartao:2},{valor:12,forma:'pix'}]};
 const out=a._rwFinReceiptView(v);assert.equal(out.total,223);assert.equal(out.received,47);assert.equal(out.rows[0].unit,120);
 assert.equal(out.rows[1].unit,63.95);assert.equal(out.rows[2].unit,0);assert.equal(out.entries[0].forma,'Cartão de crédito em 2x');
 const legacy=a._rwFinReceiptView({total:999,itens:[{}],pagamento:'pix'});
 assert.equal(legacy.received,null);assert.equal(legacy.rows[0].unit,null);assert.equal(legacy.entries.length,0);
});
