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
test('checkout novo indisponível nas duas rotas', async()=>{
 for(const f of ['api/mercadopago-criar-assinatura.js','api/mercadopago-renovar.js']){
   let status;await require(path.join(root,f))({method:'POST'},{setHeader(){},status(n){status=n;return this},json(){return this}});assert.equal(status,410)
 }
});
