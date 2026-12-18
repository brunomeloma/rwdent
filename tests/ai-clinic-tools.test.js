'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {executeClinicTool:run}=require('../lib/ai-clinic-tools');
const cfg={
  procs:JSON.stringify([
    ...Array.from({length:280},(_,i)=>({id:i+100,nome:'Procedimento '+(i+100),precoFinal:10})),
    {id:1,nome:'Restauração posterior',precoFinal:95,tipo_cobranca:'por_dente'},
    {id:2,nome:'Restauração anterior',precoFinal:87,tipo_cobranca:'por_dente'},
    {id:3,nome:'Clareamento',precoFinal:310.35,tipo_cobranca:'global'},
    {id:4,nome:'Clareamento vencido',precoFinal:12,ativo:false},
    {id:46,nome:'Recolagem',precoFinal:40}
  ]),
  mats:[{id:1,nome:'Luva',unid:'unid',qtde:100,custo:5},{id:2,nome:'Solução',unid:'ml'},{id:3,nome:'Resina',unid:'g',arquivado:true}],
  estoque:'{"1":{"atual":4,"min":4,"compra":5},"2":{"atual":12.1254,"min":10,"compra":15},"3":{"atual":0,"min":1}}',
  taxas_cfg:'{"debito":1.5,"credito":[2.49,5.1,6.12]}',
  receitas:'private',procedimentos_paciente:'private'
};
const source=readFileSync('app.js','utf8');
function fn(nome){ const f=source.match(new RegExp('^function '+nome+'\\([^\\n]*?}[^\\S\\n]*$|^function '+nome+'\\([^]*?\\n}', 'm')); assert.ok(f);return f[0]; }
test('preço exato usa catálogo inteiro, não devolve preço ambíguo/inativo ou variável',()=>{
  assert.equal(run('buscar_preco_procedimento',{nome:'  RESTAURACAO POSTERIOR '},cfg).procedimento.preco_unitario,95);
  assert.equal(run('buscar_preco_procedimento',{nome:'restauração'},cfg).alternativas.length,2);
  assert.equal(run('buscar_preco_procedimento',{id:46},cfg).codigo,'revisao_nativa');
  assert.equal(run('buscar_preco_procedimento',{id:4},cfg).codigo,'nao_encontrado');
});
test('estoque: criticidade, unidade e arredondamento nativo; sem preços de insumos',()=>{
  const nativo=runInNewContext(fn('_norm')+
    source.match(/const _UNIDADES_INTEIRAS = new Set\([^]*?\);/)[0]+
    fn('unidEhInteira')+fn('arredondarQtd')+fn('getEstStatus')+
    ';({arredondarQtd,getEstStatus});',{estoque:JSON.parse(cfg.estoque)});
  const r=run('consultar_estoque',{somente_baixo:true},cfg);
  assert.equal(r.total_itens,2);
  assert.equal(r.materiais[0].status,nativo.getEstStatus(1)==='danger'?'critico':'unexpected');
  assert.equal(r.materiais[1].status,nativo.getEstStatus(2)==='warn'?'atencao':'unexpected');
  assert.equal(r.materiais[1].atual,nativo.arredondarQtd(12.1254,'ml'));
  assert.equal('custo' in r.materiais[0],false);
});
test('rascunho por dente e taxa de cartão coincidem com a Venda Rápida',()=>{
  const taxas=runInNewContext(fn('taxaMaquininha')+fn('brutoComTaxa')+fn('vrCalcTaxaAmt')+';vrCalcTaxaAmt;',{
    taxasCfg:JSON.parse(cfg.taxas_cfg)
  });
  const itens=[{id:1,dentes:[16,17]},{id:3}];
  const antes=JSON.stringify(cfg);
  for(const [forma,parcelas] of [['pix',1],['debito',1],['credito',3]]){
    const r=run('rascunho_orcamento',{itens,pagamento:{forma,parcelas,desconto:{tipo:'pct',valor:2.5},entrada:10}},cfg);
    assert.equal(r.ok,true);
    assert.equal(r.itens[0].quantidade,2);
    assert.equal(r.subtotal,500.35);
    const base=(95*2+310.35)*(1-2.5/100);
    const acrescimo=taxas(base,forma,parcelas);
    assert.equal(r.pagamento.acrescimo,acrescimo);
    assert.equal(r.pagamento.total,Number((base+acrescimo).toFixed(2)));
    assert.equal(r.somente_rascunho,true);
  }
  assert.equal(JSON.stringify(cfg),antes);
});
test('não presume dentes, parcelas, taxas, frações nem regiões; devolve rascunho sem taxa',()=>{
  for(const item of [{id:1},{id:1,dentes:[16,16]},{id:1,dentes:[11]},{id:1,dentes:[59]},{id:1,dentes:[16],quantidade:2.5},{id:3,dentes:[21]}])
    assert.equal(run('rascunho_orcamento',{itens:[item]},cfg).codigo,'revisao_nativa');
  const r=run('rascunho_orcamento',{itens:[{id:3}],pagamento:{forma:'credito',parcelas:4}},cfg);
  assert.equal(r.codigo,'revisao_nativa');
  assert.equal(r.rascunho.subtotal,310.35);
  assert.equal('pagamento' in r.rascunho,false);
});
