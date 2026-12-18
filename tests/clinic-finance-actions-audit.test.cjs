'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const read=require('node:fs').readFileSync;
const app=read(require('node:path').join(__dirname,'../app.js'),'utf8');
const prefixes=['_rwFinSaleAction','_rwFinRestoreSale','_rwFinStockSnapshotOK','finalizarVendaSalva','_finalizarVendaSalvaGuarded','cancelarVenda','_cancelarVendaGuarded','devolverEstoqueVenda','_devolverEstoqueVendaGuarded','excluirVenda','_excluirVendaGuarded','pagPacSetVenc','_pagPacSetVencGuarded','pagPacAddPag','_pagPacAddPagGuarded','pagPacDelPag','_pagPacDelPagGuarded','pagPacDelVenda','_pagPacDelVendaGuarded','vrFinalizar','_vrFinalizar','vrFinalizarMobile','_vrFinalizarMobile','pacFinalizarItensSelecionados','_pacFinalizarItensSelecionados','pacOdontoAddOrc','pacOdontoSelecionarProc','pacOdontoSalvarOrc','_pacOdontoSalvarOrcGuarded','salvarEdicaoVenda','_salvarEdicaoVendaGuarded'];
const extract=n=>app.match(new RegExp('^(?:async )?function '+n+'\\([^\\n]*\\)\\{[\\s\\S]*?^\\}', 'm'))[0];
const decr=(a,b)=>Math.max(0,Math.round((a-b)*1e4)/1e4);
function create(vendas=[],fail=false){
 const state={level:10,history:0,saves:0,fail,result:'',loading:false};
 const fields=new Map();
 const noop=()=>{};
 const c={console,vendas,nextVendaId:100,pacientes:[{id:1,nome:'Paciente Teste'}],profissionais:[{id:1,nome:'Teste'}],pacPlanoList:[],clinicaId:'CLINICA-FIXTURE',
    _orcamentosFinalizando:new Set(),_financeiroCarregado:true,_vrFechando:false,vrCarrinho:[],vrPagamento:'credito',vrPagamentoMobile:'credito',
    fmtBRL:String,hoje:()=> '2026-12-18',showToast:x=>{state.result=x},showLoading:x=>{state.loading=x},confirm:()=>true,
    renderVendas:noop,renderEstoque:noop,vrRenderCarrinho:noop,vrRenderCarrinhoMobile:noop,vrCalcTotal:noop,vrCalcTotalMobile:noop,vrFiltrar:noop,pagPacRender:noop,logAtividade:noop,
    orcSemPrecoUnit:it=>it.precoUnit==null,orcTotalOriginalDivergente:()=>false,taxaMaquininha:()=>5,
    brutoComTaxa:(a,b)=>+(a/(1-b/100)).toFixed(2), vrCalcTaxaAmt: (a,f)=>f==='credito'?+(a/0.95-a).toFixed(2):0,
    computeConsumo:()=>[{matId:5,qtd:2}],
    aplicarBaixaEstoque:xs=>xs.map(x=>{const before=state.level;state.level=decr(state.level,x.qtd);return {...x,qtd:before-state.level}}),
    devolverEstoque:xs=>xs.forEach(x=>{state.level+=x.qtd}),
    document:{getElementById:id=>fields.get(id)||null}, Date,
    _sb:{from:()=>({insert:async()=>{state.history++;return {error:null}},update:()=>({eq(){return this;}})})},
    saveFinanceiro:async()=>{state.saves++;await Promise.resolve();return state.fail?{message:'erro fixture'}:null}
 };
 vm.createContext(c);
 vm.runInContext('const _rwFinSalesBusy=new Set(); const _rwOdontoQuoteBusy=new Set();\n'+prefixes.map(extract).join('\n'),c);
 return {c,state,fields,set:(id,value)=>fields.set(id,{value})};
}
const venda={id:1,pacienteId:'1',status:'finalizada',total:100,itens:[{procId:5,qtd:1,precoUnit:100}],consumo:[{matId:5,qtd:2}],
 pagamentos:[{id:9,valor:20,forma:'pix'}]};
test('quick desktop e mobile não gravam atendimento quando falha; o retry único preserva valor fixo, desconto, taxa, entrada e estoque',async()=>{
 for(const isMobile of [false,true]){
  const {c,state,set}=create([],true),suffix=isMobile?'-m':'',action=isMobile?'vrFinalizarMobile':'vrFinalizar';
  c.vrCarrinho=[{procId:5,qtd:1,preco:120,nome:'Preço fixo'}];set('vr-paciente'+suffix,'1');set('vr-prof'+suffix,'1');set('vr-desc-tipo'+suffix,'pct');set('vr-desc-val'+suffix,'5');set('vr-parcelas'+suffix,'2');set('vr-entrada'+suffix,'40');
  await Promise.all([c[action](),c[action]()]);
  assert.equal(state.saves,1);assert.equal(state.history,0);assert.equal(state.level,10);assert.equal(c.vendas.length,0);assert.equal(c.vrCarrinho[0].preco,120);
  state.fail=false;await Promise.all([c[action](),c[action]()]);
  assert.equal(state.saves,2);assert.equal(state.history,1);assert.equal(state.level,8);assert.equal(c.vendas.length,1);
  const v=c.vendas[0];assert.deepEqual([v.itens[0].precoUnit,v.desconto,v.total,v.pagamentos[0].valor,v.restante,v.parcelas],[120,6,120,40,80,2]);
 }
});
test('cancelamento não inventa devolução e é reversível em caso de falha',async()=>{
 const old={...venda,consumo:undefined},empty={...venda,id:2,consumo:[]};
 const {c,state}=create([old,empty],true);
 await c.cancelarVenda(1);assert.equal(state.saves,0);assert.equal(state.level,10);assert.equal(old.status,'finalizada');
 await Promise.all([c.cancelarVenda(2),c.cancelarVenda(2)]);assert.equal(state.saves,1);assert.equal(state.level,10);assert.equal(empty.status,'finalizada');
 state.fail=false;await c.cancelarVenda(2);assert.equal(empty.status,'cancelada');assert.equal(state.level,10);assert.equal(empty.estoqueDevolvido,true);
});
test('cancelamento com snapshot usa somente a baixa original, falhando sem sobras no estoque',async()=>{
 const item=structuredClone(venda),{c,state}=create([item],true);
 await c.cancelarVenda(1);assert.equal(state.level,10);assert.equal(item.status,'finalizada');assert.equal(item.estoqueDevolvido,undefined);
 state.fail=false;await c.cancelarVenda(1);assert.equal(state.level,12);assert.equal(item.status,'cancelada');
 await c.devolverEstoqueVenda(1);assert.equal(state.level,12);assert.equal(state.saves,2);
});
test('finalização na lista restaura status, pagamento e baixa se o banco recusar',async()=>{
 const item={...structuredClone(venda),status:'orcamento',formaPagamento:'credito2',pagamentos:[]};
 delete item.consumo;
 const {c,state}=create([item],true);const orig=JSON.stringify(item);
 await Promise.all([c.finalizarVendaSalva(1),c.finalizarVendaSalva(1)]);
 assert.equal(state.level,10);assert.equal(state.saves,1);assert.equal(JSON.stringify(item),orig);
 state.fail=false;await c.finalizarVendaSalva(1);assert.equal(item.status,'finalizada');assert.equal(item.total,105.26);assert.equal(item.itens[0].precoUnit,100);assert.equal(state.level,8);
});
test('recebimento: falha reverte vencimento, inclusão e exclusão; clique duplo só gera um pagamento',async()=>{
 const item=structuredClone(venda),{c,state,set}=create([item],true);
 set('fpp-valor-1','15');set('fpp-forma-1','pix');set('fpp-data-1','2026-12-18');
 await c.pagPacSetVenc(1,'2026-12-20',1);assert.equal(item.vencimento,undefined);
 await c.pagPacAddPag(1,1);assert.equal(item.pagamentos.length,1);
 await c.pagPacDelPag(1,9,1);assert.equal(item.pagamentos.length,1);
 await c.pagPacDelVenda(1,1);assert.equal(c.vendas.length,1);assert.equal(state.saves,3);
 state.fail=false;
 await Promise.all([c.pagPacAddPag(1,1),c.pagPacAddPag(1,1)]);assert.equal(state.saves,4);assert.equal(item.pagamentos.length,2);assert.equal(item.pagamentos[1].valor,15);
 await c.pagPacAddPag(1,2);assert.equal(state.saves,4);
});

test('parcial: erro financeiro não grava plano nem atendimento; restaura venda, seleção e baixa; na repetição única saldo correto',async()=>{
 const item={...structuredClone(venda),status:'orcamento',total:180,subtotal:200,desconto:20,pagamentos:[],itens:[{procId:5,qtd:1,precoUnit:120,nome:'Fixado',planoId:10},{procId:6,qtd:1,precoUnit:80,nome:'Mantido',planoId:11}],planoIds:[10,11]};
 const {c,state,set}=create([item],true);
 const order=[];c._orcGetSel=()=>c._orcSel[1];c._orcGetDesc=()=>c._orcDesc[1];
 c._orcSel={1:new Set([0])};c._orcDesc={1:{original:true,guardado:20}};
 c._orcCalcTotais=()=>({subtotalSel:120,descAmt:12,total:108});set('venda-prof-1','1');set('orc-entrada-1','30');
 c.pacPlanoList=[{id:10,status:'aprovado'},{id:11,status:'aprovado'}];c.pacProcsList=[];
 c.selectedPatientId=1;c.pacRenderOrcamentos=()=>{};c.renderPatientDetail=()=>{};c.setTimeout=()=>{};
 c._sb={from:(t)=>t==='plano_tratamento'?{update:()=>({eq(){return this},select(){return this},maybeSingle:async()=>{order.push('plano');return {data:{id:10}}}})}:{insert:()=>({select(){return this},single:async()=>{order.push('atendimento');return {data:{id:20}}}})}};
 const actualSave=c.saveFinanceiro;c.saveFinanceiro=async()=>{order.push('financeiro');return actualSave()};
 const orig=JSON.stringify(item);await Promise.all([c.pacFinalizarItensSelecionados(1,1),c.pacFinalizarItensSelecionados(1,1)]);
 assert.deepEqual(order,['financeiro']);assert.equal(state.level,10);assert.equal(JSON.stringify(item),orig);assert.equal(c.vendas.length,1);assert.equal(c._orcSel[1].has(0),true);
 state.fail=false;await Promise.all([c.pacFinalizarItensSelecionados(1,1),c.pacFinalizarItensSelecionados(1,1)]);
 assert.deepEqual(order,['financeiro','financeiro','plano','atendimento']);assert.equal(state.level,8);assert.equal(c.vendas.length,2);
 assert.deepEqual([c.vendas[1].itens[0].precoUnit,c.vendas[1].total,c.vendas[1].pagamentos[0].valor,item.itens[0].precoUnit,item.total],[120,108,30,80,72]);
 assert.deepEqual(c.pacPlanoList.map(x=>x.status),['realizado','aprovado']);
});
test('odontograma exige seleção exata, não aceita texto por substring; orçamento duplo só grava uma vez',async()=>{
 const {c,state,set}=create([],true);c.selectedPatientId=1;c._pacOdontoOrcPacId=1;c.pacOdontoOrcSelProc=null;c.pacOdontoOrcList=[];
 c.procs=[{id:5,nome:'Restauração',precoFinal:120}];c.getTipoCobranca=()=> 'por_dente';c.dentesParaProcedimento=()=>[16];
 c.pacOdontoFiltrarProcs=()=>{};c.pacOdontoRenderOrcLista=()=>{};c.PROC_IDS_RECOLAGEM=new Set();
 set('pac-odonto-orc-search','resta');
 c.pacOdontoAddOrc();assert.equal(c.pacOdontoOrcList.length,0);
 c.pacOdontoSelecionarProc(5);c.pacOdontoAddOrc();
 assert.equal(c.pacOdontoOrcList[0].precoUnit,120);
 await Promise.all([c.pacOdontoSalvarOrc(),c.pacOdontoSalvarOrc()]);
 assert.equal(state.saves,1);assert.equal(c.vendas.length,0);assert.equal(c.pacOdontoOrcList.length,1);
 state.fail=false;
 await Promise.all([c.pacOdontoSalvarOrc(),c.pacOdontoSalvarOrc()]);
 assert.equal(state.saves,2);assert.equal(c.vendas.length,1);assert.equal(c.vendas[0].itens[0].dente,'16');assert.equal(c.vendas[0].total,120);
});

test('edição de metadados preserva itens, vínculos, pagamentos, total e estoque byte a byte',async()=>{
 const item={...structuredClone(venda),subtotal:101.27,total:107.41,desconto:3.79,formaPagamento:'credito2',taxaAplicada:6.14,planoIds:[4],
  itens:[{procId:5,nome:'Restauração',precoUnit:101.27,qtd:1,dente:'16',faces:'Oclusal',planoId:4}],data:'2026-12-17T13:00:00Z'};
 const {c,state,set}=create([item],true);c.currentUser={id:'titular-fixture'};c.closeModal=()=>{};c._editVendaId=1;c._editVendaScope={clinicaId:c.clinicaId,userId:c.currentUser.id};
 set('ev-paciente','Nome corrigido');set('ev-data','2026-12-18');set('ev-obs','Observação');set('ev-prof','1');set('ev-desconto','9999');
 const safeFields=['itens','subtotal','total','desconto','formaPagamento','taxaAplicada','planoIds','consumo','pagamentos'];
 const keep=()=>JSON.stringify(safeFields.map(field=>item[field]));
 const before=keep(), entire=JSON.stringify(item);
 await c.salvarEdicaoVenda();assert.equal(JSON.stringify(item),entire);assert.equal(state.level,10);
 state.fail=false;await Promise.all([c.salvarEdicaoVenda(),c.salvarEdicaoVenda()]);
 assert.equal(state.saves,2);assert.equal(item.pacienteNome,'Nome corrigido');assert.equal(keep(),before);
 c.currentUser={id:'outro'};await c.salvarEdicaoVenda();assert.equal(state.saves,2);
});
