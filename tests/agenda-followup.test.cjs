'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {snapshot,draft,appointmentKey}=require('../rw-agenda-followup.js');
const base={cid:'demo',startDate:'2026-12-18',until:'2026-12-25',since:'2026-12-04',current:'14:00',status:a=>a.status || '',contact:a=>a.telefone,phone:v=>/^55\d{11}$/.test(v||'')?v:''};
const row=(id,data,horario='16:00',extra={})=>({id,data,horario,prof_id:1,clinica_id:'demo',duracao:30,...extra});
const wait=(id,extra={})=>({id,clinica_id:'demo',created_at:'2026-12-0'+id,telefone:'5599900000000',...extra});
function snap(appointments,waiting=[]){return snapshot({...base,appointments,wait:waiting});}
test('agenda time/clinic; old or explicitly confirmed rows cannot enter upcoming',()=>{
 const entries=[row(1,'2026-12-18','13:59'),row(2,'2026-12-18','14:30'),row(3,'2026-12-19','10:00',{status:'confirmado'}),row(4,'2026-12-19','10:00',{clinica_id:'other'}),row(5,'2026-12-26'),row(6,'2026-12-25')];
 assert.deepEqual(snap(entries).upcoming.map(r=>r.id),[2,6]);
});
test('absence ends with later linked live appointment, not cancellation or homonym',()=>{
 const entries=[row(1,'2026-12-12','10:00',{status:'faltou',paciente_id:5}),row(2,'2026-12-13','10:00',{status:'faltou',paciente_id:6}),row(3,'2026-12-21','10:00',{paciente_id:5}),row(4,'2026-12-19','16:00',{status:'cancelado',paciente_id:6}),row(5,'2026-12-01','10:00',{status:'faltou'})];
 assert.deepEqual(snap(entries).absent.map(r=>r.id),[2]);
});
test('offers require a free named professional and qualified wait contacts',()=>{
 const entries=[row(1,'2026-12-21','10:00',{status:'cancelado'}),row(2,'2026-12-21','10:15'),row(3,'2026-12-22','16:00',{status:'cancelado',procedimento:'Avaliação'}),row(4,'2026-12-22','16:00',{status:'cancelado'}),row(5,'2026-12-22','16:00',{status:'cancelado',prof_id:null})];
 const candidates=[wait(1),wait(2,{profissional_id:1}),wait(3,{profissional_id:2}),wait(4,{profissional_id:'1',procedimento:'AVALIACAO'}),wait(5,{telefone:'inválido'}),wait(6,{clinica_id:'other'})];
 const result=snap(entries,candidates);
 assert.deepEqual(result.vacancies.map(v=>v.slot.id),[3]);
 assert.deepEqual(result.vacancies[0].people.map(r=>r.id),[4,2,1]);
 assert.equal(entries[0].status,'cancelado');
});
test('overlap across midnight and same-patient overlap block suggestion',()=>{
 const entries=[row(1,'2026-12-21','00:00',{status:'cancelado'}),row(2,'2026-12-20','23:45',{duracao:30}),row(3,'2026-12-22','14:00',{status:'cancelado'}),row(4,'2026-12-22','14:15',{prof_id:2,paciente_id:7})];
 const result=snap(entries,[wait(1,{paciente_id:7}),wait(2)]);
 assert.deepEqual(result.vacancies.map(v=>v.slot.id),[3]);
 assert.deepEqual(result.vacancies[0].people.map(p=>p.id),[2]);
});
test('message omits clinical details and offer is not a booking',()=>{
 const a=row(1,'2026-12-21','10:30',{nome:'Nome Sobrenome',procedimento:'Extração',obs:'Privado'});
 assert.match(draft('confirm',a,a,'A'),/21\/12\/2026 às 10:30/);
 assert.match(draft('offer',a,a,'A'),/não está reservado/);
 for(const kind of ['confirm','reschedule','offer'])assert.doesNotMatch(draft(kind,a,a,'A'),/Extrac|Extração|Privado|Sobrenome/);
 assert.notEqual(appointmentKey(a),appointmentKey({...a,duracao:45}));
});
