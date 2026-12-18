'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const crypto = require('node:crypto');
const src = globalThis.CHAT_TEST_SOURCE || fs.readFileSync(path.join(__dirname, '../api/chat.js'), 'utf8');
const A = '10000000-0000-4000-8000-000000000001';
const B = '10000000-0000-4000-8000-000000000002';
const now = 1782417600000;

function fixture(options = {}) {
  const events = [], provider = [];
  let clock = now;
  const memberships = options.memberships || [];
  const actor = () => options.actor || 'synthetic-owner';
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const rows = {
    clinica_membros: memberships,
    clinicas: options.owners || [{ id: A, user_id: actor(), status: 'aprovado', expira_em: null }],
    agendamentos: [
      { clinica_id: A, data: '2026-06-25', horario: '09:15', nome: 'DO NOT SEND TO PROVIDER' },
      { clinica_id: A, data: '2026-06-25', horario: '09:15', nome: 'PRIVATE' },
      { clinica_id: B, data: '2026-06-25', horario: '10:00', nome: 'OTHER TENANT' }
    ],
    pacientes: options.patients || [
      {clinica_id:A,id:1,nome:'Ana Exemplo', telefone:'unsafe-phone', email:'unsafe-email', nascimento:'1993-06-12', notas:'unsafe-history', arquivado:false},
      {clinica_id:A,id:2,nome:'Ana Arquivada', nascimento:'2001-06-01', arquivado:true},
      {clinica_id:B,id:3,nome:'Ana Outra Clínica', nascimento:'1998-06-10', arquivado:false}
    ],
    financeiro_config: [
      { clinica_id: A, procs: '["example"]', mats: '[]', estoque: '{}', taxas_cfg: '{}', vendas: 'PRIVATE' },
      { clinica_id: B, procs: '["other"]', estoque: '{"secret":8}' }
    ]
  };
  const sb = {
    auth: { getUser: async token => token === 'synthetic-token' && !options.rejectAuth ?
      { data: { user: { id: actor() } } } : { error: true } },
    rpc: async name => {
      events.push(['rpc', name]);
      return options.rpcDown ? { error: true } : { data: options.rpcRows || [] };
    },
    from(table) {
      events.push(['from', table]);
      const f = [];
      let n = Infinity, start = 0, cols = '';
      const get = () => (rows[table] || []).filter(row => f.every(x => x(row))).slice(start,start+n)
        .map(row => Object.fromEntries(cols.split(',').filter(k => k in row).map(k => [k,row[k]])));
      return {
        select(fields) { cols = fields; events.push(['select', table, fields]); return this; },
        eq(k,v) { f.push(row => row[k] === v); events.push(['eq', table, k, v]); return this; },
        or(raw) { assert.equal(raw,'arquivado.eq.false,arquivado.is.null'); f.push(row => row.arquivado !== true); return this; },
        not(k,op,v) { assert.equal(op,'is'); assert.equal(v,null); f.push(row => row[k] != null); return this; },
        ilike(k,pattern) { const q=pattern.slice(1,-1).toLowerCase(); f.push(row => row[k].toLowerCase().includes(q)); return this; },
        range(a,b) { start=a;n=b-a+1;return this; },
        limit(value) { n = value; return this; },
        order() { return this; },
        async maybeSingle() { return { data: get()[0] }; },
        then(next) { next({ data: get() }); }
      };
    }
  };
  const module = { exports: {} };
  vm.runInNewContext(src, {
    module, Buffer, Intl, Date: TestDate,
    process: { env: { SUPABASE_URL: options.url || 'local.invalid', SUPABASE_ANON_KEY: 'mock',
      VERCEL_ENV: options.vercelEnv || '', VERCEL: options.vercelEnv ? '1' : '',
      RWDENT_AI_TEST_SUPABASE_URL: options.testUrl || '',
      RWDENT_AI_PROPOSAL_SECRET: options.noSecret ? '' : 'x'.repeat(64),
      RWDENT_AI_GENERIC_GUIDES: options.generic ? '1' : '',
      GROQ_API_KEY: options.generic ? 'mock-provider' : '' } },
    require(name) {
      if (name === 'node:crypto') return crypto;
      if (name === '@supabase/supabase-js') return { createClient: () => { events.push(['client']); return sb; } };
      if (name === 'openai') return { OpenAI: class {} };
      if (name === '../lib/ai-provider-policy') return {
        createProviderBudget(params) { return params; },
        async createCompletion(params) {
          provider.push(params.params);
          if (options.providerDown) throw Error('Never log provider error or payload');
          return { resp: { choices: [{ message: { content: 'Organize uma revisão na tela apropriada.' } }] } };
        }
      };
      if (name === '../lib/ai-clinic-tools') return {
        executeClinicTool(name,args,config) { events.push(['lookup',name,args,config]); return {ok:true, tipo:name, demo: config.procs}; }
      };
      throw Error('Unexpected dependency ' + name);
    },
  }, { filename: 'api/chat.js' });
  return {
    events, provider, advance: ms => clock += ms,
    async request(body, authorization = 'Bearer synthetic-token', method = 'POST') {
      const res = { headers: {}, setHeader(k,v) {this.headers[k]=v;},status(v){this.code=v;return this;},json(v){this.result=JSON.parse(JSON.stringify(v));return this;} };
      await module.exports({method,body,headers:{authorization}},res);
      return res;
    }
  };
}
const chat = (content, clinicId) => ({ messages: [{ role: 'user', content }], clinicId });

test('method and valid authenticated active clinic are mandatory', async () => {
  const f = fixture();
  assert.equal((await f.request(chat('estoque'), '', 'GET')).code,405);
  assert.equal((await f.request(chat('estoque'), '')).code,401);
  assert.equal((await f.request(chat('estoque'), 'Bearer invalid')).code,401);
  assert.equal((await f.request(chat('estoque', B))).code,403);
  assert.equal((await f.request(chat('estoque', 'invalid'))).code,400);
});
test('pending, revoked and expired owner are denied', async () => {
  for (const [status,expira_em] of [['pendente',null],['rejeitado',null],['aprovado','2000-01-01'],['aprovado','bad-date']]) {
    const f = fixture({owners:[{id:A,user_id:'synthetic-owner',status,expira_em}]});
    assert.equal((await f.request(chat('estoque'))).code,403);
    assert.equal(f.provider.length,0);
  }
});
test('staff requires one matching safe v2 clinic and active membership', async () => {
  const opts = {memberships:[{user_id:'synthetic-owner',papel:'secretaria',clinica_id:A}]};
  const valid = fixture({...opts,rpcRows:[{id:A,status:'aprovado',expira_em:null}]});
  assert.equal((await valid.request(chat('estoque',A))).code,200);
  assert.equal(valid.events.some(e=>e[0]==='rpc'&&e[1]==='rwdent_minha_clinica_v2'),true);
  const wrong = fixture({...opts,rpcRows:[{id:B,status:'aprovado',expira_em:null}]});
  assert.equal((await wrong.request(chat('estoque',A))).code,403);
  assert.equal((await fixture({...opts,rpcDown:true}).request(chat('estoque',A))).code,503);
  assert.equal((await fixture({...opts,memberships:[...opts.memberships,{...opts.memberships[0],clinica_id:B}]}).request(chat('estoque'))).code,403);
});
test('missing signer disables proposals, never hides the read-only guide', async () => {
  const f = fixture({noSecret:true});
  const r = await f.request(chat('agendar'));
  assert.equal(r.code,200);
  assert.equal(r.headers['Cache-Control'],'no-store');
  assert.deepEqual(r.result.proposals,[]);
  assert.equal((await f.request({action:'review_proposal',proposal:{}})).code,503);
});
test('review signatures bind clinic, actor, args, label, action and expiry; repeat only navigates', async () => {
  const f = fixture();
  const seed = await f.request(chat('agendar',A));
  const p = seed.result.proposals[0];
  const review = proposal => ({action:'review_proposal',clinicId:A,proposal});
  assert.equal(p.action,'abrir_agenda');
  assert.equal(p.target,'calendario');
  assert.equal(p.id.includes('synthetic-owner'),false);
  const ok = await f.request(review(p));
  assert.deepEqual(ok.result,{ok:true,navigation:{action:'abrir_agenda',target:'calendario',args:{}},refreshApp:false});
  assert.deepEqual((await f.request(review(p))).result,ok.result);
  for (const bad of [{...p,args:{quantity:10}},{...p,action:'abrir_estoque'},{...p,target:'/unsafe'},{...p,label:'Alterar'},{...p,id:'invalid'}])
    assert.equal((await f.request(review(bad))).code,409);
  assert.equal((await fixture({actor:'synthetic-other'}).request(review(p))).code,409);
  assert.equal((await fixture({owners:[{id:B,user_id:'synthetic-owner',status:'aprovado'}]}).request({action:'review_proposal',proposal:p})).code,409);
  f.advance(300001);
  assert.equal((await f.request(review(p))).code,409);
});
test('agenda reads only time, clamped to requested clinic; no name leaves handler', async () => {
  const f = fixture();
  const r = await f.request(chat('agenda 2026-06-25',A));
  assert.equal(r.code,200);
  assert.deepEqual(r.result.result.horarios,[{hora:'09:15',quantidade:2}]);
  assert.equal(f.events.some(e=>e[0]==='select'&&e[1]==='agendamentos'&&e[2]==='horario'),true);
  assert.equal(JSON.stringify(r.result).includes('PRIVATE'),false);
  assert.equal(f.provider.length,0);
  const invalid=await f.request({action:'clinic_lookup',tool:{name:'ver_agenda',args:{data:'2026-02-30'}}});
  assert.equal(invalid.result.result.codigo,'data_invalida');
});
test('clinic lookups use only allowed server-selected tenant fields', async () => {
  const f = fixture({generic:true});
  const r = await f.request(chat('Qual é o preço do Clareamento?',A));
  assert.equal(r.result.result.demo,'["example"]');
  assert.equal(r.result.proposals[0].target,'procedimentos_fin');
  const d = await f.request({action:'clinic_lookup',clinicId:A,tool:{name:'rascunho_orcamento',args:{itens:[{id:1}]}}});
  assert.equal(d.code,200);
  const cfg = f.events.filter(e=>e[0]==='lookup').at(-1)[3];
  assert.equal(cfg.taxas_cfg,'{}');
  assert.equal(cfg.vendas,undefined);
  assert.equal(f.provider.length,0);
  assert.equal((await f.request({action:'clinic_lookup',clinicId:A,tool:{name:'alterar_estoque',args:{}}})).code,400);
  assert.equal((await f.request({action:'execute_proposal',proposal:r.result.proposals[0]})).code,400);
});
test('opt-in provider sees fixed topic only; fallback remains no-write', async () => {
  const f = fixture({generic:true});
  const r = await f.request({messages:[{role:'assistant',content:'HISTORY SECRET'},{role:'user',content:'agendar Jane SENSITIVE CPF 123.456.789-10'}],context:{finance:'NEVER SEND'}});
  const sent = JSON.stringify(f.provider);
  assert.equal(r.code,200);
  assert.match(sent,/Tema genérico: agenda/);
  for (const marker of ['Jane','123.456','HISTORY SECRET','NEVER SEND',A]) assert.equal(sent.includes(marker),false);
  assert.equal(f.events.some(e=>e[0]==='from'&&['agendamentos','financeiro_config'].includes(e[1])),false);
  const fallback = await fixture({generic:true,providerDown:true}).request(chat('estoque'));
  assert.equal(fallback.code,200); assert.match(fallback.result.reply,/Nenhum item foi movimentado/);
  assert.equal(fallback.result.refreshApp,false);
});

test('preview checks canonical synthetic project before any client or auth lookup', async () => {
  const actual = 'https://xdncwmxjdqiwykbcaddd.supabase.co';
  const sandbox = 'https://abcdefghijklmnopqrst.supabase.co';
  for (const o of [{url:actual,testUrl:actual},{url:sandbox},{url:sandbox,testUrl:actual},{url:'https://supabase-proxy.invalid',testUrl:'https://supabase-proxy.invalid'}]) {
    const f = fixture({...o,vercelEnv:'preview'});
    const r = await f.request(chat('agenda'));
    assert.equal(r.code,503);
    assert.equal(f.events.length,0);
  }
  const f = fixture({url:sandbox,testUrl:sandbox+'/',vercelEnv:'preview'});
  assert.equal((await f.request(chat('estoque'))).code,200);
});
test('patient search selects scoped active names only, explicit query and cap', async () => {
  const f=fixture({generic:true});
  const r=await f.request(chat('buscar paciente Ana',A));
  assert.deepEqual(r.result.result,{ok:true,tipo:'pacientes',total:1,parcial:false,pacientes:[{nome:'Ana Exemplo'}]});
  for (const forbidden of ['unsafe-phone','unsafe-email','unsafe-history','Outra Clínica','Arquivada']) {
    assert.equal(JSON.stringify(r.result).includes(forbidden),false);
  }
  assert.equal(f.provider.length,0);
  const invalid=await f.request({action:'clinic_lookup',tool:{name:'buscar_paciente',args:{nome:'An%'}}});
  assert.equal(invalid.result.result.codigo,'nome_invalido');
  const capped=fixture({patients:Array.from({length:15},(_,i)=>({clinica_id:A,id:i,nome:'Ana Exemplo '+i}))});
  const result=(await capped.request(chat('buscar paciente Ana'))).result.result;
  assert.equal(result.total,10);
  assert.equal(result.parcial,true);
});
test('birthday card returns day and month only, without year or other clinic records', async () => {
  const f=fixture({generic:true});
  const r=await f.request(chat('aniversariantes mês 6',A));
  assert.deepEqual(r.result.result,{ok:true,tipo:'aniversariantes',mes:6,total:1,parcial:false,aniversariantes:[{nome:'Ana Exemplo',dia:12}]});
  assert.equal(JSON.stringify(r.result).includes('1993'),false);
  assert.equal(f.provider.length,0);
  const large=fixture({patients:Array.from({length:1001},(_,i)=>({clinica_id:A,id:i,nome:'Paciente '+i,nascimento:'1990-06-30'}))});
  const r2=await large.request({action:'clinic_lookup',tool:{name:'aniversariantes_mes',args:{mes:6}}});
  assert.equal(r2.result.result.total,30);
  assert.equal(r2.result.result.parcial,true);
});
test('overdue return intent directs to native review, never invents a recall list', async () => {
  const f=fixture({generic:true});
  const r=await f.request(chat('retornos atrasados'));
  assert.equal(r.result.result.ok,false);
  assert.equal(r.result.result.codigo,'revisao_nativa');
  assert.equal(r.result.proposals[0].target,'resgate');
  assert.equal(f.events.some(e=>e[0]==='from'&&e[1]==='agendamentos'),false);
  assert.equal(f.provider.length,0);
});
