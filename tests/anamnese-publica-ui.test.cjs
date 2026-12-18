'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=readFileSync(path.join(__dirname,'../anamnese.html'),'utf8');
const token='00000000-0000-4000-8000-000000000011';
function simulate({search='',hash='',error=false,deferSubmit=false}={}){
 const calls=[],history=[],el=new Map(),listeners={},removed=[];
 const loc={search,hash,pathname:'/anamnese.html'};
 let finish;
 const gate=new Promise(resolve=>{finish=resolve;});
 function get(id){
  if(!el.has(id))el.set(id,{value:'',checked:false,textContent:'',style:{},disabled:false,classList:{
   add(n){if(n==='active')removed.push('active:'+id);},remove(){},toggle(){}}});
  return el.get(id);
 }
 const doc={getElementById:get,addEventListener(n,f){listeners[n]=f;},
  querySelectorAll(){return [];},querySelector(){return null;}};
 const ctx={document:doc,location:loc,URLSearchParams,history:{
  replaceState(_data,_title,url){history.push(url);loc.search='';loc.hash='';}},
  window:{location:loc,supabase:{createClient(_url,_key,options){
   assert.equal(options.auth.persistSession,false);
   return {rpc:async (name,payload)=>{
    calls.push({name,payload});
    if(name==='rwdent_submit_anamnese_v2'&&deferSubmit) await gate;
    if(error)return {error:{message:'falha sintética'}};
    return {data:[{clinica_nome:'Clínica de teste',paciente_nome:'Não renderizar',dados:{queixa:'Não renderizar'}}],error:null};
   }};
  }}},
  setTimeout(){},console};
 vm.createContext(ctx);
 for(const m of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){if(!/\bsrc=/.test(m[1]))vm.runInContext(m[2],ctx);}
 return {ctx,calls,history,el,get,listeners,removed,finish};
}
test('link V2 limpa query/hash, mostra só a clínica e não preenche histórico recebido acidentalmente',async()=>{
 for(const location of [{search:'?token='+token},{hash:'#token='+token}]){
  const f=simulate(location);
  await f.listeners.DOMContentLoaded();
  assert.deepEqual(f.history,['/anamnese.html']);
  assert.equal(f.calls[0].name,'rwdent_get_anamnese_context_v2');
  assert.equal(f.calls[0].payload.p_token,token);
  assert.equal(f.get('clinic-name').textContent,'Clínica de teste');
  assert.equal(f.get('patient-name').textContent,'');
  assert.equal(f.get('an-queixa').value,'');
 }
});
test('token ausente ou conflitante não consulta RPC; falha da v2 não abre versão antiga',async()=>{
 for(const place of [{},{search:'?token=inválido'},{search:'?token='+token,hash:'#token=outro'}]){
  const f=simulate(place);
  await f.listeners.DOMContentLoaded();
  assert.equal(f.calls.length,0);
 }
 const f=simulate({hash:'#token='+token,error:true});
 await f.listeners.DOMContentLoaded();
 assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].name,'rwdent_get_anamnese_context_v2');
 assert.ok(f.removed.includes('active:error-screen'));
});
test('botão evita dois envios simultâneos e remete apenas token e ficha ao RPC v2',async()=>{
 const f=simulate({hash:'#token='+token,deferSubmit:true});await f.listeners.DOMContentLoaded();
 f.get('an-queixa').value='Resposta fictícia';
 const single=f.ctx.submitForm();await f.ctx.submitForm();
 assert.equal(f.calls.length,2);
 assert.equal(f.get('btn-next').disabled,true);
 assert.equal(f.calls[1].name,'rwdent_submit_anamnese_v2');
 assert.deepEqual(Object.keys(f.calls[1].payload),['p_token','p_dados']);
 assert.equal(f.calls[1].payload.p_dados.queixa,'Resposta fictícia');
 f.finish();await single;assert.ok(f.removed.includes('active:success-screen'));
});
