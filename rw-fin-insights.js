/* RWDent · análise financeira somente leitura. Não persiste nem altera catálogo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RW_FIN_INSIGHTS = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const nums = value => {
    if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value.trim())) return null;
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 1e10 ? n : null;
  };
  const cents = value => { const n = nums(value); return n === null ? null : Math.round(n * 100); };
  const arr = x => Array.isArray(x) ? x : [];
  const brl = value => value === null ? '—' : new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'}).format(value/100);
  const asId = value => typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  const date = x => {
    if (typeof x !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(x)) return null;
    const d = new Date(x + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === x ? x : null;
  };
  const dateBR = x => x ? x.split('-').reverse().join('/') : '';
  const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sum = (xs,key) => xs.reduce((a,x)=>a+x[key],0);
  const card = (forma, parcelas) => {
    const name = typeof forma === 'string' ? forma.toLowerCase().trim() : '';
    if (name === 'debito') return {type:'debito'};
    if (/^credito\d+$/.test(name)) return {type:'credito',n:Number(name.slice(7))};
    if (name === 'credito') return {type:'credito',n:nums(parcelas)};
    if (['pix','dinheiro','transferencia','transferência'].includes(name)) return {type:'sem_cartao'};
    return null;
  };
  function feeEstimate(sale, paid, feeConfig) {
    // Há valor/forma do pagamento, mas não há conciliação/taxa efetiva histórica.
    if (!Array.isArray(sale.pagamentos) || !sale.pagamentos.length) return paid === 0 ? 0 : null;
    let amount = 0, observed = 0;
    for (const p of sale.pagamentos) {
      const v = cents(p?.valor);
      if (v === null) return null;
      if (!v) continue;
      observed += v;
      const method = card(p.forma,p.parcelas_cartao);
      if (!method) return null;
      if (method.type === 'sem_cartao') continue;
      const rate = nums(method.type === 'debito' ? feeConfig?.debito :
        Number.isInteger(method.n) && method.n >= 1 ? feeConfig?.credito?.[method.n-1] : null);
      if (rate === null || rate >= 100) return null;
      amount += Math.round(v*rate/100);
    }
    return observed === paid ? amount : null;
  }
  // Centavos preservados: desconto/acréscimo e pagamentos são rateio analítico
  // proporcional ao preço registrado das linhas, nunca altera a venda.
  function allocate(total,weights) {
    if (total === null) return null;
    const w = weights.reduce((a,b)=>a+b,0);
    if (!w) return total === 0 ? weights.map(()=>0) : null;
    const raw = weights.map(x=>total*x/w);
    const out = raw.map(Math.floor);
    let missing = total-out.reduce((a,b)=>a+b,0);
    raw.map((x,i)=>[x-out[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1])
      .forEach(([,i])=>{if(missing>0){out[i]++;missing--;}});
    return missing === 0 ? out : null;
  }
  function summarize({periodSales, allSales, expenses, procedures, feeConfig, costFor, paidFor, today}) {
    const catalog = new Map(arr(procedures).map(p=>[asId(p?.id),p]));
    const groups = new Map();
    const receivables = [];
    let unknownOpen = 0, legacyReceipts = 0, invalidLineSales = 0, feeKnownSales = 0, feeUnknownSales = 0, estimatesFee = 0;
    let expenseMissing = 0, expenseRegistered = 0, received = 0;
    for (const e of arr(expenses)) {
      const amount = cents(e?.valor);
      if (amount === null) expenseMissing++; else expenseRegistered += amount;
    }
    const finalized = s => s && s.status === 'finalizada';
    const getPaid = sale => {
      if (Array.isArray(sale.pagamentos) && sale.pagamentos.some(p=>cents(p?.valor)===null)) return null;
      if (!Array.isArray(sale.pagamentos) && cents(sale.total)===null) return null;
      return cents(paidFor(sale));
    };
    for (const sale of arr(allSales).filter(finalized)) {
      const total = cents(sale.total), paid = getPaid(sale);
      if (total === null || paid === null) { unknownOpen++; continue; }
      const balance = Math.max(0,total-paid);
      if (!balance) continue;
      const due = date(sale.vencimento);
      const state = !due || !date(today) ? 'sem_data' : due < today ? 'vencido' : due === today ? 'hoje' : 'a_vencer';
      receivables.push({id:asId(sale.id), total, paid, balance, due, state});
    }
    receivables.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||b.balance-a.balance||a.id.localeCompare(b.id));
    for (const sale of arr(periodSales).filter(finalized)) {
      const total = cents(sale.total), paid = getPaid(sale);
      if (paid !== null) received += paid;
      if (paid && !Array.isArray(sale.pagamentos)) legacyReceipts++;
      const fee = paid === null ? null : feeEstimate(sale,paid,feeConfig);
      if (fee === null) feeUnknownSales++; else if (paid) { feeKnownSales++; estimatesFee += fee; }
      const lines = arr(sale.itens);
      const parsed = lines.map(i=>{
        const q = nums(i?.qtd), unit = cents(i?.precoUnit);
        return {item:i, q, weight:q !== null && q>0 && unit !== null ? Math.round(q*unit) : null};
      });
      if (!parsed.length || parsed.some(x=>x.weight===null)) { invalidLineSales++; continue; }
      const weights = parsed.map(x=>x.weight);
      const billedAlloc = allocate(total,weights), paidAlloc = allocate(paid,weights), feeAlloc = allocate(fee,weights);
      if (!billedAlloc || !paidAlloc) { invalidLineSales++; continue; }
      parsed.forEach(({item,q},i)=>{
        const procId = asId(item.procId), comboId = asId(item.comboId), label = String(item.nome||'Sem nome').slice(0,160);
        const key = comboId ? 'combo:'+comboId : procId ? 'proc:'+procId : 'avulso:'+label;
        const group = groups.get(key) || {key,label,q:0,billed:0,paid:0,cost:0,fee:0,costMissing:0,feeMissing:0};
        const proc = !comboId && procId ? catalog.get(procId) : null;
        // Só mostramos custo atual quando os componentes foram cadastrados.
        // Não confundimos baixa registrada de estoque com valor monetário histórico.
        const costBase = proc && ['insumos','tempo','laboratorio'].every(k=>nums(proc[k])!==null) ? cents(costFor(proc)) : null;
        group.q += q;
        group.billed += billedAlloc[i];
        group.paid += paidAlloc[i];
        if (costBase === null) group.costMissing++; else group.cost += Math.round(costBase*q);
        if (feeAlloc === null) group.feeMissing++; else group.fee += feeAlloc[i];
        groups.set(key,group);
      });
    }
    const rows = [...groups.values()].sort((a,b)=>b.paid-a.paid||a.label.localeCompare(b.label,'pt-BR')).map(r=>({
      ...r, result:r.costMissing || r.feeMissing ? null : r.paid-r.fee-r.cost
    }));
    return {rows, receivables, unknownOpen, legacyReceipts, invalidLineSales, feeKnownSales, feeUnknownSales, estimatesFee,
      expenseMissing, expenseRegistered, received, outstanding:sum(receivables,'balance'),
      overdue:sum(receivables.filter(x=>x.state==='vencido'),'balance'),
      dueToday:sum(receivables.filter(x=>x.state==='hoje'),'balance'),
      upcoming:sum(receivables.filter(x=>x.state==='a_vencer'),'balance'),
      undated:sum(receivables.filter(x=>x.state==='sem_data'),'balance')};
  }
  function render(el,data,periodLabel) {
    const m = summarize(data);
    const card = (label,value,detail) => '<div class="rw-fin-read-kpi"><span>'+esc(label)+'</span><strong>'+esc(brl(value))+'</strong><small>'+esc(detail)+'</small></div>';
    const cell = (label,value) => '<td data-label="'+esc(label)+'">'+esc(value)+'</td>';
    const tbl = (head,rows) => '<div class="rw-fin-read-table"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
    const badges = {vencido:'Vencido',hoje:'Vence hoje',a_vencer:'A vencer',sem_data:'Sem vencimento'};
    const notice = [
      m.legacyReceipts?m.legacyReceipts+' venda(s) antiga(s) sem extrato seguem a convenção de recebimento do painel.':'',
      m.invalidLineSales?m.invalidLineSales+' venda(s) sem detalhamento suficiente ficaram fora do rateio por procedimento.':'',
      m.feeUnknownSales?m.feeUnknownSales+' venda(s) sem base completa para estimar taxa.':'',
      m.expenseMissing?m.expenseMissing+' despesa(s) sem valor válido não entram no total.':''
    ].filter(Boolean).join(' ');
    el.innerHTML = '<div class="rw-fin-read-head"><div><h2>Resultado e recebimentos</h2><p>Vendas finalizadas no período '+esc(periodLabel)+'. Somente leitura.</p></div><span>Conferência financeira</span></div>'+
      '<div class="rw-fin-read-kpis">'+
      card('Recebido no registro',m.received,'Segundo vendas do período, não é conciliação bancária.')+
      card('Taxas estimadas',m.feeKnownSales?m.estimatesFee:null,m.feeKnownSales+' venda(s) com pagamentos e tabela suficientes.')+
      card('Despesas registradas',m.expenseRegistered,'Lançamentos do período. Não são atribuídos por procedimento.')+
      card('Saldo a receber',m.outstanding,'Todo o histórico de vendas finalizadas.')+
      '</div><details open><summary>Resultado estimado por procedimento <span>· '+m.rows.length+'</span></summary>'+
      '<p>O valor da venda e o recebido são distribuídos pelo valor original dos itens. Resultado = recebido rateado menos taxas estimadas pela tabela atual e custo total estimado do procedimento pelo cadastro atual. Não é lucro contábil nem inclui despesas gerais ou comissões. Sem dados completos, o resultado fica em branco.</p>'+
      (m.rows.length?tbl(['Procedimento','Qtd.','Valor rateado','Recebido rateado','Custo estimado','Taxa estimada','Resultado estimado'],
        m.rows.map(r=>'<tr>'+cell('Procedimento',r.label)+cell('Qtd.',r.q.toLocaleString('pt-BR'))+cell('Valor rateado',brl(r.billed))+cell('Recebido rateado',brl(r.paid))+cell('Custo estimado',brl(r.costMissing?null:r.cost))+cell('Taxa estimada',brl(r.feeMissing?null:r.fee))+cell('Resultado estimado',brl(r.result))+'</tr>').join('')):'<p>Nenhum procedimento com valores suficientes neste período.</p>')+
      (notice?'<p class="rw-fin-read-notice">'+esc(notice)+'</p>':'')+
      '</details><details open><summary>Parcelas e saldos a receber <span>· '+m.receivables.length+'</span></summary>'+
      '<p>Todo o histórico. Mostra o saldo da venda no vencimento cadastrado; sem data, não presume parcelas nem prevê repasses da maquininha.</p>'+
      '<div class="rw-fin-read-buckets"><span>Vencido <b>'+brl(m.overdue)+'</b></span><span>Hoje <b>'+brl(m.dueToday)+'</b></span><span>A vencer <b>'+brl(m.upcoming)+'</b></span><span>Sem vencimento <b>'+brl(m.undated)+'</b></span></div>'+
      (m.receivables.length?tbl(['Venda','Vencimento','Situação','Recebido','Saldo'],
        m.receivables.map(r=>'<tr>'+cell('Venda',r.id?'#'+r.id:'—')+cell('Vencimento',dateBR(r.due)||'—')+cell('Situação',badges[r.state])+cell('Recebido',brl(r.paid))+cell('Saldo',brl(r.balance))+'</tr>').join('')):'<p>Nenhuma venda finalizada com saldo em aberto.</p>')+
      (m.unknownOpen?'<p class="rw-fin-read-notice">'+m.unknownOpen+' venda(s) com saldo indeterminado por falta de dados.</p>':'')+
      '</details>';
    return m;
  }
  return {summarize,render};
});
