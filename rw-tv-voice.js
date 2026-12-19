/* Voz local da TV. Não usa microfone nem serviço remoto e não grava dados. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RWDENT_TV_VOICE=api;
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 function phrase(call){
   const n=call?.numero;if(!Number.isSafeInteger(n)||n<1)return '';
   const raw=typeof call.primeiro_nome==='string'?call.primeiro_nome.trim():'';
   const name=raw.length<=25&&/^\p{L}+(?:-\p{L}+)*$/u.test(raw)?raw:'';
   return name?'Senha número '+n+'. '+name+', por favor, dirija-se ao atendimento.':'Senha número '+n+', por favor, dirija-se ao atendimento.';
 }
 function create({synth,Utterance,status=()=>{},fallback=()=>{}}={}){
   let enabled=false,active=null,startTimer=null,preferred='';
   const clearStart=()=>{if(startTimer!==null)clearTimeout(startTimer);startTimer=null;};
   function voices(){
     try{return Array.from(synth?.getVoices?.()||[]).filter(v=>v.localService===true&&/^pt(?:[-_]|$)/i.test(v.lang||'')).sort((a,b)=>score(b)-score(a));}
     catch{return [];}
   }
   function score(v){return (/^pt[-_]br$/i.test(v.lang||'')?100:0)+(/premium|enhanced|natural|aprimorada|melhorada/i.test(v.name||'')?20:0)+(v.default?1:0);}
   function choose(){const options=voices();return options.find(v=>v.voiceURI===preferred)||options[0]||null;}

   function cancel(){clearStart();const previous=active;active=null;if(previous)try{synth?.cancel?.();}catch{}}
   function say(text,testing=false){
     if(!enabled||!text)return false;
     const local=choose();
     if(typeof Utterance!=='function'||typeof synth?.speak!=='function'){status('Voz indisponível neste aparelho. Use o sinal.');return false;}
     // The initial, non-identifying test may use the default voice to unlock iOS and load its voice list.
     // Actual calls never pass patient names to a non-local voice.
     if(!local&&!testing){status('Sem voz portuguesa local. Usando sinal sonoro.');return false;}
     cancel();
     try{const u=new Utterance(text);if(local)u.voice=local;u.lang=local?.lang||'pt-BR';u.rate=.88;u.pitch=1.04;u.volume=1;active=u;
       u.onstart=()=>{if(active===u){clearStart();status(local?'Voz local ativada · português':'Teste de voz. Para anunciar nomes, habilite uma voz local em português.');}};
       u.onend=()=>{if(active===u){clearStart();active=null;}};
       u.onerror=()=>{if(active===u){clearStart();active=null;status('A voz não iniciou. Toque em Testar sinal.');if(enabled)fallback();}};
       startTimer=setTimeout(()=>{if(active===u){cancel();status('A voz não iniciou. Confira o volume e toque em Testar sinal.');if(enabled)fallback();}},2500);
       synth.speak(u);return true;
     }catch{clearStart();active=null;status('A voz não iniciou. Use o sinal.');return false;}
   }
   return {voices,setVoice(uri){preferred=voices().some(v=>v.voiceURI===uri)?uri:'';},test(){enabled=true;return say('Teste de voz. Por favor, dirija-se ao atendimento. Senha número dois.',true);},announce(call){return say(phrase(call));},cancel,mute(){enabled=false;cancel();}};
 }
 return {phrase,create};
});
