'use strict';
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { OpenAI } = require('openai');

const ACTIONS = Object.freeze({
  abrir_agenda: ['Revisar na agenda', 'calendario'],
  abrir_pacientes: ['Revisar em pacientes', 'pacientes'],
  abrir_orcamentos: ['Revisar orçamento do paciente', 'pacientes'],
  abrir_vendas: ['Revisar em vendas', 'vendas_fin'],
  abrir_estoque: ['Revisar no estoque', 'estoque_fin'],
  abrir_insumos: ['Revisar em materiais', 'materiais_fin'],
  abrir_procedimentos: ['Revisar procedimentos e preços', 'procedimentos_fin'],
  abrir_retornos: ['Revisar retornos no sistema', 'resgate']
});
const routes = Object.freeze({
  agenda: ['abrir_agenda', 'Na agenda, escolha o dia e o horário e confira a disponibilidade do profissional. Só confirme depois de revisar os dados.'],
  pacientes: ['abrir_pacientes', 'Em Pacientes, procure ou cadastre a pessoa na tela da clínica. Não cole prontuários ou contatos no chat.'],
  orcamentos: ['abrir_orcamentos', 'Revise o orçamento no sistema: selecione os procedimentos e dentes, confira as condições e só então salve. Não alterei valores.'],
  vendas: ['abrir_vendas', 'Revise a venda e a forma de pagamento no sistema antes de registrar qualquer alteração. Não fiz lançamentos.'],
  estoque: ['abrir_estoque', 'Confira o material, a quantidade e a unidade no estoque. Se for nota fiscal, revise a leitura antes de confirmar a entrada. Nenhum item foi movimentado.'],
  procedimentos: ['abrir_procedimentos', 'Abra Procedimentos para conferir os preços cadastrados. O assistente não altera tabela, taxas ou receitas.'],
  insumos: ['abrir_insumos', 'Abra Materiais para conferir a unidade, o custo e a receita do procedimento. Nenhum valor ou insumo foi alterado.']
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TTL = 300_000;
const limits = new Map();

function active(c) {
  return !!(c && c.status === 'aprovado' && (c.expira_em == null || Date.parse(c.expira_em) > Date.now()));
}
function limited(id) {
  const now = Date.now();
  const times = (limits.get(id) || []).filter(n => n > now - 60_000);
  if (times.length >= 20) return true;
  if (limits.size > 1000) limits.delete(limits.keys().next().value);
  limits.set(id, [...times, now]);
  return false;
}
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const plain = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
function env(name) { return (process.env[name] || '').trim(); }
function previewUsesIsolatedProject() {
  // On Vercel, selectors are platform-set. Fail closed on previews and any
  // nonproduction Vercel runtime with an unknown deployment target.
  const target = env('VERCEL_ENV');
  if (target !== 'preview' && !(env('VERCEL') === '1' && target !== 'production')) return true;
  const server = env('SUPABASE_URL').replace(/\/$/, '');
  const expected = env('RWDENT_AI_TEST_SUPABASE_URL').replace(/\/$/, '');
  const canonical = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(server);
  return !!canonical && canonical[1] !== 'xdncwmxjdqiwykbcaddd' && server === expected;
}
function signingKey() {
  const secret = env('RWDENT_AI_PROPOSAL_SECRET');
  return Buffer.byteLength(secret, 'utf8') >= 32 ? secret : null;
}

async function authorize(req, requestedClinic) {
  const raw = req.headers?.authorization;
  const token = typeof raw === 'string' ? /^Bearer ([\w.=-]+)$/i.exec(raw)?.[1] : null;
  if (!token || token.length > 4096) return { status: 401 };
  const url = env('SUPABASE_URL'), anon = env('SUPABASE_ANON_KEY');
  if (!url || !anon) return { status: 503 };
  const sb = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } }
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user?.id) return { status: 401 };
  const actor = data.user.id;
  const { data: memberships, error: memberErr } = await sb.from('clinica_membros')
    .select('clinica_id,papel').eq('user_id', actor).eq('papel', 'secretaria').limit(2);
  if (memberErr || !Array.isArray(memberships)) return { status: 503 };
  if (memberships.length > 1) return { status: 403 };
  let clinic;
  const membership = memberships[0];
  if (membership && (!requestedClinic || membership.clinica_id === requestedClinic)) {
    // Status read via scoped bootstrap, never someone's full clinicas record.
    const r = await sb.rpc('rwdent_minha_clinica_v2');
    const rows = r.data;
    if (r.error) return { status: 503 };
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== membership.clinica_id) return { status: 403 };
    clinic = rows[0];
  } else {
    const r = await sb.from('clinicas').select('id,status,expira_em').eq('user_id', actor).maybeSingle();
    if (r.error) return { status: 503 };
    clinic = r.data;
  }
  if (!active(clinic) || (requestedClinic && requestedClinic !== clinic.id)) return { status: 403 };
  return { sb, actor, clinicId: clinic.id };
}

function classify(message) {
  const msg = message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(estoque|nota fiscal|inventario|nf-e|kit)\b/.test(msg)) return 'estoque';
  if (/\b(agendar|agenda|consulta|horario|remarcar|retorno|agendamento)\b/.test(msg)) return 'agenda';
  if (/\b(orcamento|orcamentos|orcar)\b/.test(msg)) return 'orcamentos';
  if (/\b(venda|vendas|pagamento|recebimento|baixar|taxa|parcelamento)\b/.test(msg)) return 'vendas';
  if (/\b(insumo|insumos|materiais|material|receita)\b/.test(msg)) return 'insumos';
  if (/\b(procedimento|preco|precos)\b/.test(msg)) return 'procedimentos';
  if (/\b(paciente|pacientes|cadastro|prontuario|anamnese)\b/.test(msg)) return 'pacientes';
  return null;
}

function mac(secret, stamp, nonce, scope, action, label, target, args) {
  return createHmac('sha256', secret)
    .update(JSON.stringify(['rwdent:ai:navigation:v1', stamp, nonce, scope.actor, scope.clinicId, action, label, target, args]))
    .digest('base64url');
}
function propose(secret, scope, action) {
  const stamp = String(Date.now() + TTL), nonce = randomBytes(18).toString('base64url');
  const [label, target] = ACTIONS[action];
  const args = {};
  const id = [stamp, nonce, mac(secret, stamp, nonce, scope, action, label, target, args)].join('.');
  return { id, action, label, target, args };
}
function verifyProposal(secret, scope, p) {
  if (!plain(p) || Object.keys(p).length !== 5 || typeof p.action !== 'string' || !has(ACTIONS, p.action) || !plain(p.args) || Object.keys(p.args).length) return null;
  const [label, target] = ACTIONS[p.action];
  if (p.label !== label || p.target !== target || typeof p.id !== 'string') return null;
  const m = /^(\d{13})\.([A-Za-z0-9_-]{24})\.([A-Za-z0-9_-]{43})$/.exec(p.id);
  const now = Date.now();
  if (!m || Number(m[1]) <= now || Number(m[1]) > now + TTL) return null;
  const expected = mac(secret, m[1], m[2], scope, p.action, label, target, {});
  if (!timingSafeEqual(Buffer.from(m[3], 'ascii'), Buffer.from(expected, 'ascii'))) return null;
  // Read-only proof of navigation: retries can only yield the same tab. No reservation needed.
  return { action: p.action, target, args: {} };
}

async function genericGuide(topic) {
  if (!topic || env('RWDENT_AI_GENERIC_GUIDES') !== '1') return null;
  // The provider receives only a fixed topic, no user message, history, tool output or records.
  const configs = [
    ['GROQ_API_KEY', 'https://api.groq.com/openai/v1', env('GROQ_MODEL') || 'openai/gpt-oss-20b'],
    ['CEREBRAS_API_KEY', 'https://api.cerebras.ai/v1', 'gpt-oss-120b'],
    ['GEMINI_API_KEY', 'https://generativelanguage.googleapis.com/v1beta/openai/', 'gemini-3.5-flash-lite']
  ].filter(([key]) => !!env(key));
  if (!configs.length) return null;
  try {
    const { createProviderBudget, createCompletion } = require('../lib/ai-provider-policy');
    const clients = {}, candidates = [];
    for (const [key, baseURL, model] of configs.slice(0, 2)) {
      clients[key] = new OpenAI({ apiKey: env(key), baseURL, timeout: 3500, maxRetries: 0 });
      candidates.push({ prov: key, model });
    }
    const { resp } = await createCompletion({
      clients, candidates, budget: createProviderBudget({ totalMs: 7000, perAttemptMs: 3500, maxAttempts: 2 }),
      params: { messages: [
        { role: 'system', content: 'Responda em português em até 2 frases de texto simples. Dê apenas orientação genérica de organização do trabalho de uma clínica odontológica. Não dê diagnóstico, orientação clínica, jurídica ou financeira. Não diga que realizou algo, não invente preços, resultados ou recursos. Não inclua links.' },
        { role: 'user', content: 'Tema genérico: ' + topic }
      ] }
    });
    const raw = resp?.choices?.[0]?.message?.content;
    if (typeof raw === 'string' && raw.trim() && !/[<>]|https?:|www\./i.test(raw)) return raw.trim().slice(0, 350);
  } catch (_) { /* deterministic fallback, no provider/request logging */ }
  return null;
}

function validDay(value) {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function clinicDay(tomorrow) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const d = new Date(parts.year + '-' + parts.month + '-' + parts.day + 'T12:00:00Z');
  if (tomorrow) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function localRead(message) {
  const short = message.trim().replace(/[?!.]+$/, '');
  const patient = /^(?:buscar|procurar|encontrar)\s+(?:o\s+|a\s+)?paciente\s+(.+)$/iu.exec(short);
  if (patient) return { name: 'buscar_paciente', args: { nome: patient[1] } };
  const birthday = /^(?:(?:ver|mostrar)\s+)?aniversariantes(?:\s+(?:do\s+m[eê]s|(?:do\s+)?m[eê]s\s+(\d{1,2})))?$/iu.exec(short);
  if (birthday) return { name: 'aniversariantes_mes', args: birthday[1] ? { mes: Number(birthday[1]) } : {} };
  if (/^(?:(?:ver|mostrar)\s+)?retornos atrasados$/iu.test(short)) return { name: 'retornos_atrasados', args: {} };
  const day = /^(?:(?:mostrar|mostre|ver|veja|consultar|consulte)\s+(?:a\s+)?)?agenda(?:\s+(?:de\s+)?(hoje|amanhã|amanha|20\d{2}-\d{2}-\d{2}))?$/i.exec(short);
  if (day) {
    const time = (day[1] || 'hoje').toLowerCase();
    if (!['hoje', 'amanhã', 'amanha'].includes(time) && !validDay(time)) return null;
    return { name: 'ver_agenda', args: { data: validDay(time) ? time : clinicDay(time !== 'hoje') } };
  }
  const price = /^(?:(?:qual (?:é|e) o )?preço (?:de |da |do )?|quanto custa\s+)([\p{L}\p{N} ()-]{2,80})$/iu.exec(short);
  if (price) return { name: 'buscar_preco_procedimento', args: { nome: price[1].trim() } };
  return null;
}

async function readAgenda(scope, day) {
  if (!validDay(day)) return { ok: false, codigo: 'data_invalida', mensagem: 'Informe uma data válida.' };
  const { data, error } = await scope.sb.from('agendamentos').select('horario')
    .eq('clinica_id', scope.clinicId).eq('data', day).order('horario').limit(101);
  if (error || !Array.isArray(data)) return { ok: false, codigo: 'agenda_indisponivel', mensagem: 'Não consegui consultar a agenda.' };
  const counts = new Map();
  for (const item of data.slice(0, 100)) {
    const time = typeof item.horario === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(item.horario.trim()) : null;
    if (!time) continue;
    const slot = time[1] + ':' + time[2];
    counts.set(slot, (counts.get(slot) || 0) + 1);
  }
  return { ok: true, tipo: 'agenda', data: day, total: Math.min(data.length, 100), parcial: data.length > 100,
    horarios: [...counts].map(([hora, quantidade]) => ({ hora, quantidade })),
    mensagem: 'Horários com registros. Disponibilidade, cancelamentos e profissional devem ser conferidos na agenda.' };
}

const MAX_PATIENT_RESULTS = 10;
const MAX_BIRTHDAY_RESULTS = 30;
const BIRTHDAY_SCAN_CAP = 1000;

async function readPatient(scope, name) {
  const query = typeof name === 'string' ? name.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  // Exclude SQL/LIKE/PostgREST wildcard/filter syntax and numbers, so phone/CPF
  // cannot be used accidentally. Only display names leave this narrow query.
  if (query.length > 80 || !/^[\p{L}\p{M} .’'-]+$/u.test(query) || (query.match(/\p{L}/gu) || []).length < 3) {
    return { ok: false, codigo: 'nome_invalido', mensagem: 'Informe pelo menos três letras do nome, sem telefone ou CPF.' };
  }
  const r = await scope.sb.from('pacientes').select('nome').eq('clinica_id', scope.clinicId)
    .or('arquivado.eq.false,arquivado.is.null')
    .ilike('nome', '%' + query + '%').order('nome').order('id').limit(MAX_PATIENT_RESULTS + 1);
  if (r.error || !Array.isArray(r.data)) return { ok: false, codigo: 'pacientes_indisponiveis', mensagem: 'Não consegui consultar pacientes.' };
  const pacientes = r.data.slice(0, MAX_PATIENT_RESULTS).map(p => ({ nome: String(p.nome).slice(0, 200) }));
  return { ok: true, tipo: 'pacientes', total: pacientes.length, parcial: r.data.length > MAX_PATIENT_RESULTS, pacientes };
}

async function readBirthdays(scope, requested) {
  const mes = requested == null ? Number(clinicDay(false).slice(5, 7)) : requested;
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    return { ok: false, codigo: 'mes_invalido', mensagem: 'Informe um mês de 1 a 12.' };
  }
  // PostgREST cannot filter by EXTRACT(MONTH) on this existing schema. Read
  // bounded pages under RLS, do not expose birth years, and mark incomplete scans.
  const anivers = [];
  const page = 250;
  let scannedAll = false;
  for (let start = 0; start <= BIRTHDAY_SCAN_CAP; start += page) {
    const size = Math.min(page, BIRTHDAY_SCAN_CAP + 1 - start);
    const r = await scope.sb.from('pacientes').select('nome,nascimento').eq('clinica_id', scope.clinicId)
      .or('arquivado.eq.false,arquivado.is.null').not('nascimento', 'is', null)
      .order('id').range(start, start + size - 1);
    if (r.error || !Array.isArray(r.data)) return { ok: false, codigo: 'aniversarios_indisponiveis', mensagem: 'Não consegui consultar aniversários.' };
    if (start < BIRTHDAY_SCAN_CAP) {
      for (const row of r.data) {
        const match = /^(?:\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(row.nascimento);
        if (match && Number(match[1]) === mes) anivers.push({ nome: String(row.nome).slice(0, 200), dia: Number(match[2]) });
      }
    }
    if (r.data.length < size) { scannedAll = true; break; }
  }
  anivers.sort((a, b) => a.dia - b.dia || a.nome.localeCompare(b.nome, 'pt-BR'));
  const aniversariantes = anivers.slice(0, MAX_BIRTHDAY_RESULTS);
  return { ok: true, tipo: 'aniversariantes', mes, total: aniversariantes.length,
    parcial: !scannedAll || anivers.length > MAX_BIRTHDAY_RESULTS, aniversariantes };
}

async function clinicLookup(scope, tool) {
  if (!plain(tool) || typeof tool.name !== 'string') return null;
  const columns = {
    buscar_preco_procedimento: 'procs',
    consultar_estoque: 'mats,estoque',
    rascunho_orcamento: 'procs,taxas_cfg'
  };
  if (!plain(tool.args)) return null;
  if (tool.name === 'ver_agenda') return readAgenda(scope, tool.args.data);
  if (tool.name === 'buscar_paciente') return readPatient(scope, tool.args.nome);
  if (tool.name === 'aniversariantes_mes') return readBirthdays(scope, tool.args.mes);
  if (tool.name === 'retornos_atrasados') return { ok: false, codigo: 'revisao_nativa', tela: 'resgate',
    mensagem: 'Revise os retornos na tela Resgate. A agenda isolada não confirma quem foi atendido e quem já tem retorno válido.' };
  if (!has(columns, tool.name)) return null;
  const r = await scope.sb.from('financeiro_config').select(columns[tool.name]).eq('clinica_id', scope.clinicId)
    .order('updated_at', { ascending: false }).limit(1);
  if (r.error) return { ok: false, error: 'Não consegui consultar os dados desta clínica.' };
  const { executeClinicTool } = require('../lib/ai-clinic-tools');
  return executeClinicTool(tool.name, tool.args, r.data?.[0] || {});
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  if (!previewUsesIsolatedProject()) return res.status(503).json({ error: 'Assistente desativado nesta prévia até conectar um banco de testes isolado.' });
  const body = req.body;
  if (!plain(body)) return res.status(400).json({ error: 'Requisição inválida.' });
  if (body.clinicId != null && (typeof body.clinicId !== 'string' || !UUID.test(body.clinicId))) {
    return res.status(400).json({ error: 'Identificador de clínica inválido.' });
  }
  try {
    const scope = await authorize(req, body.clinicId);
    if (scope.status) return res.status(scope.status).json({
      error: scope.status === 401 ? 'Faça login para usar o assistente.' :
        scope.status === 403 ? 'O assistente não está disponível para esta clínica.' :
        'Não foi possível confirmar o acesso à clínica.'
    });
    if (limited(scope.actor)) return res.status(429).json({ error: 'Muitas mensagens em pouco tempo. Aguarde um instante.' });

    const secret = signingKey();
    if (body.action === 'review_proposal') {
      if (!secret) return res.status(503).json({ error: 'Os atalhos do assistente estão desativados.' });
      const navigation = verifyProposal(secret, scope, body.proposal);
      if (!navigation) return res.status(409).json({ error: 'A proposta perdeu a validade. Peça novamente.' });
      return res.status(200).json({ ok: true, navigation, refreshApp: false });
    }
    if (body.action === 'clinic_lookup') {
      const result = await clinicLookup(scope, body.tool);
      if (!result) return res.status(400).json({ error: 'Consulta inválida.' });
      return res.status(200).json({ result, refreshApp: false });
    }
    if (body.action != null) return res.status(400).json({ error: 'Ação inválida.' });

    // Inspect only the most recent user message locally. No client context/finance snapshot is trusted.
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 32) {
      return res.status(400).json({ error: 'Requisição inválida.' });
    }
    const last = body.messages.at(-1);
    if (last?.role !== 'user' || typeof last.content !== 'string' || !last.content.trim() || last.content.length > 2000) {
      return res.status(400).json({ error: 'Escreva uma mensagem de até 2.000 caracteres.' });
    }
    const lookup = localRead(last.content);
    if (lookup) {
      const result = await clinicLookup(scope, lookup);
      const patientActions = {
        buscar_paciente: ['abrir_pacientes', 'Veja os resultados da busca por nome. Para informações completas, abra a tela Pacientes.'],
        aniversariantes_mes: ['abrir_pacientes', 'Mostro só nome e dia. Se a lista estiver marcada como parcial, confirme os demais na tela do sistema.'],
        retornos_atrasados: ['abrir_retornos', 'Revise os retornos na tela Resgate. Não usei agendamentos antigos como prova de atendimento.']
      };
      if (has(patientActions, lookup.name)) {
        const [action, success] = patientActions[lookup.name];
        const reply = result?.ok ? success : (result?.mensagem || success);
        return res.status(200).json({ reply, result, refreshApp: false, proposals: secret ? [propose(secret, scope, action)] : [] });
      }
      const action = lookup.name === 'ver_agenda' ? 'abrir_agenda' : 'abrir_procedimentos';
      const reply = !result?.ok ? (result?.mensagem || 'Não consegui confirmar essa informação. Confira no sistema.') :
        lookup.name === 'ver_agenda' ? 'Estes são os horários com registros na sua agenda, sem dados dos pacientes.' :
          'Este é o preço cadastrado. Nenhum valor foi recalculado ou alterado.';
      return res.status(200).json({ reply, result, refreshApp: false, proposals: secret ? [propose(secret, scope, action)] : [] });
    }
    const topic = classify(last.content);
    if (!topic) return res.status(200).json({
      reply: 'Posso ajudar a revisar agenda, pacientes, orçamentos, vendas, insumos ou estoque. Diga qual área você quer abrir, sem dados pessoais.',
      refreshApp: false
    });
    const [action, fallback] = routes[topic];
    const guide = await genericGuide(topic);
    const reply = guide ? fallback + '\n\nDica geral: ' + guide : fallback;
    const proposals = secret ? [propose(secret, scope, action)] : [];
    return res.status(200).json({ reply, refreshApp: false, proposals });
  } catch (_) {
    // Never log JWT, identifiers, request content, provider errors or clinic data.
    return res.status(503).json({ error: 'O assistente está indisponível no momento.' });
  }
};
