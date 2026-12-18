'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(opts={}){
 const calls=[],reads=[],writes=[];
 const cli={id:'fixture-clinic',status:opts.status||'aprovado',expira_em:opts.expira||null};
 const sb={auth:{getUser:async()=>({data:{user:opts.noUser?null:{id:'fixture-user'}}})},from(table){
   reads.push(table);
   const q={select(){return this},eq(){return this},limit:async()=>({data:opts.multi?[{clinica_id:'fixture-clinic'},{clinica_id:'outro'}]:opts.staff?[{clinica_id:'fixture-clinic'}]:[]}),maybeSingle:async()=>({data:cli}),update(){writes.push(table);throw Error('Não autorizado')}};
   return q;
 },rpc:async()=>({data:cli})};
 const mod={exports:{}},deps={'@supabase/supabase-js':{createClient:()=>sb},openai:{OpenAI:class {chat={completions:{create:async args=>{calls.push(args);return {choices:[opts.tool?{finish_reason:'tool_calls',message:{tool_calls:[{function:{name:'excluir_venda',arguments:'{}'}}]}}:{finish_reason:'stop',message:{content:'Abra a agenda.'}}]}}}}}}};
 vm.runInNewContext(fs.readFileSync('api/chat.js','utf8'),{module:mod,require:k=>deps[k],console:{log(){},error(){}},process:{env:{GROQ_API_KEY:'fake',SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fake'}}});
 const send=async(messages=[{role:'user',content:'Como agendar?'}])=>{const out={};await mod.exports({method:'POST',headers:{authorization:'Bearer fake'},body:{messages,context:{pacientes:['NUNCA ENVIAR']}}},{setHeader(){},status(n){out.status=n;return this},json(d){out.data=d;return out}});return out};
 return {send,calls,reads,writes};
}
test('ajuda geral verifica clínica ativa e envia somente a pergunta, sem ferramentas',async()=>{
 for(const opt of [{},{staff:true}]){
 const f=fixture(opt),r=await f.send();assert.equal(r.status,200);assert.equal(r.data.reply,'Abra a agenda.');assert.equal(f.calls.length,1);assert.equal(f.calls[0].tools,undefined);assert.equal(f.calls[0].messages.length,2);assert.equal(f.calls[0].messages[1].content,'Como agendar?');assert.doesNotMatch(JSON.stringify(f.calls),/NUNCA ENVIAR/);assert.deepEqual(f.writes,[]);}
});
test('vencimento, revogação, vínculos ambíguos e histórico legado não consomem IA',async()=>{
 for(const opt of [{expira:'2020-01-01'},{status:'rejeitado'},{multi:true}]){const f=fixture(opt);assert.equal((await f.send()).status,403);assert.equal(f.calls.length,0);}
 const f=fixture();assert.equal((await f.send([{role:'user',content:'primeira'},{role:'user',content:'segunda'}])).status,400);assert.equal(f.calls.length,0);
});
test('tool_call alucinado não executa operações',async()=>{
 const f=fixture({tool:true});const r=await f.send();assert.equal(r.status,200);assert.match(r.data.reply,/Não executei/);assert.deepEqual(f.writes,[]);assert.equal(f.calls.length,1);
});
