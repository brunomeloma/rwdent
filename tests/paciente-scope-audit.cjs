'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const source=require('node:fs').readFileSync('app.js','utf8');
const groups={
 'async function histSalvar(p':['let _rwHistSaving=false;','function histRenderLista(pacId)'],
 'async function histSalvarEIrOdonto':['async function histSalvarEIrOdonto(pacId)','async function histCarregar(pacId)'],
 'async function pacRemoverProc':['async function _rwRemoverAtendimentoSemAssinatura','// ── ODONTOGRAMA: FACES'],
 'async function galeriaCarregar':['let _rwGaleriaLoad=0','function galeriaFiltrar(cat, btn)']
};
const pick=(...names)=>names.map(n=>{const [a,b]=groups[n],i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i);return source.slice(i,j)}).join('\n');
async function main(){
 let writes=[],reject=false,release;
 const c=vm.createContext({currentUser:{id:'u1'},clinicaId:'c1',selectedPatientId:1,Date,document:{getElementById(id){return {'hist-data':{value:'2026-12-18'},'hist-proc':{value:'Restauração teste'}}[id]}},hoje:()=> '2026-12-18',profissionais:[],histDentesProc:{16:[{cond:'restaurado',qtd:2}],17:[{cond:'carie',qtd:1}]},showToast(){},showLoading(){},pacCarregarProcs:async()=>{},histLimpar(){},histRenderLista(){},renderPatientDetail(){writes.push('navigate')},_sb:{from(table){return{insert(rows){writes.push({table,rows});return this},select(){return this},single(){return new Promise(r=>release=()=>r(reject?{error:{message:'fixture'}}:{data:{id:3}}))}}}}});
 vm.runInContext(pick('async function histSalvar(p','async function histSalvarEIrOdonto'),c);
 let p=c.histSalvarEIrOdonto(1);
 assert.equal(await c.histSalvar(1),false);release();await p;
 assert.deepEqual(writes.map(x=>x.table??x),['atendimentos_odonto','navigate']);assert.deepEqual(JSON.parse(writes[0].rows[0].dentes_tratados).map(d=>d.condicao),['restaurado:2','carie:1']);
 reject=true;writes.length=0;p=c.histSalvarEIrOdonto(1);release();await p;assert.deepEqual(writes.map(x=>x.table??x),['atendimentos_odonto']);
 assert.equal(await c.histSalvar(2),false);console.log('OK: histórico apenas evento; clique duplo, falha sem navegação, escopo paciente');
 let ops=[],raw='{"paciente":"traço"}',removed=true;
 Object.assign(c,{_sb:{from(){let op='select';return {select(){return this},eq(k,v){ops.push([op,k,v]);return this},is(k,v){ops.push([op,k,v]);return this},delete(){op='delete';return this},async single(){return op==='select'?{data:{id:1,assinaturas:raw}}:removed?{data:{id:1}}:{error:{message:'alterado'}}}}}}});
 vm.runInContext(pick('async function pacRemoverProc'),c);
 assert.equal(await c._rwRemoverAtendimentoSemAssinatura(1,1),false);assert(!ops.some(o=>o[0]==='delete'));
 raw='corrompido';assert.equal(await c._rwRemoverAtendimentoSemAssinatura(1,1),false);
 raw=null;removed=false;assert.equal(await c._rwRemoverAtendimentoSemAssinatura(1,1),false);
 assert(ops.some(o=>o[0]==='delete'&&o[1]==='assinaturas'&&o[2]===null));assert(ops.some(o=>o[0]==='delete'&&o[1]==='clinica_id'&&o[2]==='c1'));
 removed=true;assert.equal(await c._rwRemoverAtendimentoSemAssinatura(1,1),true);console.log('OK: assinatura legada/malformada preservada e exclusão condicionada a assinatura ainda ausente');
 let resolveList,signCalls=0,grid={innerHTML:''},g=vm.createContext({clinicaId:'c1',currentUser:{id:'u1'},selectedPatientId:1,_galeriaPacId:0,_galeriaFotos:[],_galeriaFiltro:'todos',URL,Date,document:{getElementById:id=>id==='galeria-grid'?grid:{style:{display:''}}},GALERIA_BUCKET:'galeria',galeriaLbClose(){},escapeHtml:x=>x,_sb:{storage:{from(){return {list:()=>new Promise(r=>resolveList=r),createSignedUrls(){signCalls++;return {data:[]}}}}}}});
 vm.runInContext(pick('async function galeriaCarregar'),g);
 p=g.galeriaCarregar(1);g.selectedPatientId=2;resolveList({data:[{name:'foto__1.jpg'}]});await p;assert.equal(signCalls,0);
 assert.equal(g._rwGaleriaHTTPS('javascript:alert(1)'),'');console.log('OK: resposta de galeria antiga não solicita URLs após troca de paciente; valida URL HTTPS');
}
main().catch(e=>{console.error(e);process.exitCode=1});
