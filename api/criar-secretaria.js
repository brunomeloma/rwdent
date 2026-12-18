const { createClient } = require('@supabase/supabase-js');

// Gestão do login da secretária. Só o DONO de uma clínica aprovada pode usar.
// Criar/remover usuário no Supabase Auth exige a service role, então isso vive
// aqui no servidor — mesmo padrão de api/admin-reset-demo-password.js.
//
// A clínica é SEMPRE a do dono autenticado (achada pelo user_id do token),
// nunca um id vindo do corpo da requisição — então não dá pra cadastrar
// secretária em clínica alheia.
//
// Ações:
//   { action:'listar' }                       -> lista as secretárias da clínica
//   { action:'criar', email, senha }          -> cria login e vincula como secretária
//   { action:'remover', userId }              -> desvincula (e desativa o login)

// Remove a "clínica fantasma" que o gatilho handle_new_user cria pra todo
// usuário novo. A secretária não deve ter clínica própria — ela usa a clínica
// do dono. Deleta SÓ clínicas do PRÓPRIO userId (a clínica real é do dono, com
// outro user_id, então nunca é tocada), junto do financeiro_config delas.
// Best-effort: falha aqui não quebra o fluxo (o login já funciona pelo vínculo).
async function limparClinicaFantasma(sbAdmin, userId) {
  try {
    const { data: fantasmas } = await sbAdmin
      .from('clinicas').select('id').eq('user_id', userId);
    for (const c of (fantasmas || [])) {
      try { await sbAdmin.from('financeiro_config').delete().eq('clinica_id', c.id); } catch (e) {}
      try { await sbAdmin.from('clinicas').delete().eq('id', c.id); } catch (e) {}
    }
  } catch (e) { console.error('[criar-secretaria] limparClinicaFantasma:', e.message); }
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const cleanStr = s => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();
  const supabaseUrl    = cleanStr(process.env.SUPABASE_URL);
  const supabaseAnon   = cleanStr(process.env.SUPABASE_ANON_KEY);
  const serviceRoleKey = cleanStr(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!supabaseUrl || !supabaseAnon || !serviceRoleKey) {
    return res.status(500).json({ error: 'Servidor sem SUPABASE_SERVICE_ROLE_KEY configurada.' });
  }

  const authHeader  = req.headers['authorization'] || '';
  const accessToken = cleanStr(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '');
  if (!accessToken) return res.status(401).json({ error: 'Faça login.' });

  // 1) Valida o token do chamador (respeita RLS).
  const sbCaller = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } }
  });
  const { data: { user }, error: authErr } = await sbCaller.auth.getUser(accessToken);
  if (authErr || !user) return res.status(401).json({ error: 'Sessão inválida.' });

  // 2) Confirma que o chamador é DONO de uma clínica aprovada. clinicaId sai
  //    daqui — nunca do corpo — então a ação só afeta a clínica dele.
  const sbAdmin = createClient(supabaseUrl, serviceRoleKey);
  const { data: clinica, error: cliErr } = await sbAdmin
    .from('clinicas').select('id, status, expira_em').eq('user_id', user.id).maybeSingle();
  if (cliErr) return res.status(500).json({ error: 'Erro ao buscar clínica: ' + cliErr.message });
  if (!clinica) return res.status(403).json({ error: 'Só o dono da clínica pode gerenciar secretárias.' });
  if (clinica.status !== 'aprovado') return res.status(403).json({ error: 'Clínica não está aprovada.' });
  if (clinica.expira_em && !(Date.parse(clinica.expira_em)>Date.now())) return res.status(403).json({ error: 'Acesso da clínica vencido. Renove a assinatura antes de gerenciar a equipe.' });

  // Defesa extra: quem é secretária (membro de alguma clínica) NUNCA gerencia
  // logins — nem que por algum motivo possua uma clínica-fantasma própria.
  const { data: vinculosDoSolicitante, error: vinculosError } = await sbAdmin
    .from('clinica_membros').select('clinica_id').eq('user_id', user.id).limit(1);
  if (vinculosError || !Array.isArray(vinculosDoSolicitante)) return res.status(503).json({ error: 'Não consegui validar a titularidade.' });
  if (vinculosDoSolicitante.length) return res.status(403).json({ error: 'Secretárias não podem gerenciar logins.' });

  const clinicaId = clinica.id;

  const { action, email, senha, userId, somenteLeitura } = req.body || {};
  const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);

  // ── LISTAR ────────────────────────────────────────────────────────────────
  if (action === 'listar') {
    const { data: membros, error } = await sbAdmin
      .from('clinica_membros')
      .select('user_id, papel, created_at, restringe_edicao_profissionais')
      .eq('clinica_id', clinicaId)
      .order('created_at', { ascending: true });
    if (error) return res.status(500).json({ error: 'Erro ao listar: ' + error.message });
    // Junta o e-mail de cada uma (via Auth admin).
    const lista = [];
    for (const m of (membros || [])) {
      let email = '';
      try {
        const { data: u } = await sbAdmin.auth.admin.getUserById(m.user_id);
        email = u?.user?.email || '';
      } catch (e) { /* mantém vazio */ }
      lista.push({ userId: m.user_id, email, papel: m.papel, criadoEm: m.created_at, profissionaisSomenteLeitura: m.restringe_edicao_profissionais === true });
    }
    return res.status(200).json({ ok: true, secretarias: lista });
  }

  // ── CRIAR ───────────────────────────────────────────────────────────────
  if (action === 'criar') {
    const emailLimpo = cleanStr(email).toLowerCase();
    const senhaLimpa = String(senha || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailLimpo)) {
      return res.status(400).json({ error: 'E-mail inválido.' });
    }
    if (senhaLimpa.length < 6) {
      return res.status(400).json({ error: 'A senha deve ter no mínimo 6 caracteres.' });
    }

    // Cria o usuário no Auth com e-mail já confirmado (é a dona quem cadastra).
    const { data: novo, error: cErr } = await sbAdmin.auth.admin.createUser({
      email: emailLimpo,
      password: senhaLimpa,
      email_confirm: true
    });

    if (cErr) {
      if (/already|registered|exists|duplicate/i.test(cErr.message || '')) {
        return res.status(409).json({ error: 'Este e-mail já tem uma conta. Use outro e-mail ou solicite suporte; nenhuma conta existente foi alterada.' });
      }
      return res.status(400).json({ error: 'Não foi possível criar o login.' });
    }
    const novoId = novo?.user?.id;
    if (!novoId) return res.status(500).json({ error: 'Login criado, mas não retornou id.' });

    // Vincula como secretária desta clínica.
    const { error: mErr } = await sbAdmin.from('clinica_membros')
      .insert({ user_id: novoId, clinica_id: clinicaId, papel: 'secretaria', restringe_edicao_profissionais: true });
    if (mErr) {
      // Desfaz o usuário órfão pra não deixar login sem vínculo.
      try { await sbAdmin.auth.admin.deleteUser(novoId); } catch (e) { /* ignora */ }
      return res.status(500).json({ error: 'Erro ao vincular secretária: ' + mErr.message });
    }

    // Remove a clínica-fantasma criada pelo gatilho pra ela (ela usa a do dono).
    await limparClinicaFantasma(sbAdmin, novoId);


    return res.status(200).json({ ok: true, userId: novoId, email: emailLimpo });
  }

  if (action === 'permissao-profissionais') {
    if (!uuid(userId) || userId === user.id || typeof somenteLeitura !== 'boolean') {
      return res.status(400).json({ error: 'Informe uma permissão válida.' });
    }
    const r = await sbAdmin.from('clinica_membros').update({ restringe_edicao_profissionais: somenteLeitura })
      .eq('clinica_id', clinicaId).eq('user_id', userId)
      .select('user_id, restringe_edicao_profissionais').maybeSingle();
    if (r.error) return res.status(503).json({ error: 'Não foi possível confirmar a permissão.' });
    if (r.data?.user_id !== userId) return res.status(404).json({ error: 'Pessoa não vinculada a esta clínica.' });
    return res.status(200).json({ ok: true, profissionaisSomenteLeitura: r.data.restringe_edicao_profissionais === true });
  }

  // ── TROCAR SENHA ────────────────────────────────────────────────────────
  // A senha antiga NÃO pode ser lida (fica só como hash no Auth) — então "caso
  // esqueça" a gente define uma NOVA. Só o dono, e só pra secretária DESTA
  // clínica.
  if (action === 'resetar-senha') {
    const alvo = cleanStr(userId);
    const senhaLimpa = String(senha || '');
    if (!uuid(alvo) || alvo===user.id) return res.status(400).json({ error: 'Usuário inválido.' });
    if (senhaLimpa.length < 6) return res.status(400).json({ error: 'A senha deve ter no mínimo 6 caracteres.' });
    // Nunca redefine a senha de um titular ou de uma conta compartilhada
    // com outro estabelecimento. Confirmações erradas falham fechadas.
    const [vinc, own] = await Promise.all([
      sbAdmin.from('clinica_membros').select('clinica_id').eq('user_id', alvo).limit(2),
      sbAdmin.from('clinicas').select('id').eq('user_id', alvo).limit(1)
    ]);
    if (vinc.error || own.error || !Array.isArray(vinc.data) || !Array.isArray(own.data)) {
      return res.status(503).json({ error: 'Não foi possível confirmar o vínculo.' });
    }
    if (!vinc.data.some(v => v.clinica_id === clinicaId)) return res.status(404).json({ error: 'Pessoa não vinculada a esta clínica.' });
    if (vinc.data.length !== 1 || own.data.length) return res.status(409).json({ error: 'Esta conta deve recuperar a própria senha.' });

    const { error: upErr } = await sbAdmin.auth.admin.updateUserById(alvo, { password: senhaLimpa });
    if (upErr) return res.status(500).json({ error: 'Erro ao trocar a senha: ' + upErr.message });

    return res.status(200).json({ ok: true });
  }

  // Remover somente o vínculo desta clínica. Nunca apagar Auth, banir ou
  // remover dados de uma conta que já existia.
  if (action === 'remover') {
    const alvo = cleanStr(userId);
    if (!uuid(alvo) || alvo===user.id) return res.status(400).json({ error: 'Usuário inválido.' });
    const r = await sbAdmin.from('clinica_membros').delete()
      .eq('clinica_id', clinicaId).eq('user_id', alvo)
      .select('user_id').maybeSingle();
    if (r.error) return res.status(503).json({ error: 'Não foi possível confirmar a remoção.' });
    if (r.data?.user_id !== alvo) return res.status(404).json({ error: 'Pessoa não vinculada a esta clínica.' });
    return res.status(200).json({ ok: true });
  }

  return res.status(400).json({ error: 'Ação inválida.' });
};
