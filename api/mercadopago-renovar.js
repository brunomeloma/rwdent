const { createClient } = require('@supabase/supabase-js');

// The documented subscription-creation contract does not expose an
// idempotency key. Reserve durably before POST and reconcile before retry.
// https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/create-preapproval/post
const PLANO_MENSAL_VALOR = 69.90;

function checkoutUrl(subscription, clinicId) {
  const plan = subscription.auto_recurring;
  if (String(subscription.external_reference) !== String(clinicId) || subscription.status !== 'pending' ||
      typeof subscription.id !== 'string' || !/^[\w-]+$/.test(subscription.id) ||
      Number(plan?.transaction_amount) !== PLANO_MENSAL_VALOR || plan?.currency_id !== 'BRL' ||
      Number(plan?.frequency) !== 1 || plan?.frequency_type !== 'months' || Number(plan?.free_trial?.frequency) > 0 ||
      (plan?.end_date && Date.parse(plan.end_date) <= Date.now())) return null;
  try {
    const url = new URL(subscription.init_point);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['www.mercadopago.com.br','www.mercadopago.com'].includes(url.hostname) ||
        !['/subscriptions/checkout','/subscriptions/checkout/'].includes(url.pathname) ||
        url.searchParams.get('preapproval_id') !== subscription.id) return null;
    return url.href;
  } catch { return null; }
}

async function getLiveSubscriptions(call, email, clinicId) {
  const page = await call('/preapproval/search?' + new URLSearchParams({payer_email:email, limit:'100'}));
  if (!Array.isArray(page.results) || !Number.isInteger(page.paging?.total) || page.paging.total !== page.results.length) {
    throw new Error('Busca de assinaturas incompleta');
  }
  return page.results.filter(sub => String(sub.external_reference) === String(clinicId) && sub.status !== 'cancelled');
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const cleanStr = s => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();
  const supabaseUrl    = cleanStr(process.env.SUPABASE_URL);
  const supabaseAnon   = cleanStr(process.env.SUPABASE_ANON_KEY);
  const serviceRoleKey = cleanStr(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const mpToken         = cleanStr(process.env.MERCADOPAGO_ACCESS_TOKEN);
  const appUrl           = cleanStr(process.env.APP_URL) || 'https://rwdent.com.br';

  if (!supabaseUrl || !supabaseAnon || !serviceRoleKey) {
    return res.status(500).json({ error: 'Servidor sem SUPABASE_SERVICE_ROLE_KEY configurada.' });
  }
  if (!mpToken) {
    return res.status(500).json({ error: 'Servidor sem MERCADOPAGO_ACCESS_TOKEN configurada.' });
  }

  const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const accessToken = cleanStr(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '');
  if (!accessToken) return res.status(401).json({ error: 'Faça login.' });

  const sbCaller = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } }
  });
  const { data: { user }, error: authErr } = await sbCaller.auth.getUser(accessToken);
  if (authErr || !user) return res.status(401).json({ error: 'Sessão inválida.' });


  const sbAdmin = createClient(supabaseUrl, serviceRoleKey);
  const blocked = () => res.status(409).json({
    error: 'Existe uma assinatura ou tentativa em análise. Confira com o responsável antes de contratar de novo.'
  });

  async function call(path, payload) {
    const response = await fetch('https://api.mercadopago.com' + path, {
      method: payload ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + mpToken, ...(payload ? {'Content-Type':'application/json'} : {}) },
      ...(payload ? {body: JSON.stringify(payload)} : {}),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('Mercado Pago HTTP ' + response.status);
    return response.json();
  }

  try {
    const {data:clinica,error:cliErr} = await sbAdmin.from('clinicas')
      .select('id,nome_cli,status,expira_em,mp_subscription_id').eq('user_id',user.id).maybeSingle();
    if (cliErr) throw cliErr;
    if (!clinica) return res.status(404).json({error:'Clínica não encontrada.'});

    const expiry = Date.parse(clinica.expira_em);
    if (clinica.status !== 'aprovado' || !Number.isFinite(expiry) || expiry > Date.now()) {
      return res.status(403).json({error:'A renovação só está disponível para clínicas aprovadas com acesso vencido.'});
    }
    if (!user.email || !user.email_confirmed_at) {
      return res.status(403).json({error:'Confirme o e-mail da conta para renovar.'});
    }

    const prior = clinica.mp_subscription_id;
    const live = await getLiveSubscriptions(call, user.email, clinica.id);
    if (live.length > 1) return blocked();
    let sub = null;

    if (prior) {
      const known = await call('/preapproval/' + encodeURIComponent(prior));
      if (String(known.id) !== String(prior) || String(known.external_reference) !== String(clinica.id)) return blocked();
      if (known.status === 'pending') {
        if (live.length && live[0].id !== known.id) return blocked();
        sub = known;
      } else if (known.status !== 'cancelled') return blocked();
    }

    if (!sub && live.length === 1) {
      sub = await call('/preapproval/' + encodeURIComponent(live[0].id));
      if (sub.id !== live[0].id) return blocked();
    }

    if (!sub) {
      const {error:reservationError} = await sbAdmin.from('rwdent_renewal_attempts')
        .insert({clinica_id:clinica.id,anterior_id:prior || ''});
      if (reservationError?.code === '23505') return blocked();
      if (reservationError) throw reservationError;

      sub = await call('/preapproval', {
        reason: ('Assinatura RWDent: ' + (clinica.nome_cli || 'Clínica')).slice(0,60),
        auto_recurring: {frequency:1,frequency_type:'months',transaction_amount:PLANO_MENSAL_VALOR,currency_id:'BRL'},
        back_url: appUrl,
        external_reference: String(clinica.id),
        payer_email: user.email,
        status: 'pending'
      });
    }

    const link = checkoutUrl(sub, clinica.id);
    if (!link) return blocked();
    if (sub.id !== prior) {
      let update = sbAdmin.from('clinicas').update({mp_subscription_id:sub.id,mp_trial_dias:null})
        .eq('id',clinica.id).eq('user_id',user.id).eq('status','aprovado').eq('expira_em',clinica.expira_em);
      update = prior ? update.eq('mp_subscription_id',prior) : update.is('mp_subscription_id',null);
      const {data:saved,error:saveErr} = await update.select('mp_subscription_id').maybeSingle();
      if (saveErr || saved?.mp_subscription_id !== sub.id) {
        // Keep the reservation: subsequent calls can only reconcile, not create a duplicate.
        throw new Error('Associação da assinatura não confirmada');
      }
    }
    return res.status(200).json({ok:true,link});
  } catch (error) {
    console.error('[mercadopago-renovar] renovação indisponível:', error?.code || error?.message || 'erro');
    return res.status(503).json({error:'Não foi possível confirmar este checkout. Aguarde ou fale com o responsável antes de tentar contratar novamente.'});
  }
};
