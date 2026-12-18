'use strict';
const assert=require('node:assert/strict');
const {eventsOf,renderEvents}=require('../rw-prontuario.js');
const records={
  patient:{id:1,created_at:'2026-01-01',anamnese:{queixa:'Dor'},prontuarios:[{data:'2026-10-15',procedimento:'Restauração'}]},
  appointments:[{paciente_id:'1',data:'2026-11-01',horario:'09:30',procedimento:'Revisão',status:'confirmado'},{paciente_id:2,procedimento:'Paciente de outro prontuário'}],
  sales:[{pacienteId:1,status:'orcamento',data:'2026-06-01',total:400,itens:[{nome:'Restauração'}]}],
  attendances:[{paciente_id:1,data:'2026-10-15',procedimentos:'Restauração',dentes_tratados:'[{"dente":16},{"dente":16},{"dente":99}]',obs:'<script>alert(1)</script>'},{paciente_id:2,procedimentos:'Outra clínica'}],
  teeth:[{paciente_id:1,dente:16,condicao:'restaurado',procedimento:'Restauração',data:'2026-10-14'},{paciente_id:1,dente:99,procedimento:'Dente inválido'}],
  files:[{id:'file1',name:'radiografia__2026.jpg',created_at:'2026-11-09'},{id:'file2',name:'foto__2026.jpg',created_at:'2026-10-08'},{id:null,name:'pasta'},{id:'file3',name:'../outro.jpg'}]
};
const events=eventsOf(records),clinical=events.filter(x=>x.group==='clinico');
assert.equal(events[0].title,'Radiografia adicionada');
assert.equal(events.filter(x=>x.group==='imagens').length,2);
assert.equal(clinical.filter(x=>x.title==='Restauração').length,1);
assert.match(clinical.find(x=>x.title==='Restauração').detail,/Dentes: 16 ·/);
assert.ok(clinical.some(x=>x.title==='Odontograma · dente 16'));
assert.ok(!events.some(x=>/inválido|outro prontuário|Outra clínica/.test(x.title)));
assert.ok(events.find(x=>x.group==='agenda').detail.includes('09:30'));
let got=renderEvents(events,'todos',1);
assert.ok(got.total>1);
assert.match(got.html,/Abrir galeria/);
assert.ok(!got.html.includes('radiografia__2026.jpg'));
got=renderEvents(events,'clinico',20);
assert.ok(got.html.includes('&lt;script&gt;'));
assert.ok(!got.html.includes('<script>'));
assert.match(got.html,/15\/10\/2026/);
assert.deepEqual(renderEvents(events,'inexistente',100),{html:'',total:0});
console.log('PASS: eventos do próprio paciente, datas locais, origens, galeria, filtros e escape');
