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
  const rows=root.matches?.('#pac-dropdown [onmousedown],.appt-info[onclick],#vr-dropdown>[onclick]')?[root,...root.querySelectorAll('#pac-dropdown [onmousedown],.appt-info[onclick],#vr-dropdown>[onclick]')]:root.querySelectorAll('#pac-dropdown [onmousedown],.appt-info[onclick],#vr-dropdown>[onclick]');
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
  const avatar=document.getElementById('logout-avatar');
  if(avatar&&!avatar.matches('button')){avatar.setAttribute('role','button');avatar.setAttribute('aria-label','Sair da conta');avatar.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();avatar.click();}});}
  const navs=document.querySelectorAll('.topnav-links,.topnav-right,.mobile-bottom-nav');
  navs.forEach(n=>new MutationObserver(syncNav).observe(n,{subtree:true,attributes:true,attributeFilter:['class']}));
  const app=document.getElementById('app');
  if(app)new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)enrich(n)}))).observe(app,{subtree:true,childList:true});
  let fullH=window.visualViewport?.height||innerHeight,lastW=innerWidth;
  function saleKeyboard(){const h=window.visualViewport?.height||innerHeight,editing=!!document.activeElement?.closest('.vr-mobile input,.vr-mobile textarea');if(Math.abs(innerWidth-lastW)>60){lastW=innerWidth;fullH=innerHeight;}if(!editing)fullH=Math.max(h,innerHeight);document.body.classList.toggle('rw-sale-keyboard',editing&&Math.max(fullH,innerHeight)-h>100);}
  window.visualViewport?.addEventListener('resize',saleKeyboard);window.addEventListener('resize',saleKeyboard);document.addEventListener('focusin',saleKeyboard);document.addEventListener('focusout',()=>requestAnimationFrame(saleKeyboard));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.querySelector('.tn-group.open')){const button=document.querySelector('.tn-group.open .tn-group-btn');if(typeof tnClose==='function')tnClose();button?.focus();}});
 }
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',init,{once:true}):init();
})();
