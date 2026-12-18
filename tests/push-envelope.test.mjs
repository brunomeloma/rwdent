import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const webpush=createRequire(import.meta.url)('web-push');
import {createECDH,createHmac,createDecipheriv,createPublicKey,randomBytes,verify} from 'node:crypto';
// Não usa sendNotification, não abre rede; apenas valida o envelope padrão.
const vapid=webpush.generateVAPIDKeys();
const client=createECDH('prime256v1');client.generateKeys();
const key=client.getPublicKey(), auth=randomBytes(16);
const sub={endpoint:'https://web.push.apple.com/aparelho-ficticio',keys:{p256dh:key.toString('base64url'),auth:auth.toString('base64url')}};
const req=webpush.generateRequestDetails(sub,'{"type":"rwdent-teste"}',{
 TTL:60,contentEncoding:'aes128gcm',vapidDetails:{subject:'mailto:fixture@example.invalid',...vapid}
});
assert.equal(req.endpoint,sub.endpoint);
assert.equal(req.headers['TTL'],60);
assert.equal(req.headers['Content-Encoding'],'aes128gcm');
const jwt=req.headers.Authorization.match(/\bt=([^, ]+)/)?.[1];
assert.ok(jwt);
const [header,body,sig]=jwt.split('.');
const claims=JSON.parse(Buffer.from(body,'base64url'));
assert.equal(claims.aud,'https://web.push.apple.com');
const pub=Buffer.from(vapid.publicKey,'base64url');
assert.equal(req.headers.Authorization.match(/\bk=([^, ]+)/)?.[1],vapid.publicKey);
const pkey=createPublicKey({key:{kty:'EC',crv:'P-256',x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url')},format:'jwk'});
assert.ok(verify('sha256',Buffer.from(header+'.'+body),{key:pkey,dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64url')));
const cipher=req.body,salt=cipher.subarray(0,16),server=cipher.subarray(21,21+cipher[20]),payload=cipher.subarray(21+cipher[20]);
const h=(k,data)=>createHmac('sha256',k).update(data).digest();
const one=Buffer.of(1);
const ikm=h(h(auth,client.computeSecret(server)),Buffer.concat([Buffer.from('WebPush: info\0'),key,server,one]));
const base=h(salt,ikm);
const cek=h(base,Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'),one])).subarray(0,16);
const nonce=h(base,Buffer.concat([Buffer.from('Content-Encoding: nonce\0'),one])).subarray(0,12);
const d=createDecipheriv('aes-128-gcm',cek,nonce);d.setAuthTag(payload.subarray(-16));
const result=Buffer.concat([d.update(payload.subarray(0,-16)),d.final()]);
assert.equal(result.at(-1),2);
assert.deepEqual(JSON.parse(result.subarray(0,-1)),{type:'rwdent-teste'});
console.log('OK: envelope Apple Web Push sintético, JWT VAPID verificado e payload decifrado localmente; zero requisições.');
