(() => {
  'use strict';
  let context, dialog, selectedName='', operation=null, refreshTimer, state=null, epoch=0, uncertain=false;
  const stopOperation=()=>{operation?.controller.abort();operation=null;};
  const by=id=>dialog.querySelector('#'+id);
  function create(){
    if(dialog) return;
    dialog=document.createElement('dialog');
    dialog.id='rw-painel-equipe';
    dialog.style.cssText='border:1px solid #e7d1c6;border-radius:20px;padding:clamp(16px,4vw,28px);width:min(92vw,660px);max-height:calc(100dvh - 28px);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;font:inherit;color:var(--dark,#272727);background:var(--surface,#fffdf8);box-shadow:0 20px 80px #4a2a1f40';
    dialog.innerHTML=`<header style="display:flex;justify-content:space-between;gap:14px;align-items:start"><div><small style="color:#8e402b;font-weight:800">RECEPÇÃO · RWDENT</small><h2 style="margin:5px 0">Painel de chamadas</h2></div><button type="button" class="btn-secondary" id="rwtv-fechar" aria-label="Fechar">✕</button></header>
      <p style="margin:10px 0 15px">Chame pela senha. Se você inserir o primeiro nome, ele aparece na TV e pode ser anunciado pela voz local do aparelho. Use apenas quando adequado à privacidade da recepção.</p>
      <form id="rwtv-add" style="display:grid;gap:8px"><label for="rwtv-nome">Primeiro nome (opcional)</label><input id="rwtv-nome" autocomplete="off" maxlength="25" placeholder="Deixe em branco para usar só a senha" style="padding:11px;border:1px solid #d2ada0;border-radius:10px;font:inherit;font-size:16px"><button type="button" class="btn-secondary" id="rwtv-usar-nome" hidden>Usar primeiro nome da agenda</button><button type="submit" class="btn-primary">Gerar senha e adicionar à fila</button></form>
      <h3 style="margin:20px 0 8px">Na tela agora</h3><div id="rwtv-chamada" style="font-size:21px;font-weight:800;color:#7a3020">—</div>
      <div style="margin:13px 0;display:flex;gap:7px;flex-wrap:wrap"><button type="button" class="btn-primary" id="rwtv-chamar">Chamar próxima</button><button type="button" class="btn-secondary" id="rwtv-repetir">Repetir</button><button type="button" class="btn-secondary" id="rwtv-limpar">Limpar TV</button></div>
      <h3>Fila de espera <span id="rwtv-contagem"></span></h3><ol id="rwtv-fila"></ol>
      <details style="border-top:1px solid #ead8ce;padding-top:12px"><summary style="cursor:pointer;font-weight:700">Configurar TV da sala de espera</summary><p>Abra a tela da TV no navegador da televisão. Gere uma chave para usar naquele aparelho, sem entrar com a conta da clínica. Gerar outra chave desconecta a anterior. Na tela de exibição, toque em Ativar voz e depois em Testar sinal. O som sai no aparelho que exibe a chamada, não neste controle.</p><div style="display:flex;gap:7px;flex-wrap:wrap"><a class="btn-secondary" href="painel-tv.html" target="_blank" rel="noopener">Abrir tela TV</a><button type="button" class="btn-secondary" id="rwtv-parear">Gerar chave de 8 horas</button><button type="button" class="btn-secondary" id="rwtv-revogar">Desconectar TV</button></div><label id="rwtv-chave-label" hidden style="margin-top:10px">Copie ou digite na TV (não compartilhe): <input id="rwtv-chave" readonly autocomplete="off" style="width:100%;padding:8px;font:inherit"></label></details>
      <p id="rwtv-status" role="status" aria-live="polite" style="min-height:22px;font-size:13px"></p>`;
    document.body.append(dialog);
    by('rwtv-fechar').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{clearInterval(refreshTimer);epoch++;stopOperation();by('rwtv-chave').value='';by('rwtv-chave-label').hidden=true;});
    by('rwtv-usar-nome').onclick=()=>{by('rwtv-nome').value=selectedName;};
    by('rwtv-add').onsubmit=async e=>{
      e.preventDefault();by('rwtv-nome').blur();const nome=by('rwtv-nome').value.trim();
      if(nome&&!/^\p{L}+(?:-\p{L}+)*$/u.test(nome)){announce('Use só o primeiro nome, sem números ou sobrenome.');return;}
      if(await operar('adicionar',{p_nome:nome||null})) by('rwtv-nome').value='';
    };
    for(const action of ['chamar','repetir','limpar','revogar']) by('rwtv-'+action).onclick=async ()=>{
      if(await operar(action)&&action==='revogar'){by('rwtv-chave').value='';by('rwtv-chave-label').hidden=true;}
    };
    by('rwtv-parear').onclick=async ()=>{
      if(state?.pareada&&!confirm('Desconectar a TV anterior e gerar outra chave?')) return;
      const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
      if(await operar('parear',{p_token:key})){
        by('rwtv-chave').value=key;by('rwtv-chave-label').hidden=false;by('rwtv-chave').select();
      }
    };
  }
  function announce(s){by('rwtv-status').textContent=s;}
  function rotulo(item){return 'Senha '+String(item.numero).padStart(3,'0')+(item.primeiro_nome?' · '+item.primeiro_nome:'');}
  function paint(){
    const q=Array.isArray(state?.fila)?state.fila:[];
    by('rwtv-contagem').textContent='('+q.length+')';
    by('rwtv-chamada').textContent=state?.atual?rotulo(state.atual):'Nenhuma chamada';
    by('rwtv-fila').replaceChildren(...q.map(it=>{const el=document.createElement('li');el.textContent=rotulo(it);return el;}));
    const working=!!operation&&operation.acao!=='listar';
    by('rwtv-parear').disabled=working||!state?.dono;by('rwtv-revogar').disabled=working||!state?.dono||!state?.pareada;
    by('rwtv-chamar').disabled=working||!q.length;by('rwtv-repetir').disabled=working||!state?.atual;by('rwtv-limpar').disabled=working||!state?.atual;
    by('rwtv-add').querySelector('button[type=submit]').disabled=working||!state;
  }
  async function operar(acao, extra={}){
    if(!context||!dialog.open)return false;
    // Background refresh may never swallow a click. A mutation cancels only a read.
    if(operation){
      if(acao==='listar'||operation.acao!=='listar')return false;
      stopOperation();
    }
    const version=epoch,controller=new AbortController(),current={acao,controller};
    operation=current;let timer;
    paint();if(acao!=='listar')announce('Enviando chamada…');
    try{
      let query=context.client.rpc('rw_painel_tv_operar',{p_clinica:String(context.clinicaId),p_acao:acao,...extra});
      if(typeof query.abortSignal==='function')query=query.abortSignal(controller.signal);
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('tempo esgotado'));},8000);});
      const {data,error}=await Promise.race([query,timeout]);
      if(epoch!==version||!dialog.open||operation!==current)return false;
      if(error||!data)throw Error('falha');
      state=data;
      if(acao==='listar'){
        if(by('rwtv-status').dataset.offline){delete by('rwtv-status').dataset.offline;announce(uncertain?'Conexão restabelecida. Confira a chamada e a fila antes de repetir.':'Conexão restabelecida.');uncertain=false;}
      }else announce(acao==='adicionar'?'Senha adicionada.':acao==='chamar'||acao==='repetir'?'Chamada registrada. A voz sai na tela de exibição, se ativada.':acao==='limpar'?'Tela limpa.':acao==='revogar'?'TV desconectada.':'Chave criada. Digite na TV.');
      return true;
    }catch{
      if(epoch===version&&operation===current&&dialog.open){state=null;uncertain=uncertain||acao!=='listar';by('rwtv-status').dataset.offline='1';announce(uncertain?'Não confirmei a ação. Aguarde a atualização da fila antes de repetir.':'Sem conexão. Tentarei atualizar a fila.');}
      return false;
    }finally{
      clearTimeout(timer);
      if(operation===current){operation=null;if(epoch===version&&dialog.open)paint();}
    }
  }
  window.rwdentPainelTV={open({client,clinicaId,primeiroNome}={}){
    if(!client||!clinicaId) return false;
    stopOperation();context={client,clinicaId};create();state=null;uncertain=false;epoch++;
    selectedName=String(primeiroNome||'').trim().split(/\s+/)[0].slice(0,25);
    by('rwtv-usar-nome').hidden=!selectedName;
    by('rwtv-nome').value='';by('rwtv-nome').placeholder=selectedName?'Opcional: '+selectedName:'Deixe em branco para usar só a senha';
    by('rwtv-chave').value='';by('rwtv-chave-label').hidden=true;paint();announce('Sincronizando…');by('rwtv-status').dataset.offline='1';
    if(!dialog.open) dialog.showModal();
    clearInterval(refreshTimer);operar('listar');refreshTimer=setInterval(()=>operar('listar'),3000);return true;
  },close(){if(dialog?.open)dialog.close();context=null;state=null;}};
})();
