'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fin = require('../rw-fin-insights.js');
const base = {
 procedures:[{id:1,insumos:10,tempo:60,laboratorio:5},{id:2,insumos:3,tempo:10,laboratorio:0}],
 feeConfig:{debito:5,credito:[2,3]}, costFor:p=>p.id===1?23:4,
 paidFor:s=>Array.isArray(s.pagamentos) ? s.pagamentos.reduce((a,p)=>a+Number(p.valor),0) : Math.max(0,Number(s.total)-Number(s.restante||0)),
 today:'2026-12-18', expenses:[], periodSales:[], allSales:[]
};
const make = (data={})=>({id:20,status:'finalizada',total:90,
 itens:[{procId:1,nome:'Procedimento A',qtd:1,precoUnit:75},{procId:2,nome:'Procedimento B',qtd:1,precoUnit:25}],
 pagamentos:[{valor:50,forma:'debito'}],vencimento:'2026-12-15',...data});
test('preserva centavos da venda e do pagamento; clínica, catálogo e vendas não são modificados',()=>{
 const sale=make();const set={...base,expenses:[{valor:20},{valor:'não informado'}],periodSales:[sale],allSales:[sale]};
 const snapshot=JSON.stringify(set);
 const m=fin.summarize(set);
 assert.equal(JSON.stringify(set),snapshot);
 assert.equal(m.rows.reduce((a,r)=>a+r.billed,0),9000);
 assert.equal(m.rows.reduce((a,r)=>a+r.paid,0),5000);
 assert.equal(m.rows.reduce((a,r)=>a+r.fee,0),250);
 assert.equal(m.rows.reduce((a,r)=>a+r.result,0),2050);
 assert.equal(m.overdue,4000);
 assert.equal(m.expenseRegistered,2000);assert.equal(m.expenseMissing,1);
});
test('crédito já recebido não vira parcela a receber, e títulos vencidos usam o saldo explícito',()=>{
 const portfolio=[
 make({id:1,pagamentos:[{valor:90,forma:'credito',parcelas_cartao:4}]}),
 make({id:2,total:100,pagamentos:[{valor:70,forma:'pix'}],vencimento:'2026-12-18'}),
 make({id:3,total:100,pagamentos:[],vencimento:'2026-12-19'}),
 make({id:4,total:100,pagamentos:[{valor:25,forma:'pix'}],vencimento:'2026-02-31'}),
 make({id:5,status:'orcamento',pagamentos:[]}),
 make({id:6,status:'cancelada',pagamentos:[]}),
 make({id:7,total:100,pagamentos:[{valor:'inválido',forma:'pix'}]})
 ];
 const m=fin.summarize({...base,allSales:portfolio});
 assert.deepEqual(m.receivables.map(x=>x.id),['2','3','4']);
 assert.deepEqual([m.dueToday,m.upcoming,m.undated,m.outstanding,m.unknownOpen],[3000,10000,7500,20500,1]);
});
test('taxa sem configuração e custo sem vínculo não se tornam zero nem lucro',()=>{
 const sale=make({itens:[{nome:'Avulso',qtd:1,precoUnit:90}],pagamentos:[{valor:50,forma:'credito',parcelas_cartao:5}]});
 const m=fin.summarize({...base,periodSales:[sale]});
 assert.equal(m.feeKnownSales,0);assert.equal(m.feeUnknownSales,1);
 assert.equal(m.rows[0].costMissing,1);assert.equal(m.rows[0].result,null);
});
test('venda legada não ganha taxa ou resultado baseado numa data de liquidação inventada',()=>{
 const m=fin.summarize({...base,periodSales:[make({pagamentos:undefined,restante:40})]});
 assert.equal(m.received,5000);assert.equal(m.legacyReceipts,1);assert.equal(m.feeUnknownSales,1);
 assert.ok(m.rows.every(r=>r.result===null));
});
test('preço unitário ausente não gera rateio ou custo fictício',()=>{
 const m=fin.summarize({...base,periodSales:[make({itens:[{nome:'Sem item',qtd:1,precoUnit:null}]})]});
 assert.equal(m.received,5000);assert.equal(m.invalidLineSales,1);assert.equal(m.rows.length,0);
});
test('a tela não interpola nome de paciente, e textos do catálogo são escapados',()=>{
 const sale=make({pacienteNome:'PACIENTE_SIGILO',itens:[{procId:1,nome:'<img alt="teste">',qtd:1,precoUnit:90}]});
 const el={innerHTML:''};
 fin.render(el,{...base,periodSales:[sale],allSales:[sale]},'<mês>');
 assert.match(el.innerHTML,/&lt;img alt=&quot;teste&quot;&gt;/);
 assert.match(el.innerHTML,/&lt;mês&gt;/);
 assert.doesNotMatch(el.innerHTML,/PACIENTE_SIGILO|<img\b/);
});
