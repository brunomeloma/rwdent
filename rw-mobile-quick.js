/* Compact phone navigation. Only presentation: original tab handlers and
   permission checks are used unchanged, including on desktop. */
(() => {
  'use strict';
  const quick = new Set(['info','historico','orcamentos','financeiro']);
  function enhancePatientTabs(panel) {
    const tabs = panel.querySelector('.pac-tabs');
    if (!tabs || tabs.dataset.rwQuickReady) return;
    const buttons = Array.from(tabs.querySelectorAll(':scope > button.pac-tab'));
    if (!buttons.length) return;
    const advanced = [];
    for (const b of buttons) {
      const tab = (b.getAttribute('onclick') || '').match(/^renderPatientDetail\('([a-z_]+)'\)$/)?.[1];
      if (!tab || !quick.has(tab)) {
        b.dataset.rwAdvanced = 'true';
        advanced.push(b);
      } else b.dataset.rwQuick = 'true';
    }
    if (!advanced.length) return;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'pac-tab rw-patient-advanced-toggle';
    const icon = document.createElement('i');
    icon.className = 'ti ti-layout-grid';
    icon.setAttribute('aria-hidden','true');
    const label = document.createElement('span');
    const caret = document.createElement('i');
    caret.className = 'ti ti-chevron-down';
    caret.setAttribute('aria-hidden','true');
    toggle.append(icon,label,caret);
    const setExpanded = (expanded) => {
      tabs.dataset.rwExpanded = String(expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      label.textContent = expanded ? 'Ocultar opções avançadas' : 'Atendimento completo';
    };
    setExpanded(advanced.some(b => b.classList.contains('active')));
    toggle.addEventListener('click', () => setExpanded(tabs.dataset.rwExpanded !== 'true'));
    tabs.append(toggle);
    tabs.dataset.rwQuickReady = 'true';
  }
  function init() {
    const panel = document.getElementById('painel-paciente');
    if (!panel) return;
    enhancePatientTabs(panel);
    // renderPatientDetail replaces the panel directly; observe only this node.
    new MutationObserver(() => enhancePatientTabs(panel)).observe(panel,{childList:true});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
