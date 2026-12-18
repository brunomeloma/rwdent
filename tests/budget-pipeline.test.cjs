'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {summarize}=require('../rw-budget-pipeline');
function base(){
  return {today:'2026-12-18', month:'12', year:'2026', patients:[{id:1,nome:'Ana'}, {id:2,nome:'Dora',arquivado:true}],
    appointments:[{patientId:1,date:'2026-12-17'},{patientId:1,date:'2026-12-20'}],
    sales:[
      {id:1,data:'2026-12-10T14:00:00Z',status:'orcamento',pacienteId:1,total:109.99,validade:'2026-12-17'},
      {id:2,data:'2026-12-10',status:'orcamento',pacienteId:2,total:'',validade:'2026-12-25'},
      {id:3,data:'2026-12-10',status:'finalizada',origem:'plano_tratamento'},
      {id:4,data:'2026-12-10',status:'finalizada',origem:'venda_rapida'},
      {id:5,data:'2026-12-10',status:'finalizada'},
      {id:6,data:'2026-12-10',status:'cancelada',origem:'odontograma'},
      {id:7,data:'2026-11-10',status:'orcamento'},
      {id:8,data:'2026-12-32',status:'orcamento'}
    ]};
}
test('conversion uses identified quotes from creation cohort and excludes direct/legacy sales',()=>{
  const input=base(),before=JSON.stringify(input);
  const result=summarize(input);
  assert.equal(result.rate,25);
  assert.deepEqual([result.opened,result.converted,result.cancelled],[2,1,1]);
  assert.deepEqual(result.rows.map(r=>r.id),[1,2,3,6]);
  assert.equal(JSON.stringify(input),before);
});
test('date urgency, archived patients, and missing balances are represented honestly',()=>{
  const [first,second]=summarize(base()).rows;
  assert.equal(first.pending,'vencido');
  assert.equal(first.appointment,'2026-12-20');
  assert.equal(first.amount,109.99);
  assert.equal(second.pending,'vence');
  assert.equal(second.patientId,null);
  assert.equal(second.amount,null);
  assert.equal(summarize({}).rate,null);
});
