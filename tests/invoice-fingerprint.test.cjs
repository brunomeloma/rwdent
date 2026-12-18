const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chaveFiscal,chavesEmTexto,assinaturaArquivos,assinaturaChave}=require('../rw-invoice-review');
const base='0026120000000000000055001000000001100000001';
const rest=[...base].reverse().reduce((s,d,i)=>s+Number(d)*(i%8+2),0)%11;
const key=base+String(rest<2?0:11-rest);
const group=key.match(/.{4}/g).join(' ');
test('fingerprint do arquivo é local, não depende de nome, mantém ordem neutra e separa clínica',async()=>{
 const f=new Blob(['PDF FICTÍCIO SEM DADOS PESSOAIS 1']),g=new Blob(['FOTO FICTÍCIA 2']);
 const id=await assinaturaArquivos([f,g],'clinica-teste');
 assert.match(id,/^f:[a-f0-9]{64}$/);
 assert.equal(await assinaturaArquivos([g,f],'clinica-teste'),id);
 assert.notEqual(await assinaturaArquivos([f,g],'outra-teste'),id);
 await assert.rejects(assinaturaArquivos([f,f],'clinica-teste'),/duas vezes/);
});
test('chave fiscal tem DV válido e assinatura estável sem persistir texto fiscal',async()=>{
 assert.equal(key.length,44);
 assert.equal(chaveFiscal(group),key);
 assert.deepEqual(chavesEmTexto('DANFE FICTÍCIO\nCHAVE DE ACESSO\n'+group+'\nCÓD PROD'),[key]);
 assert.deepEqual(chavesEmTexto('OUTRO NÚMERO '+group),[]);
 assert.equal(chaveFiscal(key.slice(0,-1)+String((Number(key.at(-1))+1)%10)),null);
 const d=await assinaturaChave(group,'clinica-teste');
 assert.match(d,/^k:[a-f0-9]{64}$/);
 assert.equal(await assinaturaChave(key,'clinica-teste'),d);
 assert.notEqual(await assinaturaChave(key,'outra-teste'),d);
});
