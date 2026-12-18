const { createClient } = require('@supabase/supabase-js');

// Guarda (ou remove) a "assinatura de push" de um aparelho — o endereço pra
// onde o servidor manda a notificação. Cada aparelho que ativa notificações
// chama isto com { action:'salvar', subscription }. Sair/desativar chama
// { action:'remover', endpoint }.
//
// A clínica é descoberta pelo TOKEN do usuário (membro primeiro, senão dono) —
// nunca vem do corpo — então um aparelho só recebe lembretes da clínica certa.

function endpointValido(ep) {
  if (typeof ep !== 'string' || ep.length > 2048) return false;
  try {
    const u = new URL(ep);
    const h = u.hostname;
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && !u.hash &&
      (h === 'fcm.googleapis.com' || h === 'android.googleapis.com' ||
       h === 'updates.push.services.mozilla.com' || h === 'push.services.mozilla.com' ||
       h === 'web.push.apple.com' || h.endsWith('.push.apple.com') ||
       h === 'notify.windows.com' || h.endsWith('.notify.windows.com'));
  } catch (_) { return false; }
}

function ativo(cli) {
  return cli?.status === 'aprovado' && (cli.expira_em == null || Date.parse(cli.expira_em) > Date.now());
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const cleanStr = s => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();
  const supabaseUrl    = cleanStr(process.env.SUPABASE_URL);
  const supabaseAnon   = cleanStr(process.env.SUPABASE_ANON_KEY);
  const serviceRoleKey = cleanStr(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!supabaseUrl || !supabaseAnon || !serviceRoleKey) {
    return res.status(500).json({ error: 'Servidor sem chaves do Supabase configuradas.' });
  }

  const authHeader  = typeof req.headers?.authorization==='string'?req.headers.authorization:'';
  const accessToken = cleanStr(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '');
  if (!accessToken) return res.status(401).json({ error: 'Faça login.' });

  const sbCaller = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } }
  });
  const { data: { user } = {}, error: authErr } = await sbCaller.auth.getUser(accessToken);
  if (authErr || !user) return res.status(401).json({ error: 'Sessão inválida.' });

  const sbAdmin = createClient(supabaseUrl, serviceRoleKey);

  const { action, subscription, endpoint } = req.body || {};

  // ── REMOVER ───────────────────────────────────────────────────────────────
  if (action === 'remover') {
    const ep = String(endpoint || (subscription && subscription.endpoint) || '');
    if (!ep || ep.length > 2048) return res.status(400).json({ error: 'endpoint obrigatório.' });
    // Só remove uma assinatura DO PRÓPRIO usuário (trava anti-abuso).
    const { error } = await sbAdmin.from('push_subscriptions').delete().eq('endpoint', ep).eq('user_id', user.id);
    if (error) return res.status(500).json({ error: 'Não foi possível remover a assinatura.' });
    return res.status(200).json({ ok: true });
  }

  // ── SALVAR ────────────────────────────────────────────────────────────────
  if (action === 'salvar') {
    const sub = subscription || {};
    const ep  = String(sub.endpoint || '');
    const p256dh = sub.keys && sub.keys.p256dh;
    const auth   = sub.keys && sub.keys.auth;
    if (!endpointValido(ep) || typeof p256dh !== 'string' || typeof auth !== 'string' ||
        !/^[A-Za-z0-9_-]{87}=?$/.test(p256dh) || !/^[A-Za-z0-9_-]{22}(?:==)?$/.test(auth)) {
      return res.status(400).json({ error: 'Assinatura inválida.' });
    }

    // Dispositivo vinculado à única clínica operacional selecionável no app atual.
    const { data: vinc, error: vincErr } = await sbAdmin.from('clinica_membros')
      .select('clinica_id,papel').eq('user_id', user.id).limit(2);
    if (vincErr || !Array.isArray(vinc)) return res.status(503).json({ error: 'Não foi possível conferir o vínculo.' });
    if (vinc.length > 1 || (vinc.length===1 && vinc[0].papel!=='secretaria')) return res.status(409).json({ error: 'Seleção de clínica necessária.' });
    let q = sbAdmin.from('clinicas').select('id, status, expira_em');
    q = vinc?.length ? q.eq('id', vinc[0].clinica_id) : q.eq('user_id', user.id);
    const { data: cli, error: cliErr } = await q.maybeSingle();
    if (cliErr) return res.status(503).json({ error: 'Não foi possível conferir a clínica.' });
    if (!ativo(cli)) return res.status(403).json({ error: 'Clínica sem acesso ativo.' });
    const clinicaId = cli.id;

    const changes = {
      clinica_id: clinicaId,
      p256dh,
      auth,
      user_agent: cleanStr(req.headers['user-agent'] || '').slice(0, 300)
    };
    // Nunca transferir automaticamente um endpoint já associado a outra conta.
    // O cliente deve cancelar localmente e criar nova assinatura ao trocar de conta.
    const { error: insertErr } = await sbAdmin.from('push_subscriptions').insert({
      ...changes, endpoint: ep, user_id: user.id
    });
    if (insertErr) {
      if (insertErr.code !== '23505') return res.status(500).json({ error: 'Erro ao salvar assinatura.' });
      const { data, error } = await sbAdmin.from('push_subscriptions').update(changes)
        .eq('endpoint', ep).eq('user_id', user.id).select('endpoint').maybeSingle();
      if (error) return res.status(500).json({ error: 'Erro ao atualizar assinatura.' });
      if (!data) return res.status(409).json({ code: 'PUSH_REATIVAR', error: 'Desative e reative as notificações neste aparelho.' });
    }

    return res.status(200).json({ ok: true, clinicaId });
  }

  return res.status(400).json({ error: 'Ação inválida.' });
};
