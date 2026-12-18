'use strict';
const {createHmac}=require('node:crypto');
const {isIP}=require('node:net');
const id=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const codes={ok:[200,'OK'],invalid:[400,'Confira os dados informados.'],forbidden:[403,'Acesso não autorizado.'],
 unavailable:[404,'Link ou registro indisponível.'],conflict:[409,'O horário não está mais disponível ou o pedido mudou.'],
 limit:[409,'Limite de horários ativos atingido.'],rate:[429,'Muitas tentativas. Aguarde um minuto.']};
function settings(env){
 if(env.RWDENT_BOOKING_ENABLED!=='true'||typeof env.RWDENT_BOOKING_RATE_SECRET!=='string'||env.RWDENT_BOOKING_RATE_SECRET.length<32)return null;
 const root=env.SUPABASE_URL?.replace(/\/$/,''), origin=env.RWDENT_BOOKING_ORIGIN;
 try{for(const v of [root,origin]){const u=new URL(v);if(u.origin!==v||u.protocol!=='https:')return null;}}catch{return null;}
 if(!env.SUPABASE_ANON_KEY||!env.SUPABASE_SERVICE_ROLE_KEY)return null;
 return {root,origin,secret:env.RWDENT_BOOKING_RATE_SECRET,anon:env.SUPABASE_ANON_KEY,service:env.SUPABASE_SERVICE_ROLE_KEY,vercel:env.VERCEL==='1'};
}
function handler({env=process.env,request=globalThis.fetch}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
  const fail=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST'){res.setHeader('Allow','POST');return fail(405,'Método não permitido.');}
  const cfg=settings(env);
  if(!cfg)return fail(503,'Agendamento online não habilitado.');
  if(req.headers?.origin!==cfg.origin)return fail(403,'Origem não autorizada.');
  if(!/^application\/json(?:;|$)/i.test(req.headers?.['content-type']||'')||Number(req.headers?.['content-length']||0)>2048)return fail(400,'Solicitação inválida.');
  let b=req.body;
  try{if(Buffer.isBuffer(b))b=b.toString('utf8');
   if(typeof b==='string'){if(Buffer.byteLength(b)>2048)return fail(400,'Solicitação inválida.');b=JSON.parse(b);}
   if(!b||typeof b!=='object'||Array.isArray(b)||Buffer.byteLength(JSON.stringify(b))>2048)return fail(400,'Solicitação inválida.');
  }catch{return fail(400,'Solicitação inválida.');}
  const h=s=>createHmac('sha256',cfg.secret).update(s).digest('hex');
  let rpc,params;
  try{
   if(b.mode==='public'){
    if(!id(b.code)||!['listar','solicitar','estado'].includes(b.action)||(b.action!=='listar'&&!id(b.key)))return fail(400,codes.invalid[1]);
    const ip=req.headers['x-vercel-forwarded-for'];
    if(!cfg.vercel||typeof ip!=='string'||!isIP(ip))return fail(503,'Proteção de acesso indisponível.');
    let nome=null,fone=null,slot=null;
    if(b.action==='solicitar'){
     if(!id(b.slot)||typeof b.name!=='string'||typeof b.phone!=='string')return fail(400,codes.invalid[1]);
     nome=b.name.trim().normalize('NFC');fone=b.phone.replace(/\D/g,'');
     if(fone.length>=12&&fone.startsWith('55'))fone=fone.slice(2);
     if(nome.length<2||nome.length>80||/[\p{Cc}\p{Cf}]/u.test(nome)||!/^[1-9][1-9][0-9]{8,9}$/.test(fone))return fail(400,codes.invalid[1]);
     slot=b.slot;
    }
    rpc='rwdent_booking_public_v1';params={p_acao:b.action,p_codigo:b.code,p_rede:h('net:'+b.action+':'+ip),p_teto:h('clinic:'+b.code),
     p_slot:slot,p_chave:b.action==='listar'?null:h('receipt:'+b.code+':'+b.key),p_nome:nome,p_telefone:fone};
   }else if(b.mode==='staff'){
    if(!id(b.clinic)||!['listar','ativar','pausar','publicar','retirar','confirmar','recusar'].includes(b.action))return fail(400,codes.invalid[1]);
    if(b.action==='publicar'&&(!Number.isSafeInteger(b.prof)||b.prof<=0||typeof b.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)
      ||typeof b.time!=='string'||!/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(b.time)))return fail(400,codes.invalid[1]);
    const item=['retirar','confirmar','recusar'].includes(b.action);
    if(item&&!id(b.item))return fail(400,codes.invalid[1]);
    const authorization=req.headers.authorization;
    if(typeof authorization!=='string'||!/^Bearer [A-Za-z0-9_.-]{20,4096}$/.test(authorization))return fail(401,'Faça login na clínica.');
    const auth=await request(cfg.root+'/auth/v1/user',{headers:{apikey:cfg.anon,Authorization:authorization},redirect:'error',signal:AbortSignal.timeout(7500)});
    if(!auth.ok)return fail(auth.status>=500?503:401,'Sessão não confirmada.');
    const user=await auth.json();
    if(!id(user.id))return fail(401,'Sessão inválida.');
    rpc='rwdent_booking_staff_v1';params={p_usuario:user.id,p_clinica:b.clinic,p_acao:b.action,p_prof:b.action==='publicar'?b.prof:null,
      p_data:b.action==='publicar'?b.date:null,p_hora:b.action==='publicar'?b.time:null,p_id:item?b.item:null};
   }else return fail(400,codes.invalid[1]);
   const rr=await request(cfg.root+'/rest/v1/rpc/'+rpc,{method:'POST',headers:{apikey:cfg.service,Authorization:'Bearer '+cfg.service,
     'Content-Type':'application/json'},body:JSON.stringify(params),redirect:'error',signal:AbortSignal.timeout(8500)});
   if(!rr.ok)return fail(503,'Não foi possível confirmar os dados.');
   const d=await rr.json(),code=typeof d?.code==='string'&&Object.hasOwn(codes,d.code)?codes[d.code]:null;
   if(!code)return fail(503,'Resposta não confirmada.');
   if(code[0]===429)res.setHeader('Retry-After','60');
   if(code[0]!==200)return fail(...code);
   if(b.mode==='staff'){
    if(b.action==='listar')return res.status(200).json({ok:true,enabled:d.enabled===true,owner:d.owner===true,link:id(d.link)?d.link:null,
     slots:Array.isArray(d.slots)?d.slots:[],requests:Array.isArray(d.requests)?d.requests:[]});
    return res.status(200).json({ok:true,appointment:/^\d{1,18}$/.test(d.appointment||'')?d.appointment:null});
   }
   if(b.action==='listar')return res.status(200).json({ok:true,clinic:typeof d.clinic==='string'?d.clinic:'Consultório odontológico',
     slots:(Array.isArray(d.slots)?d.slots:[]).map(s=>({id:s.id,date:s.date,time:s.time}))});
   if(!['pendente','confirmado','recusado','expirado'].includes(d.status))return fail(503,'Resposta não confirmada.');
   return res.status(200).json({ok:true,status:d.status,expires:d.expires});
  }catch{return fail(503,'Solicitação não confirmada. Tente novamente.');}
 };
}
module.exports=handler();
module.exports.buildHandler=handler;
