const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');

// Recebe os avisos do Mercado Pago (assinatura autorizada, pagamento
// mensal aprovado, etc.) e aprova a clínica sozinho — sem admin precisar
// clicar em nada. Segurança em duas camadas:
// 1) Verifica a assinatura HMAC do cabeçalho x-signature (MERCADOPAGO_WEBHOOK_SECRET)
//    — mas só como alerta/log, nunca bloqueia sozinha (se o formato mudar
//    e a verificação falhar por bug nosso, não pode travar pagamento real).
// 2) A decisão de verdade NUNCA confia no conteúdo do aviso em si — sempre
//    busca o estado real de volta na API do Mercado Pago usando o Access
//    Token antes de liberar qualquer clínica. Essa é a proteção que
//    realmente importa.
//
// Configurar em Mercado Pago → Developers → sua aplicação → Webhooks:
// URL de produção = https://SEU-DOMINIO/api/mercadopago-webhook
// Eventos: "Planos e assinaturas" (preapproval) e "Pagamentos" (payment).

const DIAS_ACESSO_POR_CICLO = 31; // um pouco mais que 30 pra dar folga

function verificarAssinatura(req, secret) {
  try {
    if (!secret) return null;
    const xSignature = req.headers['x-signature'];
    const xRequestId = req.headers['x-request-id'];
    if (!xSignature || !xRequestId) return null;
    const partes = {};
    xSignature.split(',').forEach(p => {
      const [k, v] = p.split('=');
      if (k && v) partes[k.trim()] = v.trim();
    });
    if (!partes.ts || !partes.v1) return null;
    const dataId = (req.query && req.query['data.id']) || '';
    const manifest = `id:${String(dataId).toLowerCase()};request-id:${xRequestId};ts:${partes.ts};`;
    const hash = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
    return hash === partes.v1;
  } catch (e) {
    console.error('[mp-webhook] erro ao verificar assinatura:', e.message);
    return null;
  }
}

module.exports = async function handler(req, res) {
  // Mercado Pago espera 200 rápido — responde cedo e loga qualquer
  // problema, em vez de deixar a requisição pendurada.
  const cleanStr = s => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();
  const supabaseUrl    = cleanStr(process.env.SUPABASE_URL);
  const serviceRoleKey = cleanStr(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const mpToken         = cleanStr(process.env.MERCADOPAGO_ACCESS_TOKEN);
  const webhookSecret    = cleanStr(process.env.MERCADOPAGO_WEBHOOK_SECRET);

  if (!supabaseUrl || !serviceRoleKey || !mpToken) {
    console.error('[mp-webhook] variáveis de ambiente ausentes.');
    return res.status(200).json({ ok: true }); // sempre 200 pro MP não ficar retentando à toa
  }

  // assinaturaOk: true = bateu | false = presente e NÃO bateu (bloqueia) |
  // null = inconclusivo (sem secret configurado, ou aviso sem os cabeçalhos
  // de assinatura — formato IPN antigo às vezes não manda) — nesse caso
  // deixa passar, já que não dá pra concluir nada. Endpoint já estável há
  // um tempo, então uma assinatura presente e errada agora é motivo real
  // pra bloquear, não só logar (achado em pentest interno).
  const assinaturaOk = verificarAssinatura(req, webhookSecret);
  if (assinaturaOk === false) {
    console.warn('[mp-webhook] BLOQUEADO: assinatura x-signature presente mas não bateu — aviso não é genuíno, ignorando.');
    return res.status(200).json({ ok: true }); // 200 pro MP não reenviar, mas não processa nada
  }

  const body = req.body || {};
  const query = req.query || {};
  // Mercado Pago manda o tipo/id tanto no corpo (Webhooks novos) quanto
  // via querystring (formato IPN mais antigo) — cobre os dois.
  const tipo = body.type || body.topic || query.type || query.topic || '';
  const id   = (body.data && body.data.id) || query.id || query['data.id'] || '';

  console.log(`[mp-webhook] recebido: tipo=${tipo} id=${id} assinaturaOk=${assinaturaOk}`);
  if (!id) return res.status(200).json({ ok: true });

  const sbAdmin = createClient(supabaseUrl, serviceRoleKey);

  try {
    if (tipo === 'preapproval' || tipo === 'subscription_preapproval') {
      await tratarPreapproval(sbAdmin, mpToken, id);
    } else if (tipo === 'payment') {
      await tratarPagamento(sbAdmin, mpToken, id);
    } else if (tipo === 'subscription_authorized_payment') {
      const invoice = await mpGet(mpToken, '/authorized_payments/' + encodeURIComponent(id));
      if (invoice?.payment?.id && invoice.preapproval_id) {
        await tratarPagamento(sbAdmin, mpToken, invoice.payment.id, invoice.preapproval_id);
      }
    } else {
      console.log(`[mp-webhook] tipo não tratado: ${tipo}`);
    }
  } catch (e) {
    console.error('[mp-webhook] erro ao processar:', e.message);
  }

  return res.status(200).json({ ok: true });
};

async function mpGet(token, path) {
  const response = await fetch('https://api.mercadopago.com' + path, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!response.ok) throw new Error('Mercado Pago: HTTP ' + response.status);
  return response.json();
}

async function liberarClinica(sb, subscription, originDate, days, isPaid) {
  const base = Date.parse(originDate);
  if (!Number.isFinite(base) || base > Date.now() + 5 * 60 * 1000) return;
  const ends = base + days * 86400000;
  if (ends <= Date.now()) return;
  const expira = new Date(ends).toISOString();
  const change = {status:'aprovado', expira_em:expira};
  if (isPaid) change.mp_trial_dias = null;
  // Condições atômicas no UPDATE: não revoga Pix, não reduz validade,
  // não reabre acesso revogado e não aceita assinatura substituída.
  const {error} = await sb.from('clinicas').update(change)
    .eq('id', subscription.external_reference).eq('mp_subscription_id', String(subscription.id))
    .neq('status', 'rejeitado')
    .or('and(status.neq.aprovado,expira_em.is.null),expira_em.lt.' + expira);
  if (error) throw error;
}

async function tratarPreapproval(sb, token, id) {
  const sub = await mpGet(token, '/preapproval/' + encodeURIComponent(id));
  if (sub.status !== 'authorized' || !sub.external_reference || String(sub.id) !== String(id)) return;
  const {data:clinic,error} = await sb.from('clinicas').select('mp_trial_dias')
    .eq('id', sub.external_reference).eq('mp_subscription_id', String(sub.id)).maybeSingle();
  if (error) throw error;
  const days = Number(clinic?.mp_trial_dias);
  // Autorização de cartão sem cobrança não comprova mensalidade paga.
  if (!Number.isInteger(days) || days < 1 || days > 31) return;
  await liberarClinica(sb, sub, sub.date_created, days + 1, false);
}

async function tratarPagamento(sb, token, id, preapprovalId) {
  const payment = await mpGet(token, '/v1/payments/' + encodeURIComponent(id));
  if (payment.status !== 'approved' || String(payment.id) !== String(id)) return;
  if (!preapprovalId) {
    const linked = await mpGet(token, '/authorized_payments/search?payment_id=' + encodeURIComponent(id));
    const matched = Array.isArray(linked.results) && linked.results.find(x => String(x.payment?.id) === String(id));
    preapprovalId = matched?.preapproval_id;
  }
  if (!preapprovalId) return;
  const sub = await mpGet(token, '/preapproval/' + encodeURIComponent(preapprovalId));
  if (sub.status !== 'authorized' || String(sub.id) !== String(preapprovalId) || !sub.external_reference) return;
  if (payment.external_reference && String(payment.external_reference) !== String(sub.external_reference)) return;
  const amount = sub.auto_recurring?.transaction_amount;
  const currency = sub.auto_recurring?.currency_id;
  const cents = v => Math.round(Number(v) * 100);
  if (currency !== 'BRL' || payment.currency_id !== currency || !(cents(amount) > 0) ||
      cents(payment.transaction_amount) !== cents(amount) || Number(payment.transaction_amount_refunded || 0) > 0) return;
  await liberarClinica(sb, sub, payment.date_approved, DIAS_ACESSO_POR_CICLO, true);
}
