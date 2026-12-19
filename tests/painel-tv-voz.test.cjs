'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),v=require('../rw-tv-voice');
test('voz local somente depois da ativação e sem sobrenomes',()=>{
 const spoken=[];class U{constructor(text){this.text=text}}
 const synth={getVoices:()=>[{lang:'pt-BR',localService:false},{lang:'pt-PT',localService:true},{lang:'pt-BR',localService:true}],speak:u=>spoken.push(u),cancel(){}};
 const engine=v.create({synth,Utterance:U});
 assert.equal(engine.announce({numero:12,primeiro_nome:'Marina'}),false);
 assert.equal(engine.test(),true);assert.equal(spoken[0].voice.localService,true);assert.equal(spoken[0].voice.lang,'pt-BR');
 assert.equal(engine.announce({numero:12,primeiro_nome:'Marina'}),true);assert.match(spoken.at(-1).text,/Marina/);
 assert.doesNotMatch(v.phrase({numero:12,primeiro_nome:'Marina Silva'}),/Marina/);
 engine.mute();assert.equal(engine.announce({numero:12}),false);
});
test('sem voz portuguesa local, o nome nunca é passado ao sintetizador remoto',()=>{
 const engine=v.create({synth:{getVoices:()=>[{lang:'pt-BR',localService:false}],speak(){throw Error('remoto')}},Utterance:class{}});
 assert.equal(engine.test(),false);assert.equal(engine.announce({numero:5,primeiro_nome:'Marina'}),false);
});
