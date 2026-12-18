const {createHash,createHmac,randomBytes}=require('node:crypto');
const {isIP}=require('node:net');
const codeRE=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idRE=/^[1-9]\d{0,15}$/;
const cookieName='__Host-rwdent-portal';
const sections=['consultas','orcamentos','termos','pagamentos'];
const hash=(kind,s)=>createHash('sha256').update('rwdent-portal/'+kind+':'+s).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
const iso=v=>new Date(v).toISOString();
const clip=(v,n=240)=>typeof v==='string'?v.trim().slice(0,n):'';
const date=v=>/^\d{4}-\d\d-\d\d(?:$|T)/.test(typeof v==='string'?v:'')?v.slice(0,10):'';
const amt=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e9?v:null;
function list(value){return Array.isArray(value)?value:[]}
function json(value){return typeof value==='string'?JSON.parse(value):value}
const active=(row,now)=>row?.status==='aprovado'&&(!row.expira_em||Date.parse(row.expira_em)>now);
function buildSnapshot({clinic,patient,pid,agendas,vendas,chosen,today}){
 const out={clinica:clip(clinic.nome_cli),paciente:clip(patient.nome).split(/\s+/)[0],secoes:{}};
 const own=()=>list(json(vendas)).filter(v=>v&&String(v.pacienteId)===pid);
 if(chosen.includes('consultas'))out.secoes.consultas=list(agendas).filter(a=>a&&String(a.paciente_id)===pid&&String(a.clinica_id)===clinic.id&&date(a.data)>=today&&!/AGSTATUS:(?:cancelado|remarcado):AGSTATUS/i.test(a.obs||'')).slice(0,12).map(a=>({data:date(a.data),hora:/^\d\d:\d\d/.test(a.horario)?a.horario.slice(0,5):'',profissional:clip(a.prof_nome),confirmada:/AGSTATUS:confirmado:AGSTATUS/i.test(a.obs||'')}));
 if(chosen.includes('orcamentos'))out.secoes.orcamentos=own().filter(v=>v.status==='orcamento'&&date(v.data)&&amt(v.total)!==null).sort((a,b)=>date(b.data).localeCompare(date(a.data))).slice(0,10).map(v=>({data:date(v.data),total:v.total,itens:list(v.itens).slice(0,48).map(i=>({nome:clip(i?.nome),quantidade:Number.isSafeInteger(i?.qtd)&&i.qtd>0?i.qtd:null})).filter(i=>i.nome)}));
 if(chosen.includes('termos'))out.secoes.termos=list(json(patient.termo_consentimento)?.rwVersoes).filter(v=>v&&String(v.patient?.id)===pid&&String(v.clinic?.id)===clinic.id&&date(v.date)&&clip(v.text,20000)&&typeof v.signatures?.[v.representative?'responsavel':'paciente']?.image==='string'&&typeof v.signatures?.profissional?.image==='string').slice(-5).reverse().map(v=>({data:date(v.date),texto:clip(v.text,20000),tratamento:clip(v.plan,5000),profissional:clip(v.professional?.nome),cro:clip(v.professional?.cro,45)}));
 if(chosen.includes('pagamentos'))out.secoes.pagamentos=own().filter(v=>v.status==='finalizada').flatMap(v=>list(v.pagamentos).slice(0,100)).filter(p=>date(p?.data)&&amt(p?.valor)>0).sort((a,b)=>date(b.data).localeCompare(date(a.data))).slice(0,15).map(p=>({data:date(p.data),valor:p.valor,forma:({pix:'Pix',dinheiro:'Dinheiro',debito:'Débito',credito:'Crédito'})[p.forma]||'Não exibida'}));
 return out;
}
const cookie=(value='',secs=0)=>cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+secs;
function fromCookie(header){
 const found=String(header||'').split(';').map(q=>q.trim()).filter(q=>q.startsWith(cookieName+'='));
 return found.length===1?found[0].slice(cookieName.length+1):'';
}
function makeHandler(db,clock=()=>Date.now(),guard=null){
 // guard is required for the production export, injectable only for local tests.

 return async(req,res)=>{
  for(const [k,v] of Object.entries({'Cache-Control':'private, no-store, max-age=0','Content-Type':'application/json; charset=utf-8','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}))res.setHeader(k,v);
  const send=(status,val)=>res.status(status).json(val);
  const invalid={error:'Acesso inválido, expirado ou já utilizado.'};
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,{error:'Método não permitido.'});}
  const h=req.headers||{};
  if(h['x-rwdent-portal']!=='1'||!/^application\/json(?:;|$)/i.test(h['content-type']||'')||(h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin'))return send(403,{error:'Origem não permitida.'});
  if(!req.body||typeof req.body!=='object'||Array.isArray(req.body)||Number(h['content-length']||0)>4096)return send(400,{error:'Solicitação inválida.'});
  try{
   if(Buffer.byteLength(JSON.stringify(req.body),'utf8')>4096)return send(400,{error:'Solicitação inválida.'});
   if(guard){
    if(h.origin!==guard.origin)return send(403,{error:'Origem não permitida.'});
    const ip=h['x-vercel-forwarded-for'];
    if(!guard.vercel||typeof ip!=='string'||!isIP(ip))return send(503,{error:'Proteção do portal indisponível.'});
    const digest=v=>createHmac('sha256',guard.secret).update('rwdent-portal-limit:'+v).digest('hex');
    const allowed=await db.rate(digest('global'),digest('network:'+ip));
    if(allowed!==true){if(allowed===false){res.setHeader('Retry-After','60');return send(429,{error:'Muitas tentativas. Aguarde um minuto.'});}return send(503,{error:'Proteção do portal indisponível.'});}
   }
   const {action,clinicId,patientId,selected,review,code}=req.body;
   const now=clock();
   if(action==='redeem'){
    if(typeof code!=='string'||!codeRE.test(code))return send(401,invalid);
    const token=secret(),expiry=iso(now+15*60000);
    const row=await db.redeem(hash('code',code),hash('session',token),iso(now),expiry);
    if(!row||!await db.allowed(row,now))return send(401,invalid);
    const secs=Math.max(1,Math.floor((Math.min(Date.parse(row.expires_at),Date.parse(expiry))-now)/1000));
    res.setHeader('Set-Cookie',cookie(token,secs));
    return send(200,{snapshot:row.snapshot,expiresAt:iso(now+secs*1000)});
   }
   if(action==='read'||action==='logout'){
    const token=fromCookie(h.cookie),session=codeRE.test(token)?hash('session',token):null;
    if(action==='logout'){
     res.setHeader('Set-Cookie',cookie());if(session)await db.end(session);return send(200,{ok:true});
    }
    const row=session?await db.read(session,iso(now)):null;
    if(!row||!await db.allowed(row,now)){res.setHeader('Set-Cookie',cookie());return send(401,invalid);}
    return send(200,{snapshot:row.snapshot,expiresAt:iso(Math.min(Date.parse(row.expires_at),Date.parse(row.session_expires_at)))});
   }
   if(!['preview','issue','status','revoke'].includes(action)||typeof clinicId!=='string'||!uuid.test(clinicId)||typeof patientId!=='string'||!idRE.test(patientId))return send(400,{error:'Ficha ou ação inválida.'});
   const clinic=await db.owner(h.authorization,clinicId,now);
   if(!clinic)return send(403,{error:'Somente o titular de uma clínica ativa pode gerenciar este portal.'});
   if(action==='revoke'){await db.revoke(clinicId,patientId);return send(200,{ok:true});}
   if(action==='status')return send(200,await db.status(clinicId,patientId,iso(now)));
   if(!Array.isArray(selected)||selected.length<1||selected.length>4||new Set(selected).size!==selected.length||!selected.every(x=>sections.includes(x)))return send(400,{error:'Selecione as seções a compartilhar.'});
   const chosen=sections.filter(k=>selected.includes(k));
   const input=await db.inputs(clinicId,patientId,chosen,now);
   if(!input)return send(404,{error:'Ficha não encontrada nesta clínica.'});
   const snapshot=buildSnapshot({...input,clinic,pid:patientId,chosen});
   const fingerprint=hash('review',JSON.stringify([clinicId,patientId,clinic.user_id,snapshot]));
   if(action==='preview')return send(200,{snapshot,review:fingerprint});
   if(review!==fingerprint)return send(409,{error:'Os dados mudaram. Confira a prévia antes de compartilhar.'});
   const access=secret(),expiresAt=iso(now+24*3600000);
   await db.issue({clinic_id:clinicId,patient_id:patientId,created_by:clinic.user_id,code_hash:hash('code',access),snapshot,created_at:iso(now),expires_at:expiresAt,redeemed_at:null,session_hash:null,session_expires_at:null});
   return send(200,{code:access,expiresAt});
  }catch{return send(503,{error:'Portal indisponível. Tente novamente ou fale com a clínica.'});}
 };
}
function adapter(create,env){
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=create(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,options),auth=create(env.SUPABASE_URL,env.SUPABASE_ANON_KEY,options),table=()=>admin.from('rw_patient_portal_shares');
 const result=async q=>{const r=await q;if(r.error)throw Error('not confirmed');return r.data;};
 async function uniqueOwner(uid,cid,now){
  // Match the principal application's fail-closed tenant resolution even
  // when this service uses a privileged server connection.
  const member=await result(admin.from('clinica_membros').select('clinica_id').eq('user_id',uid).limit(2));
  if(!Array.isArray(member)||member.length!==0)return null;
  const owned=await result(admin.from('clinicas').select('id,user_id,status,expira_em,nome_cli').eq('user_id',uid).limit(2));
  const c=Array.isArray(owned)&&owned.length===1?owned[0]:null;
  return active(c,now)&&c.id===cid&&c.user_id===uid?c:null;
 }
 const patient=(cid,pid,terms)=>result(admin.from('pacientes').select(terms?'id,nome,arquivado,termo_consentimento':'id,nome,arquivado').eq('clinica_id',cid).eq('id',pid).maybeSingle()).then(p=>p&&!p.arquivado?p:null);
 return {
  async owner(header,cid,now){
   if(typeof header!=='string'||header.length>4096||!/^Bearer [A-Za-z0-9._-]+$/.test(header))return null;
   const a=await auth.auth.getUser(header.slice(7));if(a.error||!a.data?.user?.id)return null;
   return uniqueOwner(a.data.user.id,cid,now);
  },
  async allowed(r,now){return !!await uniqueOwner(r.created_by,r.clinic_id,now)&&!!await patient(r.clinic_id,r.patient_id,false);},
  async inputs(cid,pid,chosen,now){
   const p=await patient(cid,pid,chosen.includes('termos'));if(!p)return null;
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
   const agendas=chosen.includes('consultas')?await result(admin.from('agendamentos').select('clinica_id,paciente_id,data,horario,obs,prof_nome').eq('clinica_id',cid).eq('paciente_id',pid).gte('data',today).order('data').order('horario').limit(40)):[];
   const sale=chosen.some(k=>k==='orcamentos'||k==='pagamentos')?await result(admin.from('financeiro_config').select('vendas').eq('clinica_id',cid).maybeSingle()):null;
   return {patient:p,agendas,vendas:sale?.vendas,today};
  },
  issue:r=>result(table().upsert(r,{onConflict:'clinic_id,patient_id'})),
  revoke:(cid,pid)=>result(table().delete().eq('clinic_id',cid).eq('patient_id',pid)),
  async status(cid,pid,now){
   const r=await result(table().select('expires_at,redeemed_at,session_expires_at').eq('clinic_id',cid).eq('patient_id',pid).gt('expires_at',now).maybeSingle());
   return r?{state:r.redeemed_at?(Date.parse(r.session_expires_at)>Date.parse(now)?'aberto':'encerrado'):'aguardando'}:{state:'inativo'};
  },
  redeem:(code,session,now,expiry)=>result(table().update({redeemed_at:now,session_hash:session,session_expires_at:expiry}).eq('code_hash',code).is('redeemed_at',null).gt('expires_at',now).select('clinic_id,patient_id,created_by,snapshot,expires_at').maybeSingle()),
  read:(session,now)=>result(table().select('clinic_id,patient_id,created_by,snapshot,expires_at,session_expires_at').eq('session_hash',session).gt('expires_at',now).gt('session_expires_at',now).maybeSingle()),
  end:session=>result(table().delete().eq('session_hash',session)),
  rate:(g,n)=>result(admin.rpc('rwdent_portal_rate_v1',{p_global:g,p_network:n}))
 };
}
module.exports=async(req,res)=>{
 const env=process.env,{SUPABASE_URL:u,SUPABASE_SERVICE_ROLE_KEY:s,SUPABASE_ANON_KEY:a,RWDENT_PATIENT_PORTAL_ENABLED:on,RWDENT_PATIENT_PORTAL_ORIGIN:origin,RWDENT_PATIENT_PORTAL_RATE_SECRET:secret}=env;
 res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 let configured=false;try{const url=new URL(origin);configured=url.origin===origin&&url.protocol==='https:';}catch{}
 if(on!=='1'||!u||!s||!a||!configured||typeof secret!=='string'||secret.length<32||env.VERCEL!=='1'){return res.status(503).json({error:'Portal indisponível.'});}
 return makeHandler(adapter(require('@supabase/supabase-js').createClient,env),()=>Date.now(),{origin,secret,vercel:true})(req,res);
};
module.exports.makeHandler=makeHandler;module.exports.buildSnapshot=buildSnapshot;module.exports.adapter=adapter;
