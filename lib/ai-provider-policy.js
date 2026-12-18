'use strict';

const {performance} = require('node:perf_hooks');

class AiProviderPolicyError extends Error {
  constructor(code, status=503) {
    super(code === 'rate_limited' ? 'Provedores no limite de uso.' : 'Assistente temporariamente indisponível.');
    this.name = 'AiProviderPolicyError';
    this.code = code;
    this.status = status;
  }
}

function createProviderBudget({now=()=>performance.now(), signal, totalMs=42000, perAttemptMs=10000, maxAttempts=7}={}) {
  const bounded = (value, max) => Number.isFinite(value) ? Math.max(1,Math.min(max,Math.trunc(value))) : max;
  const deadline = now() + bounded(totalMs,42000);
  let attempts = bounded(maxAttempts,7);
  return {
    signal,
    nextTimeout(){
      if (!attempts || signal?.aborted) return 0;
      const left = Math.floor(deadline - now());
      if (left < 1) return 0;
      attempts--;
      return Math.min(left,bounded(perAttemptMs,10000));
    }
  };
}

async function timedCall(action, timeout, callerSignal) {
  if (callerSignal?.aborted) throw new AiProviderPolicyError('cancelled');
  const controller = new AbortController();
  let timer;
  let cancel;
  try {
    const stop = new Promise((_, reject) => {
      cancel = (code) => {
        reject(new AiProviderPolicyError(code));
        controller.abort();
      };
      timer = setTimeout(() => cancel('timeout'), timeout);
    });
    const onAbort = () => cancel('cancelled');
    callerSignal?.addEventListener('abort',onAbort,{once:true});
    try {
      // A hard timer ends the attempt even if a client ignores AbortSignal.
      return await Promise.race([stop, Promise.resolve().then(() => action(controller.signal))]);
    } finally { callerSignal?.removeEventListener('abort',onAbort); }
  } finally { clearTimeout(timer); }
}

async function createCompletion({clients,candidates,params,budget}) {
  if (!budget) throw new AiProviderPolicyError('missing_budget');
  const seen = new Map();
  let failed=0, rateLimited=0;
  for (const {prov,model,extra} of candidates || []) {
    const client = clients?.[prov];
    if (!client || typeof prov !== 'string' || typeof model !== 'string' || !model) continue;
    const models = seen.get(prov) || new Set();
    if (models.has(model)) continue;
    models.add(model); seen.set(prov,models);
    const timeout = budget.nextTimeout();
    if (!timeout) break;
    try {
      const resp = await timedCall(signal => client.chat.completions.create({
        ...extra, ...params, model
      }, {signal, timeout, maxRetries:0}),timeout,budget.signal);
      const choice = resp?.choices?.[0];
      const message = choice?.message;
      const hasCalls = Array.isArray(message?.tool_calls) && message.tool_calls.length > 0;
      if (!message || (hasCalls && (!params.tools?.length || choice.finish_reason !== 'tool_calls')) ||
          (!hasCalls && (choice.finish_reason === 'tool_calls' ||
            typeof message.content !== 'string' || !message.content.trim()))) {
        throw new AiProviderPolicyError('invalid_response');
      }
      return {resp,model:prov+'/'+model};
    } catch (e) {
      if (budget.signal?.aborted) throw new AiProviderPolicyError('cancelled');
      failed++;
      if (e?.status === 429) rateLimited++;
      // No raw provider exceptions, content, request IDs or clinic IDs are logged.
    }
  }
  if (failed && failed === rateLimited) throw new AiProviderPolicyError('rate_limited',429);
  throw new AiProviderPolicyError('unavailable');
}

const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

function validIso(value) {
  const parsed = new Date(value + 'T12:00:00.000Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}
function localClinicDate(now, plusDays) {
  const parts = new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).formatToParts(now);
  const part = type => parts.find(p => p.type === type)?.value;
  const year = Number(new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric'}).format(now));
  return new Date(Date.UTC(year,Number(part('month'))-1,Number(part('day'))+plusDays,12)).toISOString().slice(0,10);
}

function classifyClinicShortcut(input, now=new Date()) {
  if (typeof input !== 'string' || input.length > 120 || /[\r\n]/.test(input)) return null;
  const raw = input.trim().replace(/[?.!]+$/,'').trim();
  const text = normalize(raw).replace(/\s+/g,' ');
  const agenda = text.match(/^(?:(?:mostre|mostrar|ver|consultar) (?:a )?)?(?:minha )?agenda(?: (?:de |para |do dia )?(hoje|amanha|\d{4}-\d{2}-\d{2}))?$/) ||
    text.match(/^(?:o que (?:eu )?tenho|quais (?:sao )?(?:as )?consultas) (hoje|amanha)$/);
  if (agenda) {
    const when = agenda[1] || 'hoje';
    const iso = /^[0-9]/.test(when) ? when : localClinicDate(now,when==='amanha'?1:0);
    return validIso(iso) ? {kind:'tool',name:'ver_agenda',args:{data:iso}} : null;
  }
  const price = raw.match(/^(?:qual (?:é )?o (?:preço|valor) d[eoau]|quanto custa(?: (?:um|uma|a|o))?|(?:preço|valor) d[eoau])\s+([\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+){0,7})$/iu);
  if (price && !/\b(?:e|ou|agend[ae]|cancel[ae]|adicion[ae]|vend[ae]|compre|exclu[ai])\b/.test(normalize(price[1]))) {
    return {kind:'procedurePrice',query:price[1].trim()};
  }
  if (/^(?:(?:onde (?:fica|vejo)|como (?:vejo|consulto)|(?:ver|consultar|mostrar)) (?:o |meu )?)?estoque$/.test(text) ||
      /^(?:quanto|quant[oas]+) (?:tem|temos|ha) (?:d[eoas] )?[a-z0-9]+(?: [a-z0-9]+){0,5} (?:no|em) estoque$/.test(text)) {
    if (!/\b(?:e|ou|adicion[ae]|cancele|exclu[ai])\b/.test(text)) return {kind:'stockHelp'};
  }
  return null;
}

module.exports = {AiProviderPolicyError, createProviderBudget, createCompletion, classifyClinicShortcut};
