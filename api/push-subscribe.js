const { createClient } = require('@supabase/supabase-js');
const webpush = require('web-push');
const { createECDH,timingSafeEqual } = require('node:crypto');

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

function vapidValida(publica,privada){
  if(!/^[A-Za-z0-9_-]{87}$/.test(publica)||!/^[A-Za-z0-9_-]{43}$/.test(privada))return false;
  try{
    const pem=createECDH('prime256v1');
    pem.setPrivateKey(Buffer.from(privada,'base64url'));
    return timingSafeEqual(pem.getPublicKey(),Buffer.from(publica,'base64url'));
  }catch(_){return false;}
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

  if(!['salvar','preparar','teste'].includes(action)){
    return res.status(400).json({error:'Ação inválida.'});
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


  const chavePublica=cleanStr(process.env.VAPID_PUBLIC_KEY).replace(/=+$/,'');
  const chavePrivada=cleanStr(process.env.VAPID_PRIVATE_KEY).replace(/=+$/,'');
  if(action==='preparar'){
    if(!vapidValida(chavePublica,chavePrivada)){
      return res.status(503).json({error:'Notificações ainda não configuradas.'});
    }
    return res.status(200).json({ok:true,clinicaId,chavePublica});
  }
  if(action==='teste'){
    // O cliente só identifica sua própria inscrição. O destino efetivamente
    // utilizado é o registro do banco para a sessão desta clínica, não o body.
    const ep=typeof subscription?.endpoint==='string'?subscription.endpoint:'';
    const p256dh=subscription?.keys?.p256dh, auth=subscription?.keys?.auth;
    if(!endpointValido(ep)||!/^[A-Za-z0-9_-]{87}=?$/.test(typeof p256dh==='string'?p256dh:'')
       ||!/^[A-Za-z0-9_-]{22}(?:==)?$/.test(typeof auth==='string'?auth:'')){
      return res.status(400).json({error:'Inscrição do aparelho inválida.'});
    }
    const got=await sbAdmin.from('push_subscriptions').select('id,endpoint,p256dh,auth')
      .eq('user_id',user.id).eq('clinica_id',clinicaId).eq('endpoint',ep).maybeSingle();
    if(got.error)return res.status(503).json({error:'Não foi possível conferir este aparelho.'});
    const sub=got.data;
    if(!sub||!endpointValido(sub.endpoint)||sub.endpoint!==ep||sub.p256dh!==p256dh||sub.auth!==auth){
      return res.status(404).json({error:'Ative os lembretes neste aparelho antes do teste.'});
    }
    const assunto=cleanStr(process.env.VAPID_SUBJECT)||'mailto:contato@rwdent.app';
    if(!vapidValida(chavePublica,chavePrivada)){
      return res.status(503).json({error:'Notificações ainda não configuradas.'});
    }
    try{ webpush.setVapidDetails(assunto,chavePublica,chavePrivada); }
    catch(_){ return res.status(503).json({error:'Notificações ainda não configuradas.'}); }
    const reserva=await sbAdmin.rpc('rwdent_reservar_teste_push',{p_usuario:user.id});
    if(reserva.error||typeof reserva.data!=='boolean'){
      return res.status(503).json({error:'O teste ainda não está disponível neste ambiente.'});
    }
    if(!reserva.data){
      res.setHeader('Retry-After','60');
      return res.status(429).json({error:'Aguarde um minuto entre os testes.'});
    }
    try{
      await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},
        JSON.stringify({type:'rwdent-teste'}),{TTL:60,timeout:5000});
      return res.status(200).json({ok:true,aceito:true});
    }catch(e){
      if(e?.statusCode===404||e?.statusCode===410){
        try{
          await sbAdmin.from('push_subscriptions').delete().eq('id',sub.id).eq('user_id',user.id)
            .eq('clinica_id',clinicaId).eq('endpoint',sub.endpoint).eq('p256dh',sub.p256dh).eq('auth',sub.auth);
        }catch(_){}
        return res.status(410).json({code:'PUSH_REATIVAR',error:'A inscrição expirou. Desative e ative de novo neste aparelho.'});
      }
      return res.status(502).json({error:'O provedor de notificações não confirmou o teste.'});
    }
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
