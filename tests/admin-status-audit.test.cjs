'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync('app.js','utf8');
const block=src.slice(src.indexOf('let _rwAdminStatusBusy=false;'),src.indexOf('async function adminGerarAssinatura('));
function fixture(opts={}){
 const writes=[],toasts=[],c={id:'demo-fixture-clinic',user_id:'fixture-user',status:'aprovado',expira_em:opts.expires||null};
 const ctx={_siteAdminAllowed:opts.admin!==false,_titularDaClinica:()=>true,_adminClinics:[c],_ADMIN_IDS:[],showToast:(m)=>toasts.push(m),showLoading(){},loadAdminPanel(){},confirm:()=>true,
  _sb:{from(table){assert.equal(table,'clinicas');let payload,filters={};const q={update(x){payload=x;return q},eq(k,v){filters[k]=v;return q},is(k,v){filters[k]=v;return q},select(){return q},async maybeSingle(){writes.push({payload,filters});return {data:opts.fail?null:{...c,...payload},error:null}}};return q;}}};
 vm.createContext(ctx);vm.runInContext(block,ctx);
 return {run:(code)=>vm.runInContext(code,ctx),writes,toasts};
}
test('manual status transition accepts only admin and confirms returned row, never deletes',async()=>{
 let f=fixture({admin:false});assert.equal(await f.run("rwAdminStatus('demo-fixture-clinic',{status:'rejeitado',expira_em:null},'ok')"),false);assert.equal(f.writes.length,0);
 f=fixture({fail:true});assert.equal(await f.run("rwAdminStatus('demo-fixture-clinic',{status:'rejeitado',expira_em:null},'ok')"),false);assert.doesNotMatch(f.toasts.join(' '),/^ok$/);
 f=fixture();assert.equal(await f.run("rwAdminStatus('demo-fixture-clinic',{status:'rejeitado',expira_em:null},'ok')"),true);assert.equal(f.writes[0].filters.id,'demo-fixture-clinic');assert.equal(f.writes[0].filters.status,'aprovado');assert.equal(f.writes[0].filters.expira_em,null);
 await f.run("adminDeletarClinica()");assert.equal(f.writes.length,1);assert.match(f.toasts.at(-1),/desativada/);
});
test('não reduz prazo já concedido por engano',async()=>{
 const f=fixture({expires:'2099-01-01T00:00:00Z'});assert.equal(await f.run("rwAdminStatus('demo-fixture-clinic',{expira_em:'2030-01-01T00:00:00Z'},'ok')"),false);assert.equal(f.writes.length,0);
});
