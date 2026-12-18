/* Pure read-only helper mirrored from lib/ai-clinic-tools.js for the isolated demo. No network. */
(function(){ const module={exports:{}};
'use strict';
// Pure, read-only display helpers over ONE permission-checked clinic row.
// Never send arguments or results to a language model. No writes or provider calls.
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ');
const integerUnits = new Set(['unid','und','unidade','uni','kit','caixa','cx','frasco','seringa','ampola','capsula','pacote','pote','par','peca','pc','rolo','placa']);
const PROCS_GLOBAL_KEYWORDS = [
  'profilaxia','limpeza','flúor','clareamento','aparelho','ortodon','manutenção mensal',
  'instalação aparel','remoção de aparel','contenção','placa miorr','toxina','documentação',
  'moldagem','radiografia','tomografia','fotografia','consulta','orientação','prótese total',
  'prótese parcial','implante - fase prot'
];
const PROCS_POR_DENTE_KEYWORDS = [
  'restaur','resina','amalgama','civ','faceta','recontorno','selante','coroa','cimentação','núcleo',
  'exodontia','extração','siso','implante','endodontia','canal','pulpotomia','pulpectomia',
  'curativo','retratamento','apicectomia','capeamento','urgência endodôntica',
  'raspagem subgengival','gengivoplastia','frenectomia','biópsia','parendodôntica',
  'núcleo intrarradicular'
];
const variableProc = new Set([46,215,216,217,218,219,220]);
const object = x => !!x && typeof x==='object' && !Array.isArray(x);
const parseField = (cfg,k,list) => {
  let x = cfg?.[k];
  if(typeof x==='string'){ try{x=JSON.parse(x)}catch{return null} }
  return list ? (Array.isArray(x)?x:null) : (object(x)?x:null);
};
const safetext = s => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,160) : '';
const validId = x => (typeof x==='number' || typeof x==='string' && /^\d+$/.test(x)) && Number.isSafeInteger(Number(x)) && Number(x)>0;
const decimal = x => typeof x==='number' && Number.isFinite(x) || typeof x==='string' && /^\d+(?:\.\d+)?$/.test(x.trim()) && Number.isFinite(Number(x));
const dinheiro = n => Number(n.toFixed(2));
const result = (tipo,data) => ({ok:true,tipo,...data});
const erro = (codigo,mensagem,extra={}) => ({ok:false,codigo,mensagem,...extra});
const revisar = (tela,mensagem,extra={}) => erro('revisao_nativa',mensagem,{tela,...extra});
const ativo = r => object(r) && validId(r.id) && safetext(r.nome) && r.ativo!==false && !r.arquivado;
const candidato = r => ({id:Number(r.id),nome:safetext(r.nome)});
function buscar(lista,args,tela){
  if (!object(args)) return erro('entrada_invalida','Informe o nome ou selecione um item.');
  if (args.id != null && (args.nome != null || !validId(args.id))) return erro('entrada_invalida','Selecione um único item.');
  const q=norm(args.nome);
  if (args.id==null && (typeof args.nome!=='string' || q.length<2 || q.length>160))
    return erro('entrada_invalida','Informe o nome ou selecione um item.');
  const exatos=lista.filter(p=>args.id!=null?Number(p.id)===Number(args.id):norm(p.nome)===q);
  if (exatos.length===1) return {item:exatos[0]};
  const sugestoes=exatos.length?exatos:args.id!=null?[]:lista.filter(p=>norm(p.nome).includes(q));
  if (sugestoes.length) return erro('selecionar_item','Selecione o item de nome exato para continuar.',{tela,alternativas:sugestoes.slice(0,8).map(candidato)});
  return erro('nao_encontrado','Não encontrei esse item ativo no cadastro.',{tela});
}
function tipoCobranca(p) {
  const tipo=p.tipoCobranca||p.tipo_cobranca;
  if (tipo) return ['global','por_dente'].includes(tipo)?tipo:null;
  const n=p.nome.toLowerCase();
  if(PROCS_GLOBAL_KEYWORDS.some(k=>n.includes(k))) return 'global';
  if(PROCS_POR_DENTE_KEYWORDS.some(k=>n.includes(k))) return 'por_dente';
  return 'global';
}
function preco(p,tela){
  if (variableProc.has(Number(p.id)) || /recolagem/i.test(p.nome))
    return revisar(tela,'Este procedimento exige selecionar o tipo de aparelho no sistema.');
  const pFinal=p.precoFinal;
  if (!decimal(pFinal) || Number(pFinal)<=0 || Number(pFinal)>100000000)
    return revisar(tela,'O procedimento não tem um preço final válido cadastrado.');
  const cobranca=tipoCobranca(p);
  if (!cobranca) return revisar(tela,'Confira o tipo de cobrança no sistema.');
  return {procedimento:{...candidato(p),preco_unitario:Number(pFinal),cobranca}};
}
function estoqueItem(m,est) {
  const u=safetext(m.unid)||'unid';
  const raw=Object.hasOwn(est,String(m.id)) ? est[m.id] : null;
  if(raw!=null && !object(raw)) return null;
  const vals=[raw?.atual??0,raw?.min??0,raw?.compra??0];
  if(vals.some(x=>!decimal(x)||Number(x)<0)) return null;
  const [atual,minimo,ponto_compra]=vals.map(Number);
  // Mesma ordem de getEstStatus do app: crítico antes de atenção, usando saldos salvos.
  const status=minimo>0&&atual<=minimo?'critico':ponto_compra>0&&atual<=ponto_compra?'atencao':atual>0?'ok':'sem_saldo';
  const qtd=n=>integerUnits.has(norm(u))?Math.round(n):Number(n.toFixed(3));
  return {...candidato(m),unidade:u,atual:qtd(atual),minimo:qtd(minimo),ponto_compra:qtd(ponto_compra),status};
}
function fdi(x){
  if(typeof x!=='number'||!Number.isInteger(x)) return false;
  const q=Math.floor(x/10), n=x%10;
  return q>=1&&q<=8&&n>=1&&n<=(q<=4?8:5);
}
function valorPagamento(subtotal,p,cfg){
  if(!object(p)||!['pix','dinheiro','debito','credito'].includes(p.forma))
    return revisar('orcamento','Selecione uma forma de pagamento válida no sistema.');
  const parcelas=p.parcelas??1;
  if(!Number.isInteger(parcelas)||parcelas<1||parcelas>(p.forma==='credito'?12:1))
    return revisar('orcamento','Confira o número de parcelas na forma de pagamento desejada.');
  const desconto=p.desconto;
  if(desconto!==undefined && (!object(desconto)||!['pct','fixo'].includes(desconto.tipo)||!decimal(desconto.valor)||Number(desconto.valor)<0||(desconto.tipo==='pct'&&Number(desconto.valor)>100)))
    return revisar('orcamento','Confira o desconto no sistema.');
  if(p.entrada!==undefined && (!decimal(p.entrada)||Number(p.entrada)<0||Number(p.entrada)>1e8))
    return revisar('orcamento','Confira o valor da entrada no sistema.');
  const d=Number(desconto?.valor??0);
  const descontoValor=desconto?.tipo==='pct'?subtotal*(d/100):Math.min(d,subtotal);
  const base=subtotal-descontoValor;
  let taxa=0;
  if(p.forma==='credito'||p.forma==='debito'){
    const taxas=parseField(cfg,'taxas_cfg',false);
    const saved=p.forma==='credito'&&Array.isArray(taxas?.credito)?taxas.credito[parcelas-1]:p.forma==='debito'?taxas?.debito:undefined;
    if(!decimal(saved)||Number(saved)<0||Number(saved)>=100)
      return revisar('orcamento','A taxa dessa modalidade não está confirmada no cadastro. Faça a simulação no sistema.');
    taxa=Number(saved);
  }
  // Mesma sequência de vrCalcTotal/vrCalcTaxaAmt; não assuma taxas padrão.
  const acrescimo=dinheiro(dinheiro(base/(1-taxa/100))-base);
  const total=base+acrescimo;
  const entrada=Number(p.entrada??0);
  if(total>1e9 || entrada>total) return revisar('orcamento','Confira os valores na simulação do sistema.');
  return {forma:p.forma,parcelas,taxa_percentual:taxa,desconto:dinheiro(descontoValor),acrescimo,total:dinheiro(total),entrada:dinheiro(entrada),restante:dinheiro(Math.max(0,total-entrada))};
}
function executeClinicTool(name,args,config) {
  if(!object(args)) return erro('entrada_invalida','Confira os campos da consulta.');
  if(name==='consultar_estoque'){
    const mats=parseField(config,'mats',true), est=parseField(config,'estoque',false);
    if(!mats||!est) return revisar('estoque','O estoque ainda não está disponível para consulta.');
    const ativos=mats.filter(ativo);
    if(args.somente_baixo===true){
      if(args.id!=null||args.nome!=null) return erro('entrada_invalida','Use a busca por material ou a lista de estoque baixo.');
      const itens=ativos.map(m=>estoqueItem(m,est));
      if(itens.some(x=>!x)) return revisar('estoque','Há saldo ou limite inválido. Confira o estoque no sistema.');
      const lista=itens.filter(i=>i.status==='critico'||i.status==='atencao');
      return result('estoque',{materiais:lista.slice(0,30),total_itens:lista.length});
    }
    const match=buscar(ativos,args,'estoque');
    if(!match.item) return match;
    const item=estoqueItem(match.item,est);
    return item?result('estoque',{materiais:[item],total_itens:1}):revisar('estoque','Confira este saldo no sistema.');
  }
  if(!['buscar_preco_procedimento','rascunho_orcamento'].includes(name)) return erro('ferramenta_invalida','Consulta não disponível.');
  const catalogo=parseField(config,'procs',true);
  const tela=name==='rascunho_orcamento'?'orcamento':'precificacao';
  if(!catalogo) return revisar(tela,'O catálogo da clínica não está disponível.');
  const procs=catalogo.filter(ativo);
  if(name==='buscar_preco_procedimento'){
    const match=buscar(procs,args,tela);
    if(!match.item) return match;
    const p=preco(match.item,tela);
    return p.procedimento?result('preco',p):p;
  }
  if(!Array.isArray(args.itens)||!args.itens.length||args.itens.length>20)
    return erro('entrada_invalida','Selecione de 1 a 20 procedimentos para o orçamento.');
  const itens=[], keys=new Set();
  for(const [i,entrada] of args.itens.entries()){
    const achado=buscar(procs,entrada,tela);
    if(!achado.item) return {...achado,linha:i+1};
    const info=preco(achado.item,tela);
    if(!info.procedimento) return {...info,linha:i+1};
    const p=info.procedimento;
    const dentes=entrada.dentes??[];
    if(!Array.isArray(dentes)||dentes.length>52||dentes.some(x=>!fdi(x))||new Set(dentes).size!==dentes.length)
      return revisar(tela,'Selecione dentes válidos, sem repetir números.',{linha:i+1});
    let quantidade=entrada.quantidade??(p.cobranca==='por_dente'?dentes.length:1);
    if(!Number.isInteger(quantidade)||quantidade<1||quantidade>100)
      return revisar(tela,'Selecione uma quantidade inteira positiva; confirme frações no sistema.',{linha:i+1});
    if(p.cobranca==='por_dente'){
      if(!dentes.length||quantidade!==dentes.length) return revisar(tela,'Informe os dentes; a quantidade precisa corresponder aos dentes selecionados.',{linha:i+1});
      const n=norm(p.nome);
      if((n.includes('anterior')&&dentes.some(x=>x%10>3))||(n.includes('posterior')&&dentes.some(x=>x%10<=3)))
        return revisar(tela,'Confira a região dos dentes para esse procedimento.',{linha:i+1});
    }else if(dentes.length) return revisar(tela,'O procedimento é de cobrança global; não multiplique por dente.',{linha:i+1});
    for(const d of dentes.length?dentes:['global']){
      const k=p.id+':'+d;
      if(keys.has(k)) return revisar(tela,'O mesmo procedimento e dente aparece mais de uma vez.',{linha:i+1});
      keys.add(k);
    }
    itens.push({...p,quantidade,dentes:[...dentes],total:p.preco_unitario*quantidade});
  }
  const subtotal=itens.reduce((sum,r)=>sum+r.total,0);
  if(subtotal>1e9) return revisar(tela,'Confira o subtotal no sistema.');
  const pagamento=args.pagamento===undefined?null:valorPagamento(subtotal,args.pagamento,config);
  const dados={itens:itens.map(r=>({...r,total:dinheiro(r.total)})),subtotal:dinheiro(subtotal),somente_rascunho:true};
  if(pagamento?.ok===false) return {...pagamento,rascunho:dados};
  return result('orcamento',{...dados,pagamento});
}
module.exports={executeClinicTool};

window.rwDemoClinicTools=Object.freeze(module.exports);
})();