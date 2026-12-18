
'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=process.env.RW_AUDIT_SOURCE==='stdin'?fs.readFileSync(0,'utf8'):fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+a.length));
function make(){
 const states=[],queries=[],notes=[];
 let res={data:[]};
 const ctx={clinicaId:'A',agendamentos:[],_sb:{from:(table)=>{const q={select:()=>q,eq:(k,v)=>{queries.push([k,v]);return q},gte:(k,v)=>q,lte:(k,v)=>q,update:v=>q,maybeSingle:async()=>res,then:(ok,bad)=>Promise.resolve(res).then(ok,bad)};queries.push(table);return q}},
   calISO:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),
   clinicaData:{nome_cli:'Clínica Teste'},showToast:t=>notes.push(t),showLoading:b=>states.push(b),
   document:{getElementById:()=>({classList:{remove:()=>{}}})},renderCalendario(){},renderLista(){},renderHomeStats(){},leOfertarVaga(){}};
 vm.createContext(ctx);
 vm.runInContext(slice('let _rwApptSaving','async function agendarConsulta(){')+
   slice('const AG_STATUS_INICIO','// ══════════════════════════════════════════════════════\n// LISTA DE ESPERA')+
   slice('function rwAgendaPhone(','function rwAgendaWhatsApp(')+slice('function buildGoogleCalendarUrl(','function abrirGoogleAgenda('),ctx);
 return {ctx,queries,notes,states,set:r=>res=r};
}
test('conflicts include seconds/overlap and honor cancelled or remarcado records',async()=>{
 const {ctx,set,notes,queries}=make();
 const ap={id:1,clinica_id:'A',prof_id:2,data:'2026-12-18',horario:'09:00:00',duracao:45,obs:''};
 set({data:[ap]});a.equal(await ctx.rwAgendaCheck('A',2,ap.data,'09:30'),false);
 a.equal(await ctx.rwAgendaCheck('A',2,ap.data,'09:45'),true);
 a.equal(await ctx.rwAgendaCheck('A',2,ap.data,'09:00',30,1),true);
 ap.obs=ctx.agBuildObs('Anotação original','cancelado');a.equal(await ctx.rwAgendaCheck('A',2,ap.data,'09:00'),true);
 set({error:{message:'offline'}});a.equal(await ctx.rwAgendaCheck('A',2,ap.data,'09:30'),false);
 a.match(notes.at(-1),/Nada foi salvo/);a.ok(queries.some(q=>Array.isArray(q)&&q[0]==='clinica_id'&&q[1]==='A'));
});
test('confirmation fails closed for no returned row, foreign clinic or cancelled appointment',async()=>{
 const {ctx,set,queries,states}=make(); const row={id:1,clinica_id:'A',nome:'Teste',obs:'nota'};
 ctx.agendamentos=[row,{id:2,clinica_id:'B',obs:'outro'}];set({data:null});
 await ctx.calMarcarPresenca(1,'confirmado');a.equal(row.obs,'nota');a.deepEqual(states,[true,false]);
 const n=queries.length;await ctx.calMarcarPresenca(2,'confirmado');a.equal(queries.length,n);
 set({data:{id:1}});await ctx.calMarcarPresenca(1,'confirmado');a.equal(ctx.agGetStatus(row),'confirmado');
 row.obs=ctx.agBuildObs('nota','cancelado');await ctx.calMarcarPresenca(1,'confirmado');a.equal(ctx.agGetStatus(row),'cancelado');
});
test('date/time validation, cross-midnight calendar export and correct DDD 55',()=>{
 const {ctx}=make();
 a.equal(ctx.rwAgendaDate('2026-02-30'),false);a.equal(ctx.rwAgendaDate('2028-02-29'),true);
 a.equal(ctx.rwAgendaMinute('24:00'),null);a.equal(ctx.rwAgendaMinute('09:30:00'),570);
 a.equal(ctx.rwAgendaPhone('(55) 99111-2222'),'5555991112222');a.equal(ctx.rwAgendaPhone('999'), '');
 const url=decodeURIComponent(ctx.buildGoogleCalendarUrl('Paciente','2026-12-18','23:30','Tratamento','Dra','Nome secreto'));
 a.match(url,/20261218T233000\/20261219T003000/);a.doesNotMatch(url,/Paciente|Tratamento|Nome secreto/);
});
