const { createClient } = require('@supabase/supabase-js');
const webpush = require('web-push');
const { createHmac, timingSafeEqual } = require('node:crypto');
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


// CRON — roda de minuto em minuto (chamado por um agendador externo, ver o
// comentário no fim). Acha as consultas que começam dentro da antecedência
// que cada clínica escolheu (15/30/60min, em Configurações) e manda um push
// pra TODOS os aparelhos daquela clínica que ativaram notificações. Usa a
// service role (ignora RLS) e é protegido por um segredo, já que quem chama
// é uma máquina, não um usuário logado.
//
// Não manda o mesmo lembrete duas vezes: antes de enviar, "carimba" na tabela
// push_enviados; se já estiver carimbado, pula.

// Horário local de São Paulo (Brasil = UTC-3, sem horário de verão). Usa o
// fuso de verdade via Intl pra não errar se a regra mudar um dia.
function agoraSaoPaulo() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const p = {}; for (const part of fmt.formatToParts(new Date())) p[part.type] = part.value;
  return { data: `${p.year}-${p.month}-${p.day}`, minutos: (+p.hour) * 60 + (+p.minute) };
}

function horarioParaMinutos(h) {
  const m = String(h || '').match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return (+m[1]) * 60 + (+m[2]);
}

const JANELAS_VALIDAS = [15, 30, 60];
const STATUS_AGENDA = new Set(['agendado','confirmado']);
function cronAutenticado(headers, segredo) {
  const ts=headers?.['x-rwdent-cron-ts'], sig=headers?.['x-rwdent-cron-signature'];
  if(typeof ts==='string' && /^[0-9]{10}$/.test(ts)
      && Math.abs(Math.floor(Date.now()/1000)-Number(ts)) <= 120
      && typeof sig==='string' && /^[0-9a-f]{64}$/i.test(sig)){
    const esperado=createHmac('sha256',segredo).update('rwdent:enviar-lembretes:v1:'+ts).digest();
    return timingSafeEqual(Buffer.from(sig,'hex'),esperado);
  }
  // Janela de migração explicitamente opt-in: nunca aceita segredo na URL.
  const legacy=headers?.['x-cron-secret'];
  if(process.env.RWDENT_CRON_ALLOW_LEGACY_HEADER!=='1'||typeof legacy!=='string')return false;
  const a=Buffer.from(legacy),b=Buffer.from(segredo);
  return a.length===b.length&&timingSafeEqual(a,b);
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Método não permitido.' });

  const clean = s => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();
  const segredo = clean(process.env.LEMBRETES_SECRET);
  const supabaseUrl    = clean(process.env.SUPABASE_URL);
  const serviceRoleKey = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const vapidPublic    = clean(process.env.VAPID_PUBLIC_KEY);
  const vapidPrivate   = clean(process.env.VAPID_PRIVATE_KEY);
  const vapidSubject   = clean(process.env.VAPID_SUBJECT) || 'mailto:contato@rwdent.app';

  if (!segredo) return res.status(500).json({ error: 'LEMBRETES_SECRET não configurado.' });
  if (!supabaseUrl || !serviceRoleKey) return res.status(500).json({ error: 'Supabase não configurado.' });
  if (!vapidPublic || !vapidPrivate) return res.status(500).json({ error: 'Chaves VAPID não configuradas.' });

  if (!cronAutenticado(req.headers,segredo)) return res.status(401).json({ error: 'Não autorizado.' });

  try { webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate); }
  catch (_) { return res.status(503).json({error:'Notificações temporariamente indisponíveis.'}); }
  const sb = createClient(supabaseUrl, serviceRoleKey);

  const { data: hojeStr, minutos: agoraMin } = agoraSaoPaulo();
  const JANELA_MAX = Math.max(...JANELAS_VALIDAS); // maior antecedência possível (60min) — pré-filtro solto

  // Inclui a virada de dia sem misturar datas ou fuso de agenda.
  const amanhaStr=new Date(Date.parse(hojeStr+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const faltamMin=a=>{
    const m=horarioParaMinutos(a.horario);
    if(m===null)return NaN;
    return m-agoraMin+(a.data===amanhaStr?1440:0);
  };
  const { data: ags, error: agErr } = await sb
    .from('agendamentos')
    .select('id, data, horario, status, clinica_id')
    .in('data', [hojeStr, amanhaStr]);
  if (agErr) return res.status(500).json({ error: 'Erro ao ler agendamentos.' });

  const proximas = (ags || []).filter(a => {
    if(!STATUS_AGENDA.has(String(a.status||'agendado').trim().toLowerCase()))return false;
    const falta=faltamMin(a);
    return falta>=0 && falta<=JANELA_MAX;
  });

  const clinicaIds = [...new Set(proximas.map(a => a.clinica_id).filter(Boolean))];
  const ativas = new Map();
  if (clinicaIds.length) {
    const { data, error } = await sb.from('clinicas')
      .select('id, user_id, status, expira_em, lembrete_minutos').in('id', clinicaIds);
    if (error) return res.status(503).json({ error: 'Erro ao conferir clínicas ativas.' });
    for (const c of (data || [])) {
      if (c.status === 'aprovado' && (c.expira_em == null || Date.parse(c.expira_em) > Date.now())) {
        ativas.set(c.id, c);
      }
    }
  }
  const janelaDaClinica = id => {
    const min = ativas.get(id)?.lembrete_minutos;
    return JANELAS_VALIDAS.includes(min) ? min : 15;
  };
  const candidatas = proximas.filter(a => ativas.has(a.clinica_id) &&
    faltamMin(a) <= janelaDaClinica(a.clinica_id));

  let enviados = 0, semAssinatura = 0, jaEnviados = 0, mortas = 0, erros = 0;
  const subsPorClinica = new Map();
  const dispositivosMortos=new Set();
  async function assinaturasDaClinica(clinicaId) {
    if (subsPorClinica.has(clinicaId)) return subsPorClinica.get(clinicaId);
    const cli = ativas.get(clinicaId);
    const { data: subs, error: subsErr } = await sb.from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth').eq('clinica_id', clinicaId);
    if(subsErr||!Array.isArray(subs)) throw new Error('Erro ao conferir dispositivos.');
    const dispositivos=subs.filter(s=>typeof s.user_id==='string' && s.user_id && endpointValido(s.endpoint));
    const users=[...new Set(dispositivos.map(s=>s.user_id))], autorizados=new Set();
    // A identidade de equipe só opera em uma clínica, igual ao login.
    for(let i=0;i<users.length;i+=100){
      const lote=users.slice(i,i+100);
      const { data: vinc, error: vincErr }=await sb.from('clinica_membros').select('user_id, clinica_id, papel').in('user_id',lote);
      if(vincErr||!Array.isArray(vinc)||vinc.length>=1000) throw new Error('Erro ao conferir destinatários autorizados.');
      for(const id of lote){
        const pessoais=vinc.filter(v=>v.user_id===id);
        if((pessoais.length===0&&cli.user_id===id)
            ||(pessoais.length===1&&pessoais[0].clinica_id===clinicaId&&pessoais[0].papel==='secretaria'))autorizados.add(id);
      }
    }
    const seguras=dispositivos.filter(s=>autorizados.has(s.user_id));
    subsPorClinica.set(clinicaId, seguras);
    return seguras;
  }

  for (const a of candidatas) {
    let subs;
    try { subs = await assinaturasDaClinica(a.clinica_id); }
    catch (_) { erros++; continue; }
    subs=subs.filter(s=>!dispositivosMortos.has(s.id));
    if (!subs.length) { semAssinatura++; continue; }
    // Uma consulta só recebe um lembrete, ainda que a antecedência mude.
    const tipo = 'agenda';
    const anterior = await sb.from('push_enviados').select('agendamento_id').eq('agendamento_id',a.id).limit(1);
    if(anterior.error||!Array.isArray(anterior.data)){ erros++; continue; }
    if(anterior.data.length){ jaEnviados++; continue; }

    // RESERVA atômica (INSERT com chave única): se duas execuções caírem no
    // mesmo instante — o robô automático de 1 em 1 minuto E uma checagem
    // manual, por exemplo — só UMA consegue inserir; a outra recebe erro de
    // duplicidade (23505) e desiste na hora, sem mandar push nenhum. Isso é o
    // que evita a consulta receber a notificação 2x.
    const { error: reservaErr } = await sb.from('push_enviados')
      .insert({ agendamento_id: a.id, tipo });
    if (reservaErr) {
      if (reservaErr.code === '23505') jaEnviados++; else erros++;
      continue;
    }

    // Na tela bloqueada não há nome, consulta, profissional, horário ou identificador de paciente.
    const payload = JSON.stringify({ title: 'RWDent', body: 'Você tem um lembrete na agenda.' });

    let algumSucesso = false, algumPendente = false;

    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload, { TTL: 300, timeout: 5000 }
        );
        enviados++;
        algumSucesso = true;
      } catch (e) {
        const status = e && e.statusCode;
        if (status === 404 || status === 410) {
          // Aparelho não aceita mais (desinstalou/limpou) -> remove de vez.
          dispositivosMortos.add(s.id);
          try {
            await sb.from('push_subscriptions').delete().eq('id',s.id).eq('user_id',s.user_id)
              .eq('endpoint',s.endpoint).eq('p256dh',s.p256dh).eq('auth',s.auth);
          } catch (_) {}
          mortas++;
        } else {
          // Qualquer outro erro (ex: chave VAPID errada = 401/403, rede, etc.)
          // fica registrado no retorno E tenta de novo no próximo minuto.
          algumPendente = true;
          erros++;
          console.error('[enviar-lembretes] falha no envio:', Number.isInteger(status) ? status : 'sem status');
        }
      }
    }

    // A reserva já foi feita no início (é o que trava duplicidade). Só
    // precisa desfazer se NADA deu certo e ainda sobrou pendência real (erro
    // que não é 404/410) — aí libera pra tentar de novo no próximo minuto.
    // Se teve sucesso, ou só sobrou aparelho morto (sem mais o que tentar), a
    // reserva fica valendo como "concluído".
    if (!algumSucesso && algumPendente) {
      await sb.from('push_enviados').delete().eq('agendamento_id', a.id).eq('tipo', tipo);
    }
  }

  return res.status(erros ? 503 : 200).json({
    ok: !erros, hora: `${hojeStr} ${String(Math.floor(agoraMin/60)).padStart(2,'0')}:${String(agoraMin%60).padStart(2,'0')}`,
    candidatas: candidatas.length, enviados, jaEnviados, semAssinatura, mortas,
    erros
  });
};
