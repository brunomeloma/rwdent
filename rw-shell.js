/* Acessibilidade da interface existente (sem chamadas de rede). */
(function(){
 'use strict';
 const iconNames=[[/removerAgendamento\(/,'Excluir agendamento'],
  [/calNavigate\(-1\)/,'Período anterior'],[/calNavigate\(1\)/,'Próximo período'],[/calFullscreen\(/,'Alternar tela cheia do calendário'],
  [/galeriaLbClose\(/,'Fechar galeria'],[/galeriaLbNav\(-1\)/,'Imagem anterior'],[/galeriaLbNav\(1\)/,'Próxima imagem'],
  [/fecharBuscaGlobal\(/,'Fechar busca'],[/tnClose\(/,'Fechar menu'],[/location\.reload\(/,'Recarregar página']
 ];
 function enrich(root){
  if(!root||!root.querySelectorAll)return;
  const nodes=root.matches?.('button')?[root,...root.querySelectorAll('button')]:root.querySelectorAll('button');
  nodes.forEach(b=>{
   if(b.hasAttribute('aria-label')||b.textContent.trim())return;
   const title=b.getAttribute('title')||b.dataset.tooltip;
   if(title){b.setAttribute('aria-label',title);return;}
   const code=b.getAttribute('onclick')||'';
   const match=iconNames.find(([pattern])=>pattern.test(code));
   if(match)b.setAttribute('aria-label',match[1]);
  });
  // Existing clickable patient rows remain wired to their original handlers.
  const rows=root.matches?.('#pac-dropdown [onmousedown],.appt-info[onclick]')?[root,...root.querySelectorAll('#pac-dropdown [onmousedown],.appt-info[onclick]')]:root.querySelectorAll('#pac-dropdown [onmousedown],.appt-info[onclick]');
  rows.forEach(row=>{if(row.dataset.rwKeyboard)return;row.dataset.rwKeyboard='1';row.setAttribute('role','button');row.tabIndex=0;row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(row.hasAttribute('onmousedown'))row.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));else row.click();}})});
  root.querySelectorAll('.form-group').forEach(g=>{
    const label=g.querySelector('label');const control=g.querySelector('input[id],select[id],textarea[id]');
    if(label&&control&&!label.htmlFor)label.htmlFor=control.id;
  });
 }
 function syncNav(){
  const bottom=document.querySelector('.mobile-bottom-nav'),more=document.getElementById('mobile-mais-btn');
  if(bottom&&more){const active=!!bottom.querySelector('button[data-tab].active');if(more.classList.contains('active')===active)more.classList.toggle('active',!active);}

  document.querySelectorAll('.tn-group').forEach(group=>{
    const button=group.querySelector('.tn-group-btn');const sub=group.querySelector('.tn-dropdown');if(!button||!sub)return;
    if(!sub.id)sub.id=group.id+'-menu';
    button.setAttribute('aria-controls',sub.id);
    button.setAttribute('aria-expanded',String(group.classList.contains('open')));
    if(sub.querySelector('[data-tab].active')&&!button.classList.contains('has-active'))button.classList.add('has-active');
  });
  document.querySelectorAll('.topnav-item[data-tab],.tn-dropdown-item[data-tab],.mobile-nav-item[data-tab]').forEach(b=>{
    if(b.classList.contains('active'))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
 }
 function init(){
  enrich(document);syncNav();
  const connection=document.getElementById('rw-connection-status');
  if(connection){
    const syncConnection=()=>{connection.hidden=navigator.onLine!==false};
    window.addEventListener('online',syncConnection);
    window.addEventListener('offline',syncConnection);
    syncConnection();
  }
  const avatar=document.getElementById('logout-avatar');
  if(avatar&&!avatar.matches('button')){avatar.setAttribute('role','button');avatar.setAttribute('aria-label','Sair da conta');avatar.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();avatar.click();}});}
  const more=document.getElementById('mobile-mais-btn');
  const drawer=document.getElementById('mobile-more-overlay');
  const phone=window.matchMedia('(max-width:768px)');
  if(more&&drawer){
    let wasOpen=false;
    const syncDrawer=()=>{
      if(!phone.matches&&drawer.classList.contains('show'))drawer.classList.remove('show');
      const open=drawer.classList.contains('show');
      more.setAttribute('aria-expanded',String(open));
      if(open&&!wasOpen)drawer.querySelector('.rw-more-close')?.focus({preventScroll:true});
      if(!open&&wasOpen&&phone.matches&&drawer.contains(document.activeElement))more.focus({preventScroll:true});
      wasOpen=open;
    };
    new MutationObserver(syncDrawer).observe(drawer,{attributes:true,attributeFilter:['class']});
    if(phone.addEventListener)phone.addEventListener('change',syncDrawer);else phone.addListener(syncDrawer);
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&drawer.classList.contains('show')){
        e.preventDefault();drawer.classList.remove('show');
      }
    });
    syncDrawer();
  }
  const navs=document.querySelectorAll('.topnav-links,.topnav-right,.mobile-bottom-nav');
  navs.forEach(n=>new MutationObserver(syncNav).observe(n,{subtree:true,attributes:true,attributeFilter:['class']}));
  const app=document.getElementById('app');
  if(app)new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)enrich(n)}))).observe(app,{subtree:true,childList:true});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.querySelector('.tn-group.open')){const button=document.querySelector('.tn-group.open .tn-group-btn');if(typeof tnClose==='function')tnClose();button?.focus();}});
 }
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',init,{once:true}):init();
})();
