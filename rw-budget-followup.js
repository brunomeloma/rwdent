/* Dados administrativos mínimos do CRM. Não envia notificações nem grava dados clínicos. */
(function(){
  'use strict';
  const etapas={novo:'Não iniciado',em_contato:'Em contato',aguardando:'Aguardando retorno',pausado:'Pausado'};
  function open({matches,load,save}){
    document.getElementById('rw-budget-followup-dialog')?.remove();
    const dialog=document.createElement('dialog');dialog.id='rw-budget-followup-dialog';
    dialog.innerHTML=`<form method="dialog" aria-label="Registrar acompanhamento">
      <h3>Acompanhamento da proposta</h3><p>Controle interno. Não envia mensagens nem altera o orçamento.</p>
      <label>Etapa<select name="etapa">${Object.entries(etapas).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
      <label>Data para conferir de novo<input type="date" name="lembrete" min="2000-01-01" max="2100-12-31"></label>
      <p role="status">Consultando acompanhamento…</p>
      <button type="submit" value="cancel" class="btn-secondary">Fechar</button>
      <button type="button" class="btn-primary" data-save disabled>Salvar acompanhamento</button>
    </form>`;
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
    const $=s=>dialog.querySelector(s),status=$('[role=status]'),button=$('[data-save]');
    let rev=0;
    const live=()=>dialog.isConnected&&matches();
    Promise.resolve().then(load).then(row=>{
      if(!live())return;
      if(row){
        rev=Number(row.revisao);
        if(!Number.isSafeInteger(rev)||rev<1||!Object.hasOwn(etapas,row.etapa))throw Error();
        $('[name=etapa]').value=row.etapa;$('[name=lembrete]').value=row.lembrete||'';
      }
      status.textContent=row?.lembrete&&row.lembrete<=hoje()?'Lembrete interno para hoje ou em atraso.':'Sem notificações automáticas.';
      button.disabled=false;
    }).catch(()=>{if(live())status.textContent='Acompanhamento compartilhado indisponível. Nenhum dado foi gravado.';});
    button.addEventListener('click',async()=>{
      if(button.disabled||!live()||!dialog.querySelector('form').reportValidity())return;
      button.disabled=true;
      status.textContent='Confirmando…';
      try{
        const next=Number(await save($('[name=etapa]').value,$('[name=lembrete]').value||null,rev));
        if(!live())return;
        if(!Number.isSafeInteger(next)||next!==rev+1)throw Error();
        rev=next;
        status.textContent='Acompanhamento salvo.';
        button.disabled=false;
      }catch{
        if(live())status.textContent='Gravação não confirmada. Feche e reabra para conferir o estado atual.';
      }
    });
  }
  window.RW_BUDGET_FOLLOWUP={open};
})();
