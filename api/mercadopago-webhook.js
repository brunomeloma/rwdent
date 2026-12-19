const { createClient } = require('@supabase/supabase-js');
const { createHmac, timingSafeEqual } = require('crypto');
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ID=/^[a-z0-9_-]{1,100}$/i;
const NUM=/^[0-9]{1,30}$/;
const MP='https://api.mercadopago.com';
const DAY=86400000;
const VALID_MODES=new Set(['payment','subscription_authorized_payment','preapproval','subscription_preapproval']);
const env=k=>String(process.env[k]||'').trim();
const cleanId=v=>(typeof v==='string'||Number.isSafeInteger(v))?String(v):'';

function signedEvent(req, secret){
  const signature=req.headers?.['x-signature'], reqId=req.headers?.['x-request-id'];
  const q=req.query||{}, b=req.body||{}, signedId=cleanId(q['data.id']);
  if(typeof signature!=='string'||signature.length>240||typeof reqId!=='string'||!/^[-a-z0-9_.]{1,150}$/i.test(reqId)||!ID.test(signedId)) return null;
  const parts=Object.create(null);
  for(const piece of signature.split(',')){
    const match=piece.trim().match(/^(ts|v1)=([a-f0-9]+)$/i);
    if(!match||Object.hasOwn(parts,match[1])) return null;
    parts[match[1]]=match[2];
  }
  if(!/^(?:[0-9]{10}|[0-9]{13})$/.test(parts.ts||'')||!/^[0-9a-f]{64}$/i.test(parts.v1||'')) return null;
  const eventTime=Number(parts.ts)*(parts.ts.length===10?1000:1);
  // Empresa/provedor deve testar a janela e novas tentativas na cópia.
  if(eventTime>Date.now()+5*60000||eventTime<Date.now()-DAY*7) return null;
  const manifest='id:'+signedId.toLowerCase()+';request-id:'+reqId+';ts:'+parts.ts+';';
  if(!timingSafeEqual(createHmac('sha256',secret).update(manifest).digest(),Buffer.from(parts.v1,'hex'))) return null;
  const bodyId=b.data?.id;
  if(bodyId!=null&&cleanId(bodyId).toLowerCase()!==signedId.toLowerCase()) return null;
  if(q.type&&b.type&&q.type!==b.type) return null;
  const type=q.type||b.type||'';
  if(typeof type!=='string') return null;
  return {id:signedId,type};
}
async function getMP(path, token){
  const r=await fetch(MP+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!r.ok) throw Error('Consulta do provedor indisponível.');
  return await r.json();
}
function invoiceMatches(d, expected){
  return cleanId(d?.id)===expected&&ID.test(cleanId(d?.preapproval_id));
}
function amount(v){
  if(!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(String(v??''))) return null;
  const x=Math.round(Number(v)*100);
  return Number.isSafeInteger(x)&&x>0?x:null;
}
function time(v){const x=typeof v==='string'?Date.parse(v):NaN;return Number.isFinite(x)&&x<=Date.now()+5*60000?x:null;}
function approvedPlan(d,id){
  return cleanId(d?.id).toLowerCase()===id.toLowerCase()&&UUID.test(d?.external_reference||'')
    &&d?.status==='authorized'&&d?.auto_recurring?.currency_id==='BRL'
    &&d?.auto_recurring?.frequency_type==='months'&&Number(d?.auto_recurring?.frequency)===1;
}
async function applyReceipt(sb, record){
  const {data,error}=await sb.rpc('rwdent_aplicar_evento_assinatura',record);
  if(error||!['aplicado','duplicado','fora_escopo','nao_trial'].includes(data)) throw Error('Não foi possível registrar o evento.');
  return data;
}
module.exports=async function handler(req,res){
  // A versão sem checkout mantém a integração de entrada desligada.
  // Só reativar após homologar o provedor e a migração de eventos, sem
  // reutilizar credenciais de produção em ambientes de teste.
  if(env('RWDENT_ENABLE_LEGACY_MP_WEBHOOK')!=='1'){
    res.setHeader('Content-Type','application/json');
    res.setHeader('Cache-Control','no-store');
    return res.status(410).json({code:'WEBHOOK_DESATIVADO',error:'Integração de pagamento desativada nesta versão.'});
  }
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST') return res.status(405).json({error:'Método não permitido.'});
  const secret=env('MERCADOPAGO_WEBHOOK_SECRET'), mpToken=env('MERCADOPAGO_ACCESS_TOKEN');
  const url=env('SUPABASE_URL'), key=env('SUPABASE_SERVICE_ROLE_KEY');
  if(!secret||!mpToken||!url||!key) return res.status(503).json({error:'Processamento indisponível.'});
  const event=signedEvent(req,secret);
  if(!event) return res.status(401).json({error:'Notificação não autenticada.'});
  if(!VALID_MODES.has(event.type)) return res.status(200).json({ok:true});
  try{
    const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    if(event.type==='preapproval'||event.type==='subscription_preapproval'){
      const sub=await getMP('/preapproval/'+encodeURIComponent(event.id),mpToken);
      if(!approvedPlan(sub,event.id)) return res.status(200).json({ok:true});
      const free=sub.auto_recurring.free_trial, inception=time(sub.date_created);
      if(inception===null||free?.frequency_type!=='days'||Number(free.frequency)!==3) return res.status(200).json({ok:true});
      await applyReceipt(sb,{
        p_clinica:sub.external_reference,p_assinatura:cleanId(sub.id),p_tipo:'trial',
        p_evento:cleanId(sub.id),p_inicio:new Date(inception).toISOString()
      });
      return res.status(200).json({ok:true});
    }
    if(!NUM.test(event.id)) return res.status(200).json({ok:true});
    // Liga o pagamento à fatura da assinatura retornada pela API do provedor.
    // Notificação de pagamento genérico/avulso nunca libera o acesso.
    let invoiceId=event.id;
    if(event.type==='payment'){
      const found=await getMP('/authorized_payments/search?payment_id='+encodeURIComponent(event.id)+'&limit=2',mpToken);
      const matches=Array.isArray(found?.results)?found.results.filter(x=>cleanId(x?.payment?.id)===event.id):[];
      if(matches.length!==1||!NUM.test(cleanId(matches[0].id))) return res.status(200).json({ok:true});
      invoiceId=cleanId(matches[0].id);
    }
    const invoice=await getMP('/authorized_payments/'+encodeURIComponent(invoiceId),mpToken);
    if(!invoiceMatches(invoice,invoiceId)) return res.status(200).json({ok:true});
    const paymentId=cleanId(invoice?.payment?.id), preapprovalId=cleanId(invoice.preapproval_id);
    if(!NUM.test(paymentId)||(event.type==='payment'&&event.id!==paymentId)) return res.status(200).json({ok:true});
    const pay=await getMP('/v1/payments/'+encodeURIComponent(paymentId),mpToken);
    const gross=amount(pay.transaction_amount), paidAt=time(pay.date_approved);
    if(cleanId(pay.id)!==paymentId||pay.status!=='approved'||pay.currency_id!=='BRL'
       ||gross===null||gross!==amount(invoice.transaction_amount)||invoice.currency_id!=='BRL'
       ||paidAt===null||Number(pay.transaction_amount_refunded||0)!==0
       ||(Array.isArray(pay.refunds)&&pay.refunds.length)) return res.status(200).json({ok:true});
    const sub=await getMP('/preapproval/'+encodeURIComponent(preapprovalId),mpToken);
    if(!approvedPlan(sub,preapprovalId)||amount(sub.auto_recurring.transaction_amount)!==gross) return res.status(200).json({ok:true});
    await applyReceipt(sb,{
      p_clinica:sub.external_reference,p_assinatura:cleanId(sub.id),p_tipo:'payment',
      p_evento:paymentId,p_inicio:new Date(paidAt).toISOString()
    });
    return res.status(200).json({ok:true});
  }catch(_){
    // Falha transitória não é confirmação; retorno 503 permite nova entrega.
    console.warn('[mp-webhook] indisponibilidade na confirmação de assinatura');
    return res.status(503).json({error:'Não foi possível confirmar o evento agora.'});
  }
};
