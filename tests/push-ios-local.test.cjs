'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const client=readFileSync(join(__dirname,'../app.js'),'utf8');
const route=readFileSync(join(__dirname,'../api/push-subscribe.js'),'utf8');
const worker=readFileSync(join(__dirname,'../sw.js'),'utf8');
const browser=client.slice(client.indexOf('const _PUSH_OWNER_KEY'),client.indexOf('// ── BUSCA GLOBAL (Ctrl+K)'));
const pair=crypto.createECDH('prime256v1');pair.generateKeys();
const key=pair.getPublicKey().toString('base64url'),privateKey=Buffer.from(pair.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url');
const dev={endpoint:'https://web.push.apple.com/aparelho-ficticio',keys:{p256dh:key,auth:'A'.repeat(22)}};

function setupIos({standalone=true,old=null,configOk=true}={}){
 const els=new Map(),st=new Map(),calls=[],toasts=[];
 let currentSub=old,gesto=false,permission='default',inscricoes=0;
 const stubSub=(json=dev)=>({
  endpoint:json.endpoint,toJSON:()=>json,
  async unsubscribe(){currentSub=null;return true;}
 });
 if(old)currentSub=stubSub(old);
 const reg={active:{},pushManager:{async getSubscription(){return currentSub;},subscribe(opts){
  assert.equal(gesto,true,'subscribe precisa ser chamado no gesto');
  assert.equal(opts.userVisibleOnly,true);
  inscricoes++;permission='granted';
  currentSub=stubSub();
  return Promise.resolve(currentSub);
 }}};
 const n={userAgent:'iPhone',standalone,serviceWorker:{ready:Promise.resolve(reg),getRegistration:async()=>reg}};
 const ctx={navigator:n,window:{navigator:n,PushManager:{},Notification:{},matchMedia:()=>({matches:standalone})},
  Notification:{get permission(){return permission;}},clinicaId:'clinic-a',cfg:{},clinicaData:{},
  document:{getElementById(id){if(!els.has(id))els.set(id,{textContent:'',hidden:true,disabled:false});return els.get(id);}},
  localStorage:{getItem:k=>st.get(k)||null,setItem:(k,v)=>st.set(k,v),removeItem:k=>st.delete(k)},
  _cliStorageKey:k=>'fixture:'+k,_cliStorageGet:k=>st.get('fixture:'+k),_cliStorageSet:(k,v)=>st.set('fixture:'+k,v),_cliStorageRemove:k=>st.delete('fixture:'+k),
  _registrarServiceWorker:async()=>reg,_urlBase64ToUint8Array:()=>new Uint8Array(65),
  async _pushApi(body){
   calls.push(body.action);
   if(body.action==='preparar')return {ok:configOk,json:{clinicaId:'clinic-a',chavePublica:key}};
   if(body.action==='teste'){assert.deepEqual(body.subscription,dev);return {ok:true,json:{aceito:true}};}
   return {ok:true,json:{clinicaId:'clinic-a'}};
  },
  setTimeout,clearTimeout,showLoading(){},showToast(msg){toasts.push(msg);},console:{warn(){},error(){}}
 };
 vm.runInNewContext(browser,ctx);
 return {ctx,els,calls,toasts,st,subscribeCount:()=>inscricoes,grant(){permission='granted';},
  tap(){gesto=true;const result=ctx.ativarNotificacoes();gesto=false;return result;}};
}
test('iOS prepara sem pedir permissão e inscreve de forma síncrona no toque',async()=>{
 const a=setupIos();
 assert.equal(await a.ctx.rwPushPrepararNoPainel(),true);
 assert.deepEqual(a.calls,['preparar']);
 const p=a.tap();assert.equal(a.subscribeCount(),1);await p;
 assert.deepEqual(a.calls,['preparar','salvar']);
 assert.equal(a.st.get('fixture:push-on'),'1');
 assert.equal(a.els.get('rw-push-testar').hidden,false);
 await a.ctx.rwPushTestarAparelho();
 assert.equal(a.calls.at(-1),'teste');
 assert.match(a.els.get('rw-push-status').textContent,/serviço aceitou/);
 await a.ctx.rwPushDesativarAparelho();
 assert.equal(a.st.has('fixture:push-on'),false);
 assert.equal(a.els.get('rw-push-testar').hidden,true);
 assert.equal(a.calls.at(-1),'remover');
});
test('Safari fora da Tela de Início, toque antes da preparação e login não assinam em segundo plano',async()=>{
 const no=setupIos({standalone:false});
 await no.tap();
 assert.equal(no.subscribeCount(),0);assert.match(no.toasts[0],/Tela de Início/);
 const a=setupIos();
 await a.tap();assert.equal(a.subscribeCount(),0);assert.match(a.toasts[0],/mais uma vez/);
 a.st.set('fixture:push-on','1');a.grant();
 await a.ctx._sincronizarPush();assert.equal(a.subscribeCount(),0);
 const fail=setupIos({configOk:false});
 await fail.tap();assert.equal(fail.subscribeCount(),0);
});
function backend({owner='dono',endpoint=dev.endpoint,failReserve=false,last=false,stale=false,badKey=false}={}){
 const x=[],keys=dev.keys;
 let permit=!last;
 const peers={id:'registro-ficticio',user_id:owner,clinica_id:'clinic-a',endpoint,p256dh:keys.p256dh,auth:keys.auth};
 function from(table){
  const attrs={};let op='select';
  const records=table==='push_subscriptions'?[peers]:table==='clinicas'?[{id:'clinic-a',user_id:'dono',status:'aprovado',expira_em:null}]:[];
  const q={select(){return q;},eq(k,v){attrs[k]=v;return q;},limit(){return q;},delete(){op='delete';return q;},
   maybeSingle(){const row=records.find(r=>Object.entries(attrs).every(([k,v])=>r[k]===v));return Promise.resolve({data:row||null,error:null});},
   then(resolve){if(op==='delete')x.push(['delete',attrs]);return Promise.resolve({data:records,error:null}).then(resolve);}};
  return q;
 }
 const push={setVapidDetails(){assert.equal(arguments[1],key);},async sendNotification(sub,payload){
  x.push(['push',sub.endpoint,JSON.parse(payload)]);
  if(stale)throw Object.assign(Error('simulado'),{statusCode:410});
 }};
 const sb={from,auth:{getUser:async()=>({data:{user:{id:'dono'}},error:null})},rpc:async(name,args)=>{
  assert.equal(name,'rwdent_reservar_teste_push');assert.equal(args.p_usuario,'dono');
  if(failReserve)return {error:{code:'mock'}};
  const data=permit;permit=false;return {data};
 }};
 const mod={exports:{}};
 vm.runInNewContext(route,{require:n=>n==='web-push'?push:n==='node:crypto'?crypto:{createClient:()=>sb},module:mod,URL,Date,Buffer,
  process:{env:{SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fake',SUPABASE_SERVICE_ROLE_KEY:'fake',
   VAPID_PUBLIC_KEY:key,VAPID_PRIVATE_KEY:badKey?'incompativel':privateKey}}});
 async function send(action='teste',subscription=dev){
  const r={headers:{}},res={setHeader(k,v){r.headers[k]=v;},status(n){r.status=n;return res;},json(data){r.data=data;return r;}};
  await mod.exports({method:'POST',headers:{authorization:'Bearer fixture'},body:{action,subscription,clinicaId:'outra'}},res);
  return r;
 }
 return {x,send};
}
test('teste envia só à inscrição registrada desta conta/clínica, com texto fixo e cooldown',async()=>{
 const b=backend();
 assert.equal((await b.send('preparar')).data.chavePublica,key);
 assert.equal((await b.send('teste',{...dev,endpoint:'https://web.push.apple.com/outra'})).status,404);
 assert.equal((await b.send('teste',{...dev,keys:{...dev.keys,auth:'Z'.repeat(22)}})).status,404);
 const signatures=await Promise.all([b.send(),b.send()]);
 assert.deepEqual(signatures.map(s=>s.status).sort(),[200,429]);
 assert.deepEqual(b.x,[['push',dev.endpoint,{type:'rwdent-teste'}]]);
 const other=backend({owner:'outro'});assert.equal((await other.send()).status,404);assert.deepEqual(other.x,[]);
 const bad=backend({badKey:true});assert.equal((await bad.send('preparar')).status,503);assert.equal((await bad.send()).status,503);assert.deepEqual(bad.x,[]);
 const denied=backend({failReserve:true});assert.equal((await denied.send()).status,503);assert.deepEqual(denied.x,[]);
 const stale=backend({stale:true});const r=await stale.send();assert.equal(r.status,410);
 assert.equal(stale.x[1][1].user_id,'dono');assert.equal(stale.x[1][1].clinica_id,'clinic-a');
});
test('SW mostra teste ou agenda sem usar título, texto ou URL recebidos',async()=>{
 const evt={},shown=[],opened=[];
 const self={location:{origin:'https://fixture.invalid'},addEventListener(n,cb){evt[n]=cb;},
 registration:{async showNotification(title,options){shown.push([title,options]);}},
 clients:{async matchAll(){return [{url:'https://outsider.invalid/app.html',focus(){throw Error('cross origin');}}];},
 async openWindow(url){opened.push(url);}}};
 vm.runInNewContext(worker,{self,URL});
 const run=async (name,payload)=>{let done;evt[name]({...payload,waitUntil(v){done=v;}});await done;};
 await run('push',{data:{json:()=>({type:'rwdent-teste',body:'ignorar texto'})}});
 await run('push',{data:{json:()=>({body:'ignorar texto'})}});
 assert.equal(shown[0][1].body,'Teste de notificação deste aparelho.');
 assert.equal(shown[1][1].body,'Você tem um lembrete na agenda.');
 await run('notificationclick',{notification:{close(){}}});assert.deepEqual(opened,['/app.html']);
});
