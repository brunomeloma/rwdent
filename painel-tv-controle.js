(() => {
  'use strict';
  let context, dialog, selectedName='', operation=null, refreshTimer, state=null, epoch=0, uncertain=false;
  const stopOperation=()=>{operation?.controller.abort();operation=null;};
  const by=id=>dialog.querySelector('#'+id);
  function create(){
    if(dialog) return;
    dialog=document.createElement('dialog');
    dialog.id='rw-painel-equipe';
    dialog.style.cssText='box-sizing:border-box;inset:0;margin:auto;border:1px solid var(--rw-line,#e7d1c6);border-radius:20px;padding:clamp(12px,3vw,24px);width:min(calc(100vw - 20px),660px);max-width:calc(100vw - 20px);max-height:calc(100dvh - 28px);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;font:inherit;color:var(--dark,#272727);background:var(--surface,#fffdf8);box-shadow:0 20px 80px #4a2a1f40';
    dialog.innerHTML=`<style>
      #rw-painel-equipe [hidden]{display:none!important}
      #rw-painel-equipe button:disabled{opacity:.48!important;cursor:default!important}
      #rw-painel-equipe .rwtv-tv-card{border:1px solid var(--rw-line,#d8cbbf);background:var(--rw-paper,#f7f3ec);border-radius:13px;padding:12px;margin:12px 0}
      #rw-painel-equipe .rwtv-tv-title{display:flex;justify-content:space-between;align-items:center;gap:7px;flex-wrap:wrap}
      #rw-painel-equipe .rwtv-tv-actions{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:6px;margin-top:9px}
      #rw-painel-equipe .rwtv-tv-actions>*{min-width:0;white-space:normal!important;text-align:center;display:flex;align-items:center;justify-content:center;min-height:44px;padding:8px 7px!important;font-size:13px!important;line-height:1.25}
      #rw-painel-equipe .rwtv-tv-actions>a{text-decoration:none}
      #rw-painel-equipe .rwtv-pair-state{font-size:11px;color:var(--rw-muted,#6b675e)}
      #rw-painel-equipe #rwtv-config{margin-top:10px;border-top:1px solid var(--rw-line,#e4d3c6);padding-top:10px}
      #rw-painel-equipe #rwtv-config p{font-size:12px;line-height:1.45;margin:0 0 9px}
      #rw-painel-equipe #rwtv-status{background:var(--rw-paper,#f7f3ec);border-radius:8px;padding:8px 10px;min-height:20px;font-size:12px;margin:8px 0}
      @media(max-width:360px){#rw-painel-equipe .rwtv-tv-actions{grid-template-columns:1fr}}
      </style><header style="display:flex;justify-content:space-between;gap:14px;align-items:start"><div><small style="color:#8e402b;font-weight:800">RECEPÇÃO · RWDENT</small><h2 style="margin:5px 0">Painel de chamadas</h2></div><button type="button" class="btn-secondary" id="rwtv-fechar" aria-label="Fechar">✕</button></header>
      <section class="rwtv-tv-card" aria-label="Configuração da TV e da voz">
        <div class="rwtv-tv-title"><strong>TV da recepção</strong><span id="rwtv-pair-state" class="rwtv-pair-state" role="status">Verificando chave…</span></div>
        <div class="rwtv-tv-actions"><a id="rwtv-open-screen" class="btn-primary" href="painel-tv.html" target="_blank" rel="noopener">▣ Abrir TV / testar voz</a><button type="button" class="btn-secondary" id="rwtv-config-toggle" aria-controls="rwtv-config" aria-expanded="false">Conectar / configurar TV</button></div>
        <div id="rwtv-config" hidden><p>1. Abra a tela da TV e escolha <b>Gerar código</b>.<br>2. Digite aqui os 8 números que aparecem nela.<br>3. Confirme a clínica na TV. Não precisa digitar uma chave longa.</p><form id="rwtv-short-form" style="display:grid;gap:6px"><label for="rwtv-short">Código exibido na TV</label><input id="rwtv-short" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="0000 0000" style="font:inherit;font-size:18px;padding:9px;border:1px solid var(--rw-line,#d2ada0);border-radius:9px"><button type="submit" id="rwtv-vincular" class="btn-primary">Conectar pelo código</button><p id="rwtv-short-status" role="status" aria-live="polite"></p></form><div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:9px"><button type="button" class="btn-secondary" id="rwtv-revogar">Desconectar TV</button></div><details style="margin-top:9px"><summary style="cursor:pointer">Alternativa: chave manual</summary><button type="button" class="btn-secondary" id="rwtv-parear">Gerar chave de 8 horas</button><label id="rwtv-chave-label" hidden style="margin-top:10px;display:block">Copie ou digite na TV (não compartilhe): <input id="rwtv-chave" readonly autocomplete="off" style="width:100%;padding:8px;font:inherit;font-size:16px"></label></details></div>
      </section>
      <p style="margin:8px 0 12px;font-size:13px;line-height:1.45">Chame pela senha ou pelo primeiro nome, se adequado à privacidade da recepção. O áudio sai na tela de exibição.</p>
      <form id="rwtv-add" style="display:grid;gap:8px"><label for="rwtv-nome">Primeiro nome (opcional)</label><input id="rwtv-nome" autocomplete="off" maxlength="25" placeholder="Ex.: Marina (opcional)" style="padding:11px;border:1px solid #d2ada0;border-radius:10px;font:inherit;font-size:16px"><button type="button" class="btn-secondary" id="rwtv-usar-nome" hidden>Usar primeiro nome da agenda</button><button type="submit" class="btn-primary">Gerar senha e adicionar à fila</button></form>
      <h3 style="margin:20px 0 8px">Na tela agora</h3><div id="rwtv-chamada" style="font-size:21px;font-weight:800;color:#7a3020">—</div>
      <div style="margin:13px 0;display:flex;gap:7px;flex-wrap:wrap"><button type="button" class="btn-primary" id="rwtv-chamar">Chamar próxima</button><button type="button" class="btn-secondary" id="rwtv-repetir">Repetir</button><button type="button" class="btn-secondary" id="rwtv-limpar">Limpar TV</button></div>
      <p id="rwtv-status" role="status" aria-live="polite"></p>
      <h3>Fila de espera <span id="rwtv-contagem"></span></h3><ol id="rwtv-fila"></ol>`;
    document.body.append(dialog);
    by('rwtv-fechar').onclick=()=>dialog.close();
    by('rwtv-config-toggle').onclick=()=>{const panel=by('rwtv-config');panel.hidden=!panel.hidden;by('rwtv-config-toggle').setAttribute('aria-expanded',String(!panel.hidden));by('rwtv-config-toggle').textContent=panel.hidden?'Conectar / configurar TV':'Ocultar configuração';};
    dialog.addEventListener('close',()=>{clearInterval(refreshTimer);epoch++;stopOperation();by('rwtv-chave').value='';by('rwtv-chave-label').hidden=true;});
    by('rwtv-usar-nome').onclick=()=>{by('rwtv-nome').value=selectedName;};
    by('rwtv-short-form').onsubmit=async e=>{
      e.preventDefault();const input=by('rwtv-short'),code=input.value.trim().replace(/[ -]/g,'');input.blur();
      if(!/^\d{8}$/.test(code)){by('rwtv-short-status').textContent='Digite os oito números que aparecem na TV.';return;}
      by('rwtv-short-status').textContent='Conectando…';
      if(await operar('vincular',{p_codigo:code}))input.value='';
    };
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
    by('rwtv-pair-state').textContent=!state?'Verificando chave…':state.pareada?'Chave da TV ativa':'TV ainda sem chave';
    by('rwtv-fila').replaceChildren(...q.map(it=>{const el=document.createElement('li');el.textContent=rotulo(it);return el;}));
    const working=!!operation&&operation.acao!=='listar';
    by('rwtv-vincular').disabled=working||!state?.dono;by('rwtv-parear').disabled=working||!state?.dono;by('rwtv-revogar').disabled=working||!state?.dono||!state?.pareada;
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
      let query=acao==='vincular'?context.client.rpc('rw_painel_tv_vincular',{p_clinica:String(context.clinicaId),...extra}):context.client.rpc('rw_painel_tv_operar',{p_clinica:String(context.clinicaId),p_acao:acao,...extra});
      if(typeof query.abortSignal==='function')query=query.abortSignal(controller.signal);
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('tempo esgotado'));},8000);});
      const {data,error}=await Promise.race([query,timeout]);
      if(epoch!==version||!dialog.open||operation!==current)return false;
      if(error||!data)throw Error('falha');
      if(acao==='vincular'){
        if(data.status!=='aguardando_tv'){by('rwtv-short-status').textContent=data.status==='negado'?'Somente o titular pode conectar uma TV.':'Código inválido ou vencido. Gere outro na TV.';return false;}
        by('rwtv-short-status').textContent='Código aceito! Confirme a clínica na tela da TV.';announce('Código aceito! Confirme a clínica na tela da TV.');return true;
      }
      state=data;
      if(acao==='listar'){
        if(by('rwtv-status').dataset.offline){delete by('rwtv-status').dataset.offline;announce(uncertain?'Conexão restabelecida. Confira a chamada e a fila antes de repetir.':'Conexão restabelecida.');uncertain=false;}
      }else announce(acao==='adicionar'?'Senha adicionada.':acao==='chamar'||acao==='repetir'?'Chamada registrada. A voz sai na tela de exibição, se ativada.':acao==='limpar'?'Tela limpa.':acao==='revogar'?'TV desconectada.':'Chave criada. Digite na TV.');
      return true;
    }catch{
      if(epoch===version&&operation===current&&dialog.open){if(acao==='vincular')by('rwtv-short-status').textContent='Não confirmei a conexão. Confira a tela da TV antes de tentar outra vez.';state=null;uncertain=uncertain||acao!=='listar';by('rwtv-status').dataset.offline='1';announce(uncertain?'Não confirmei a ação. Aguarde a atualização da fila antes de repetir.':'Sem conexão. Tentarei atualizar a fila.');}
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
    by('rwtv-nome').value='';by('rwtv-nome').placeholder=selectedName?'Opcional: '+selectedName:'Ex.: Marina (opcional)';
    by('rwtv-chave').value='';by('rwtv-chave-label').hidden=true;by('rwtv-short').value='';by('rwtv-short-status').textContent='';by('rwtv-config').hidden=true;by('rwtv-config-toggle').setAttribute('aria-expanded','false');by('rwtv-config-toggle').textContent='Conectar / configurar TV';paint();announce('Sincronizando…');by('rwtv-status').dataset.offline='1';
    if(!dialog.open) dialog.showModal();
    clearInterval(refreshTimer);operar('listar');refreshTimer=setInterval(()=>operar('listar'),3000);return true;
  },close(){if(dialog?.open)dialog.close();context=null;state=null;}};
})();
