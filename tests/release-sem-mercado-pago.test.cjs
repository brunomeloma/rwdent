'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.join(__dirname,'..'), read=f=>fs.readFileSync(path.join(root,f));
const manifest=JSON.parse(read('release-rwdent.json'));
function blob(f){const b=read(f);return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')}
test('plano exato de quinze migrações e notificações idênticas à produção',()=>{
 assert.equal(manifest.migrations.length,15);
 for(const f of manifest.migrations){assert(fs.existsSync(path.join(root,f)));assert(!/mercadopago|renewal-attempts|push-agendador|push-teste/.test(f))}
 assert.equal(blob('api/enviar-lembretes.js'),'355895c566443b910c2779ffc5dc350e7b118b53');
 assert.equal(blob('api/push-subscribe.js'),'3e8ef5930332e6736c894e7e395746759796c682');
 assert.equal(blob('sw.js'),'be7af62b1f73b3c6bccd27390e2867bf47d4b481');
});
test('as três rotas antigas retornam 410 por uma só função',()=>{
 const routes=["/api/mercadopago-criar-assinatura","/api/mercadopago-renovar","/api/mercadopago-webhook"];
 const config=JSON.parse(read('vercel.json'));
 for(const source of routes){
   assert(!fs.existsSync(path.join(root,source.slice(1)+'.js')));
   assert.deepEqual(config.rewrites.filter(r=>r.source===source),[{source,destination:'/api/mercadopago-desativado'}]);
 }
 const handler=require('../api/mercadopago-desativado.js');
 for(const method of ['GET','POST']){
   let status;const headers={};
   const result=handler({method},{setHeader(k,v){headers[k]=v},status(n){status=n;return this},json(data){return data}});
   assert.equal(status,410);
   assert.equal(headers['Cache-Control'],'no-store');
   assert.equal(result.code,'CHECKOUT_DESATIVADO');
 }
 assert(fs.readdirSync(path.join(root,'api')).filter(f=>f.endsWith('.js')).length<=12);
});
