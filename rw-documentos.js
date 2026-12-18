/* Modelos e rascunhos PDF para conferência e assinatura externa. Sem sugestões clínicas. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RWDocs=api;})(globalThis,function(){
'use strict';
const trim=(value,max=200)=>String(value??'').trim().slice(0,max);
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const dateOk=value=>{
  const s=String(value||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const date=new Date(s+'T12:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===s;
};
const canonical=value=>JSON.stringify(value,(_,v)=>plain(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
async function digest(value,crypt=globalThis.crypto){
  if(!crypt?.subtle)throw Error('Verificação do documento indisponível neste navegador.');
  const bytes=await crypt.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function stripSignature(data){const {assinaturas,...content}=data||{};return content;}
function signatureKey(role){
 if(!['paciente','responsavel','profissional'].includes(role))throw Error('Papel não reconhecido.');
 return 'rw_meta_'+role;
}
async function audit(role,signatures,record,image,actorId,at,crypt){
 const key=signatureKey(role),previous=signatures||{};
 if(previous[role]||previous[key])throw Error('Já existe um registro de assinatura neste papel.');
 if(!actorId||!at||typeof image!=='string')throw Error('Registro manuscrito incompleto.');
 const [sha256,marcaSha256]=await Promise.all([digest(record,crypt),digest(image,crypt)]);
 return {...previous,[role]:image,[key]:{v:1,at,actorId:String(actorId),sha256,marcaSha256,tipo:'traco_manuscrito',hora:'dispositivo'}};
}
function modelOf(input){
 const kind=input.kind==='atestado'?'atestado':'receituario';
 const model=input.mode==='modelo';
 const patient=trim(input.patient),date=trim(input.date,10),body=trim(input.body,10000);
 const professional={name:trim(input.professional?.name),cro:trim(input.professional?.cro,50)};
 if(!model&&(!patient||!body||!dateOk(date)||!professional.name||!professional.cro))
   throw Error('Selecione um profissional com CRO, confira o nome do paciente e a data, e preencha o texto.');
 return {kind,model,patient:model?'':patient,date:model?'':date,body:model?'':body,professional,
   clinic:trim(input.clinic)||'Clínica',contact:trim(input.contact,300)};
}
function buildPdf(Pdf,input){
 const value=modelOf(input), doc=new Pdf({unit:'mm',format:'a4'});
 const {kind,model,patient,date,body,professional,clinic,contact}=value;
 const title=kind==='atestado'?'ATESTADO ODONTOLÓGICO':'RECEITUÁRIO ODONTOLÓGICO';
 const label=model?'MODELO EM BRANCO · PREENCHIMENTO E ASSINATURA MANUAL':'RASCUNHO · SEM ASSINATURA';
 let y=48;
 const header=()=>{
   doc.setFillColor(52,46,42);doc.rect(0,0,210,37,'F');
   doc.setTextColor(255,255,255);doc.setFontSize(12);doc.setFont('helvetica','bold');
   doc.text(doc.splitTextToSize(clinic,175).slice(0,2),105,11,{align:'center'});
   doc.setFontSize(10);doc.text(title,105,25,{align:'center'});
   doc.setFontSize(8);doc.setFont('helvetica','normal');doc.text(label,105,32,{align:'center'});
   doc.setTextColor(45,39,35);y=48;
 };
 const page=needed=>{if(y+needed>268){doc.addPage();header();}};
 const line=(content,{size=11,bold=false}={})=>{
   doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);
   const rows=doc.splitTextToSize(content,180);
   for(const row of rows){page(7);doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.text(row,15,y);y+=6;}
   y+=2;
 };
 header();
 const printDate=date?date.split('-').reverse().join('/'):'___________________';
 line('Paciente: '+(patient||'_______________________________________________________'));
 line('Data: '+printDate);
 if(contact)line(contact,{size:9});
 doc.setDrawColor(100,90,80);doc.line(15,y,195,y);y+=11;
 if(body){line(body);y+=5;}else y+=111;
 page(28);
 doc.line(55,y,155,y);y+=7;
 line(professional.name?(professional.name+(professional.cro?' · CRO '+professional.cro:'')):'Profissional e CRO: __________________________________');
 line('Espaço para assinatura do profissional responsável.',{size:9});
 if(!model)line('Conferir antes de assinar. Este PDF não contém assinatura eletrônica certificada.',{size:8});
 const count=doc.getNumberOfPages();
 for(let i=1;i<=count;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(75,67,61);doc.text('Página '+i+' de '+count,195,284,{align:'right'});}
 const name=(model?'Modelo_':'Rascunho_')+(kind==='atestado'?'Atestado':'Receituario')+(date?'_'+date:'')+'.pdf';
 return {doc,name};
}
return {canonical,digest,stripSignature,signatureKey,audit,modelOf,buildPdf};
});
