const { createClient } = require('@supabase/supabase-js');
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ID=/^[a-z0-9_-]{1,100}$/i;
const MONTHLY=69.90, TRIAL=3;
const env=k=>String(process.env[k]||'').trim();
function checkoutUrl(value){
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/(^|\.)mercadopago\.com(?:\.br)?$/i.test(u.hostname)?u.href:null;
  }catch(_){return null;}
}
async function provider(path,token,options={}){
  const res=await fetch('https://api.mercadopago.com'+path,{
    ...options,headers:{Authorization:'Bearer '+token,...options.headers},
    redirect:'error',signal:AbortSignal.timeout(8000)
  });
  const data=await res.json().catch(()=>null);
  return {ok:res.ok,status:res.status,data};
}
function makeHandler(mode){
 return async function handler(req,res){
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  const error=(status,msg)=>res.status(status).json({error:msg});
  if(req.method!=='POST') return error(405,'Método não permitido.');
  const url=env('SUPABASE_URL'), anon=env('SUPABASE_ANON_KEY'), service=env('SUPABASE_SERVICE_ROLE_KEY');
  const mpToken=env('MERCADOPAGO_ACCESS_TOKEN');
  if(!url||!anon||!service||!mpToken) return error(503,'Assinatura temporariamente indisponível.');
  const auth=req.headers?.authorization;
  const token=typeof auth==='string'&&auth.startsWith('Bearer ')?auth.slice(7).trim():'';
  if(!token) return error(401,'Faça login.');
  try{
    const clientOptions={auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:'Bearer '+token}}};
    const caller=createClient(url,anon,clientOptions);
    const user=await caller.auth.getUser(token);
    if(user.error||!user.data?.user) return error(401,'Sessão inválida.');
    const userId=user.data.user.id;
    const sb=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const membership=await sb.from('clinica_membros').select('clinica_id').eq('user_id',userId).limit(1);
    if(membership.error||!Array.isArray(membership.data)) return error(503,'Não foi possível conferir a titularidade.');
    if(membership.data.length) return error(403,'Somente o titular pode gerenciar a assinatura.');
    const admin=mode==='admin';
    const b=req.body||{};
    if(admin){
      const a=await caller.rpc('rwdent_is_admin');
      if(a.error||a.data!==true) return error(403,'Acesso negado.');
      if(!UUID.test(b.clinicaId||'')||(b.trial!=null&&typeof b.trial!=='boolean')) return error(400,'Informe a clínica e o tipo de assinatura.');
    }
    const row=await sb.from('clinicas')
      .select('id, nome_cli, email, user_id, status, expira_em, mp_subscription_id, mp_trial_dias')
      .eq(admin?'id':'user_id',admin?b.clinicaId:userId).maybeSingle();
    if(row.error) return error(503,'Não foi possível conferir a clínica.');
    const cli=row.data;
    if(!cli||!UUID.test(cli.id||'')) return error(404,'Clínica não encontrada.');
    if(!['aprovado','pendente'].includes(cli.status)) return error(403,'Acesso revogado. Fale com o suporte antes de contratar.');
    if(!admin&&(cli.user_id!==userId||cli.status!=='aprovado'||!cli.expira_em||!(Date.parse(cli.expira_em)<=Date.now()))){
      return error(409,'A renovação direta só fica disponível ao titular quando o acesso vence.');
    }
    const trial=admin&&b.trial===true;
    if(trial&&(cli.status!=='pendente'||cli.mp_subscription_id||cli.mp_trial_dias)){
      return error(409,'O teste pelo Mercado Pago só pode ser iniciado no primeiro cadastro pendente.');
    }
    const pred=cli.mp_subscription_id;
    if(pred!=null){
      if(typeof pred!=='string'||!ID.test(pred)) return error(409,'Existe uma assinatura que precisa ser verificada no suporte.');
      const previous=await provider('/preapproval/'+encodeURIComponent(pred),mpToken);
      if(!previous.ok||previous.data?.id!==pred||previous.data?.external_reference!==cli.id){
        return error(503,'Não foi possível conferir a assinatura anterior. Não foi criado um novo link.');
      }
      if(previous.data.status!=='cancelled'){
        const message=previous.data.status==='pending'
          ? 'Já há um link pendente. Use o link existente ou peça ao suporte para conferir a assinatura no Mercado Pago.'
          : 'Já existe uma assinatura que não foi cancelada. Confira no Mercado Pago antes de gerar outro link.';
        return error(409,message);
      }
    }
    // Validate local prerequisites before taking the durable reservation.
    let appUrl;
    try { appUrl=new URL(env('APP_URL')||'https://rwdent.com.br'); }
    catch { return error(503,'Endereço de retorno indisponível.'); }
    if(appUrl.protocol!=='https:'||appUrl.username||appUrl.password||appUrl.port) return error(503,'Endereço de retorno indisponível.');
    if(typeof cli.email!=='string'||!/^\S+@\S+\.\S+$/.test(cli.email.trim())) return error(400,'Informe um e-mail válido para a clínica antes de gerar a assinatura.');
    // Reserva durável antes da chamada externa. No caso ambíguo, não tentar
    // outro POST sem conciliar se o provedor efetivamente criou o checkout.
    const lock=await sb.from('rwdent_renewal_attempts').insert({clinica_id:cli.id,anterior_id:pred??'__primeira__'});
    if(lock.error){
      if(lock.error.code==='23505') return error(409,'Já há uma solicitação de assinatura para esta clínica. Confira com o suporte antes de tentar novamente.');
      return error(503,'Não foi possível reservar a operação. Nenhum novo link foi criado.');
    }
    const auto_recurring={frequency:1,frequency_type:'months',transaction_amount:MONTHLY,currency_id:'BRL'};
    if(trial) auto_recurring.free_trial={frequency:TRIAL,frequency_type:'days'};
    const payload={
      reason:trial?'RWDent — Teste grátis 3 dias':'Assinatura mensal RWDent',
      auto_recurring,back_url:appUrl.origin,external_reference:cli.id,status:'pending'
    };
    payload.payer_email=cli.email.trim();
    const created=await provider('/preapproval',mpToken,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
    });
    const next=created.data, link=checkoutUrl(next?.init_point);
    if(!created.ok||typeof next?.id!=='string'||!ID.test(next.id)||!link){
      // No sensitive provider details, credentials, patient identifiers or raw response bodies in logs.
      const http=Number.isInteger(created.status)?created.status:0;
      const reason=http===400?'request_rejected':http===401||http===403?'provider_authorization':http===429?'provider_rate_limit':http>=500?'provider_unavailable':created.ok?'invalid_checkout':'provider_unknown';
      console.warn('[billing] checkout not confirmed', {http,reason,hasId:typeof next?.id==='string',hasLink:typeof next?.init_point==='string'});
      return error(502,'Não foi possível confirmar o link. Antes de tentar outro, peça ao suporte para conferir a solicitação.');
    }
    let commit=sb.from('clinicas').update({mp_subscription_id:next.id,mp_trial_dias:trial?TRIAL:null})
      .eq('id',cli.id).eq('user_id',cli.user_id).eq('status',cli.status);
    commit=pred==null?commit.is('mp_subscription_id',null):commit.eq('mp_subscription_id',pred);
    const saved=await commit.select('id,mp_subscription_id').maybeSingle();
    if(saved.error||saved.data?.id!==cli.id||saved.data.mp_subscription_id!==next.id){
      return error(503,'O link não foi entregue porque o vínculo não pôde ser confirmado. Peça ao suporte para revisar a solicitação.');
    }
    return res.status(200).json({ok:true,link,preapprovalId:next.id});
  }catch(_){
    console.warn('[billing] não foi possível confirmar a operação de assinatura');
    return error(503,'Não foi possível concluir a assinatura. Se o link não apareceu, peça ao suporte para conferir antes de tentar novamente.');
  }
 };
}
module.exports={makeHandler};
