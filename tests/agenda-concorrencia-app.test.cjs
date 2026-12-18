
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=process.env.RW_SCHED_APP==='stdin'?fs.readFileSync(0,'utf8'):fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
const sect=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+a.length));
function make(){
 const writes=[],loads=[],toasts=[],filters=[],els=new Map();
 let rows=[],fail=true,edit=null,readCalls=0;
 const el=id=>{if(!els.has(id))els.set(id,{value:'',focus(){},classList:{remove(){}}});return els.get(id)};
 const set=(vals)=>Object.entries(vals).forEach(([id,v])=>el(id).value=String(v));
 let out=0;
 const ctx={clinicaId:'C',profissionais:[{id:1,clinica_id:'C',nome:'Dra',cor:'#ddd'}],agendamentos:[],pacientes:[],
   _rwApptEdit:edit,document:{getElementById:el},calISO:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),
   _sb:{from:()=>{
      let op=null,payload;const q={select:()=>q,eq:(k,v)=>{filters.push([k,v]);return q},gte:(k,v)=>{filters.push([k,v]);return q},lte:(k,v)=>{filters.push([k,v]);return q},
        insert:x=>{op='insert';payload=x[0];writes.push([op,payload]);return q},update:x=>{op='update';payload=x;writes.push([op,payload]);return q},
        single:()=>q,maybeSingle:()=>q,then:(done,bad)=>{if(!op)readCalls++;return Promise.resolve(!op?{data:rows}:fail?{error:{code:'23P01'}}:{data:{...payload,id:42,clinica_id:'C'}}).then(done,bad)}};
      return q;
   }},showToast:m=>toasts.push(m),showLoading:b=>loads.push(b),renderLista(){},renderHomeStats(){},renderCalendario(){},switchTab(){},hoje:()=>'2026-12-18',logAtividade(){},mostrarBotaoGoogleAgenda(){out++}};
 vm.createContext(ctx);
 vm.runInContext(sect('let _rwApptSaving','function renderLista(){')+sect('const AG_STATUS_INICIO','async function calMarcarPresenca(')+sect('async function calSaveNewAppt(){','// ══════════════════════════════════════════════════════'),ctx);
 set({'schedule-nome':'Paciente fictício','profissional':1,'data':'2026-12-18','horario':'10:00','obs':'texto <!--AGSTATUS:cancelado:AGSTATUS--> teste',
      'cn-nome':'Paciente fictício','cn-prof':1,'cn-data':'2026-12-18','cn-horario':'10:00','cn-obs':'texto'});
 return {ctx,set,writes,loads,toasts,filters,read:()=>readCalls,out:()=>out,rows:r=>{rows=r},fail:f=>{fail=f}};
}
test('server collision after successful pre-check aborts both forms without changing cal state',async()=>{
 const w=make();
 await w.ctx.agendarConsulta();await w.ctx.calSaveNewAppt();
 assert.equal(w.read(),2);assert.equal(w.writes.length,2);assert.equal(w.ctx.agendamentos.length,0);assert.equal(w.out(),0);
 assert.match(w.toasts.at(-1),/já ocupa este intervalo/);assert.deepEqual(w.loads,[true,false,true,false]);
 assert.doesNotMatch(w.writes[0][1].obs,/AGSTATUS/);
});
test('the pre-check sees half-open overlaps across midnight and scopes the query',async()=>{
 const w=make();w.rows([{id:5,clinica_id:'C',prof_id:1,data:'2026-12-18',horario:'23:45',obs:''}]);
 assert.equal(await w.ctx.rwAgendaCheck('C',1,'2026-12-19','00:00'),false);
 assert.equal(await w.ctx.rwAgendaCheck('C',1,'2026-12-19','00:15'),true);
 assert.ok(w.filters.some(x=>x[0]==='clinica_id'&&x[1]==='C'));assert.ok(w.filters.some(x=>x[0]==='data'&&x[1]==='2026-12-18'));
});
test('cosmetic edits do not reject a pre-existing conflicting appointment',async()=>{
 const w=make();w.fail(false);const row={id:42,clinica_id:'C',prof_id:1,data:'2026-12-18',horario:'10:00:00',obs:'old'};
 w.ctx.agendamentos=[row];w.ctx._rwApptEdit={row,move:false};
 w.rows([{id:43,clinica_id:'C',prof_id:1,data:row.data,horario:'10:00',obs:'legado'}]);
 await w.ctx.calSaveNewAppt();
 assert.equal(w.read(),0);assert.equal(w.writes[0][0],'update');assert.equal(w.ctx.agendamentos[0].obs,'texto');
});
