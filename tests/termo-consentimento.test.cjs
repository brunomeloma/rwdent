'use strict';
const assert=require('node:assert/strict'), t=require('../rw-termo-consentimento');
const mark='data:image/png;base64,iVBORw0KGgo=';
const details={id:'first',createdAt:'2026-10-15T15:00:00.000Z',date:'2026-10-15',text:'Texto apresentado ao paciente.',
  plan:'Plano, riscos e alternativas revisados.',patient:{id:1,nome:'Paciente Fictício',nascimento:'1990-07-01'},
  professional:{id:3,nome:'Dra. Teste',cro:'1234-MA'},clinic:{id:'clinic-fixture',nome:'Clínica demonstração'}};
const old={assinaturas:{paciente:mark,profissional:mark},data:'2020-06-06',profissionalId:5};
const v=t.newVersion(details), actorId='operador-fixture';
let doc=t.appendSignature(old,{version:v,role:'paciente',image:mark,at:details.createdAt,actorId,starting:true});
assert.deepEqual(doc.assinaturas,old.assinaturas);
assert.equal(doc.data,'2020-06-06');
assert.equal(t.signatureStatus(doc.rwVersoes[0]),'Aguardando assinatura');
// Reload on another day and capture the other signature against the same document.
doc=JSON.parse(JSON.stringify(doc));
const before=doc.rwVersoes[0];
doc=t.appendSignature(doc,{version:before,role:'profissional',image:mark,at:'2026-10-16T09:30:00.000Z',actorId,starting:false});
assert.equal(doc.rwVersoes[0].date,details.date);
assert.equal(doc.rwVersoes[0].text,details.text);
assert.equal(doc.rwVersoes[0].plan,details.plan);
assert.equal(doc.rwVersoes[0].professional.cro,'1234-MA');
assert.equal(doc.rwVersoes[0].signatures.paciente.at,details.createdAt);
assert.equal(t.signatureStatus(doc.rwVersoes[0]),'Assinaturas registradas');
assert.throws(()=>t.appendSignature(doc,{version:doc.rwVersoes[0],role:'paciente',image:mark,at:details.createdAt,actorId,starting:false}));
assert.throws(()=>t.appendSignature(doc,{version:{...doc.rwVersoes[0],text:'alterado'},role:'profissional',image:mark,at:details.createdAt,actorId,starting:false}));
const minor=t.newVersion({...details,id:'minor',patient:{...details.patient,nascimento:'2015-01-01'},representative:{nome:'Responsável Teste',doc:'Documento fictício',vinculo:'Responsável legal'}});
assert.throws(()=>t.appendSignature(doc,{version:minor,role:'paciente',image:mark,at:details.createdAt,actorId,starting:true}));
const second=t.appendSignature(doc,{version:minor,role:'responsavel',image:mark,at:details.createdAt,actorId,starting:true});
assert.deepEqual(second.rwVersoes[0],doc.rwVersoes[0]);
assert.equal(second.rwVersoes[1].signatures.responsavel.name,'Responsável Teste');
const reverse=t.appendSignature({}, {version:v,role:'profissional',image:mark,at:details.createdAt,actorId,starting:true});
assert.equal(t.signatureStatus(t.appendSignature(reverse,{version:reverse.rwVersoes[0],role:'paciente',image:mark,at:'2026-10-16T09:00:00.000Z',actorId,starting:false}).rwVersoes[0]),'Assinaturas registradas');
assert.throws(()=>t.newVersion({...details,plan:'  '}));
assert.equal(t.png('data:image/svg+xml;base64,AAAA'),false);
console.log('PASS: termos congelados, data, versões legadas, dois signatários, representante e assinaturas sem sobrescrita');
