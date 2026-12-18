/* TCLE: versões preservadas pela interface, sem alegar certificação ICP-Brasil. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RWTermo=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const roles=['paciente','responsavel','profissional'];
 const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
 const clean=(v,max=200)=>String(v??'').trim().slice(0,max);
 const png=v=>typeof v==='string'&&v.length<=360000&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
 function parsed(raw){
   if(raw==null||raw==='')return {};
   const v=typeof raw==='string'?JSON.parse(raw):raw;
   if(!obj(v))throw Error('Registro incompatível. Nenhum dado foi alterado.');
   return v;
 }
 function newVersion({id,createdAt,date,text,plan,patient,professional,clinic,representative}){
   const p={id:clean(patient?.id),nome:clean(patient?.nome),cpf:clean(patient?.cpf,20),nascimento:clean(patient?.nascimento,10)};
   const prof={id:clean(professional?.id),nome:clean(professional?.nome),cro:clean(professional?.cro,45)};
   const c={id:clean(clinic?.id),nome:clean(clinic?.nome)};
   const rep=representative?{nome:clean(representative.nome),doc:clean(representative.doc,45),vinculo:clean(representative.vinculo,100)}:null;
   const validatedPlan=clean(plan,5000),validatedText=clean(text,20000);
   if(!id||!createdAt||!date||!p.id||!p.nome||!prof.id||!prof.nome||!prof.cro||!c.id||!validatedText||!validatedPlan){
     throw Error('Preencha a descrição do tratamento e selecione um profissional com CRO cadastrado.');
   }
   if(rep&&(!rep.nome||!rep.doc||!rep.vinculo))throw Error('Informe nome, documento e vínculo do responsável legal.');
   return {id,createdAt,date,text:validatedText,plan:validatedPlan,patient:p,professional:prof,clinic:c,representative:rep,signatures:{}};
 }
 function versions(record){return Array.isArray(record?.rwVersoes)?record.rwVersoes:[];}
 function appendSignature(raw,{version,role,image,at,actorId,starting}){
   const old=parsed(raw),list=versions(old);
   if(old.rwVersoes!=null&&!Array.isArray(old.rwVersoes))throw Error('Histórico do termo incompatível. Nenhum dado foi alterado.');
   if(!roles.includes(role)||!png(image)||!actorId||!at||!version)throw Error('Assinatura incompleta.');
   const i=list.findIndex(x=>x?.id===version.id);
   if(starting&&i!==-1||!starting&&i===-1)throw Error('O termo mudou. Reabra e confira a versão.');
   const oldVersion=i>=0?list[i]:version;
   if(!obj(oldVersion.signatures)||oldVersion.signatures[role]||JSON.stringify(oldVersion)!==JSON.stringify(version))throw Error('O termo mudou ou já foi assinado neste papel.');
   const person=role==='profissional'?version.professional:role==='responsavel'?version.representative:version.patient;
   if(!person?.nome||(role==='paciente'&&version.representative)||(role==='responsavel'&&!version.representative))throw Error('O papel não corresponde ao documento.');
   const next={...oldVersion,signatures:{...oldVersion.signatures,[role]:{image,at,actorId:String(actorId),name:person.nome}}};
   return {...old,rwVersoes:i>=0?list.map((x,j)=>j===i?next:x):[...list,next]};
 }
 function signatureStatus(v){
   const signer=v?.representative?'responsavel':'paciente';
   return !!v?.signatures?.[signer]&&!!v?.signatures?.profissional?'Assinaturas registradas':'Aguardando assinatura';
 }
 return {parsed,png,newVersion,versions,appendSignature,signatureStatus};
});
