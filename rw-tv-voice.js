/* Voz local da TV. Não usa microfone nem serviço remoto e não grava dados. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RWDENT_TV_VOICE=api;
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 function phrase(call){
   const n=call?.numero;if(!Number.isSafeInteger(n)||n<1)return '';
   const raw=typeof call.primeiro_nome==='string'?call.primeiro_nome.trim():'';
   const name=raw.length<=25&&/^\p{L}+(?:-\p{L}+)*$/u.test(raw)?raw:'';
   return name?'Senha '+n+'. '+name+', por favor, dirija-se ao atendimento.':'Senha '+n+', por favor, dirija-se ao atendimento.';
 }
 function create({synth,Utterance,status=()=>{},fallback=()=>{}}={}){
   let enabled=false,active=null;
   function choose(){
     try{const voices=Array.from(synth?.getVoices?.()||[]).filter(v=>v.localService===true&&/^pt(?:[-_]|$)/i.test(v.lang||''));
       return voices.find(v=>/^pt[-_]br$/i.test(v.lang))||voices[0]||null;
     }catch{return null;}
   }
   function cancel(){const previous=active;active=null;if(previous)try{synth?.cancel?.();}catch{}}
   function say(text){
     if(!enabled||!text)return false;
     const local=choose();
     if(!local||typeof Utterance!=='function'||typeof synth?.speak!=='function'){status('Voz em português indisponível neste aparelho. Sinal sonoro ativado.');return false;}
     cancel();
     try{const u=new Utterance(text);u.voice=local;u.lang=local.lang;u.rate=.93;u.volume=1;active=u;
       u.onstart=()=>{if(active===u)status('Voz local ativada · português');};
       u.onend=()=>{if(active===u)active=null;};
       u.onerror=()=>{if(active===u){active=null;status('A voz não iniciou. Usando sinal sonoro.');if(enabled)fallback();}};
       synth.speak(u);return true;
     }catch{active=null;status('A voz não iniciou. Usando sinal sonoro.');return false;}
   }
   return {test(){enabled=true;return say('Teste de voz R W Dent. Áudio da recepção ativado.');},announce(call){return say(phrase(call));},cancel,mute(){enabled=false;cancel();}};
 }
 return {phrase,create};
});
