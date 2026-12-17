const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');

// Processa somente Webhooks assinados do Mercado Pago. IPN legado não permite
// validar a chave secreta e não é aceito. Antes de promover, confirmar no
// painel da mesma aplicação os tópicos Planos e assinaturas e Pagamentos,
// a URL deste endpoint e a entrega assinada dos tópicos no ambiente de teste.
// https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks

const DIAS_ACESSO_POR_CICLO = 31; // um pouco mais que 30 pra dar folga

function verificarAssinatura(req, secret, dataId) {
  const signature = req.headers?.['x-signature'];
  const requestId = req.headers?.['x-request-id'];
  if (typeof signature !== 'string' || typeof requestId !== 'string' ||
      !/^[a-z0-9._:-]+$/i.test(requestId) || typeof dataId !== 'string' ||
      !/^[a-z0-9_-]+$/i.test(dataId)) return false;
  const parts = new Map();
  for (const part of signature.split(',')) {
    const [key, value, extra] = part.split('=').map(v => v.trim());
    if (!key || !value || extra !== undefined || parts.has(key)) return false;
    parts.set(key, value);
  }
  const ts = parts.get('ts') || '';
  const v1 = parts.get('v1') || '';
  if (!/^\d{10,13}$/.test(ts) || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(v1, 'hex'));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const cleanStr = s => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();
  const supabaseUrl    = cleanStr(process.env.SUPABASE_URL);
  const serviceRoleKey = cleanStr(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const mpToken         = cleanStr(process.env.MERCADOPAGO_ACCESS_TOKEN);
  const webhookSecret    = cleanStr(process.env.MERCADOPAGO_WEBHOOK_SECRET);

  if (!supabaseUrl || !serviceRoleKey || !mpToken || !webhookSecret) {
    console.error('[mp-webhook] configuração obrigatória ausente.');
    return res.status(503).json({ ok: false });
  }

  const body = req.body || {};
  const query = req.query || {};
  const id = query['data.id'];
  if (!verificarAssinatura(req, webhookSecret, id) ||
      (body.data?.id != null && String(body.data.id).toLowerCase() !== id.toLowerCase())) {
    return res.status(401).json({ ok: false });
  }
  const tipo = body.type || query.type || '';
  if (body.type && query.type && body.type !== query.type) return res.status(400).json({ ok: false });
  if (!['subscription_preapproval', 'preapproval', 'payment', 'subscription_authorized_payment'].includes(tipo)) {
    return res.status(200).json({ ok: true });
  }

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
