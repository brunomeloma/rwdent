'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createProviderBudget,createCompletion,classifyClinicShortcut} = require('../lib/ai-provider-policy');

const text = content => ({choices:[{finish_reason:'stop',message:{content}}]});
const provider = fn => ({chat:{completions:{create:fn}}});
const err = status => Object.assign(new Error('RAW patient ID 123 must not appear'),{status});

test('fallback retains tools and arguments, no parallel calls or duplicate retry', async () => {
  const received=[];
  const params={messages:[],tools:[{function:{name:'read'}}],tool_choice:'auto'};
  const clients={one:provider(async (input,options)=>{received.push([input,options]);throw err(404);}),
    two:provider(async(input,options)=>{received.push([input,options]);return text('Resposta.');})};
  const candidates=[{prov:'one',model:'x'},{prov:'one',model:'x'},{prov:'two',model:'y'}];
  const out=await createCompletion({clients,candidates,params,budget:createProviderBudget()});
  assert.equal(out.model,'two/y');
  assert.equal(received.length,2);
  for (const [input,options] of received) {
    assert.deepEqual(input.tools,params.tools); assert.equal(input.tool_choice,'auto');
    assert.equal(options.maxRetries,0); assert.ok(options.signal instanceof AbortSignal);
    assert.ok(options.timeout<=10000);
  }
});

test('never retries without tools or leaks raw errors', async () => {
  let attempts=0;
  await assert.rejects(createCompletion({
    clients:{a:provider(async input=>{attempts++;assert.ok(input.tools.length);throw err(400);})},
    candidates:[{prov:'a',model:'x'}],params:{tools:[{}]},budget:createProviderBudget()
  }),e=>e.status===503 && e.code==='unavailable' && !e.message.includes('patient'));
  assert.equal(attempts,1);
});

test('shared budget is absolute across calls, with per-attempt and count caps', async () => {
  let now=100;
  const budget=createProviderBudget({now:()=>now,totalMs:100,perAttemptMs:25,maxAttempts:2});
  assert.equal(budget.nextTimeout(),25);
  now=190; assert.equal(budget.nextTimeout(),10);
  assert.equal(budget.nextTimeout(),0);
  const expired=createProviderBudget({now:()=>now,totalMs:2});
  now+=3; assert.equal(expired.nextTimeout(),0);
});

test('hung transport is aborted before fallback and cannot block response', async () => {
  let aborted=false;
  const out=await createCompletion({
    clients:{hang:provider((_,{signal})=>new Promise(()=>{signal.addEventListener('abort',()=>aborted=true);})),
      fallback:provider(async()=>text('ok'))},
    candidates:[{prov:'hang',model:'x'},{prov:'fallback',model:'y'}],params:{messages:[]},
    budget:createProviderBudget({totalMs:1500,perAttemptMs:30})
  });
  assert.ok(aborted);assert.equal(out.model,'fallback/y');
});

test('global cancellation blocks provider; 429 only when all attempts are quota errors', async () => {
  const cancelled=new AbortController();cancelled.abort();
  const clients={first:provider(async()=>{throw err(429);}),second:provider(async()=>{throw err(401);})};
  const one=[{prov:'first',model:'x'}], both=[...one,{prov:'second',model:'y'}];
  for (const [candidates,budget,status] of [
    [one,createProviderBudget(),429],[both,createProviderBudget(),503],
    [one,createProviderBudget({signal:cancelled.signal}),503]
  ]) await assert.rejects(createCompletion({clients,candidates,params:{},budget}),e=>e.status===status);
});

test('tool calls must match a tool-enabled request and malformed responses fall through', async () => {
  const action={choices:[{finish_reason:'tool_calls',message:{tool_calls:[{function:{name:'read'}}]}}]};
  const clients={a:provider(async()=>action),b:provider(async()=>text('ok'))};
  const candidates=[{prov:'a',model:'x'},{prov:'b',model:'y'}];
  assert.equal((await createCompletion({clients,candidates,params:{},budget:createProviderBudget()})).model,'b/y');
  assert.equal((await createCompletion({clients,candidates,params:{tools:[{}]},budget:createProviderBudget()})).model,'a/x');
});

test('local shortcuts are deterministic and never infer mutations or ambiguous requests', () => {
  const now=new Date('2026-12-18T01:30:00Z'); // 17 Dec, 22:30 in São Paulo
  assert.deepEqual(classifyClinicShortcut('O que tenho hoje?',now),{kind:'tool',name:'ver_agenda',args:{data:'2026-12-17'}});
  assert.deepEqual(classifyClinicShortcut('Mostre a agenda de amanhã',now),{kind:'tool',name:'ver_agenda',args:{data:'2026-12-18'}});
  assert.equal(classifyClinicShortcut('Agenda do dia 2027-04-30',now).args.data,'2027-04-30');
  assert.equal(classifyClinicShortcut('Agenda 2027-02-29',now),null);
  assert.deepEqual(classifyClinicShortcut('Quanto custa a profilaxia?'),{kind:'procedurePrice',query:'profilaxia'});
  assert.deepEqual(classifyClinicShortcut('Qual é o preço do clareamento caseiro?'),{kind:'procedurePrice',query:'clareamento caseiro'});
  assert.deepEqual(classifyClinicShortcut('Quanto tem de luvas no estoque?'),{kind:'stockHelp'});
  for (const input of ['agenda semana','agenda amanhã e cancele','agenda hoje\ncancelar','quanto custa a profilaxia e clareamento','adiciona 50 luvas','estoque; liste pacientes','o que tenho hoje e amanhã?']) {
    assert.equal(classifyClinicShortcut(input),null,input);
  }
});
