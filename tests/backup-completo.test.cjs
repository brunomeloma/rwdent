'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto,createHash}=require('node:crypto');
const {createArchive,format,tables,buckets}=require('../rw-backup-completo.js');
const clinic={id:'clinic-a',user_id:'owner-a',nome_cli:'Clínica fictícia'};
const src=fs.readFileSync(require.resolve('../app.js'),'utf8');
const html=fs.readFileSync(require.resolve('../app.html'),'utf8');
function fixture({rows={}, tree={}, files={}, failDownload=false, reorder=false}={}){
  const calls=[];let reads=0;
  const client={from(table){calls.push(['from',table]);return {
    select(){return this},eq(key,value){assert.equal(key,'clinica_id');assert.equal(value,'clinic-a');return this},order(){return this},
    async range(start,end){calls.push(['read',table,start,end]);return {data:(rows[table]||[]).slice(start,end+1),error:null}}
  }},storage:{from(bucket){assert.ok(buckets.includes(bucket));return {
    async list(prefix,{limit,offset}){calls.push(['list',bucket,prefix,offset]);assert.ok(prefix==='clinic-a'||prefix.startsWith('clinic-a/'));
      let a=tree[bucket]?.[prefix]||[]; if(reorder&&bucket==='galeria'&&prefix==='clinic-a'&&++reads===2)a=[...a,{id:'late',name:'late.jpg',metadata:{size:1}}];return {data:a.slice(offset,offset+limit)}},
    async download(path){calls.push(['download',bucket,path]);assert.ok(path.startsWith('clinic-a/'));
      return failDownload?{error:{message:'bloqueado'}}:{data:files[bucket]?.[path]}}
  }}}};
  return {client,calls};
}
async function run(f,extra={}){return createArchive({client:f.client,clinicId:'clinic-a',ownerId:'owner-a',clinic,cryptoImpl:webcrypto,guard(){},...extra})}
const rec=(id,props={})=>({id,clinica_id:'clinic-a',...props});
test('exporta dados sem recálculo, pagina pacientes, fotos e anexos com bytes exatos e SHA256',async()=>{
  const rows={pacientes:Array.from({length:205},(_,i)=>rec(i+1)),financeiro_config:[rec(1,{procs:[{nome:'Procedimento fictício',preco:749.18}],estoque:{kit:3},proc_insumos:{a:[{qtd:2}]},taxas_cfg:{pix:0}})],prontuarios:[rec(1,{odontograma:{dente:11}})],anamneses:[rec(2,{dados:{teste:true}})]};
  const bytes=Buffer.from([0,1,2,255,17]), pdf=Buffer.from('%PDF-teste');
  const f=fixture({rows,tree:{galeria:{'clinic-a':[{id:null,metadata:null,name:'paciente-fake'}],'clinic-a/paciente-fake':[{id:'x',name:'foto.jpg',metadata:{size:bytes.length}},{id:'y',name:'anexo.pdf',metadata:{size:pdf.length}}]}},files:{galeria:{'clinic-a/paciente-fake/foto.jpg':new Blob([bytes],{type:'image/jpeg'}),'clinic-a/paciente-fake/anexo.pdf':new Blob([pdf],{type:'application/pdf'})}}});
  const output=await run(f);const j=JSON.parse(output.json);
  assert.equal(j.formato,format);assert.equal(j.tabelas.pacientes.length,205);
  assert.deepEqual(j.tabelas.financeiro_config,rows.financeiro_config);assert.deepEqual(j.tabelas.prontuarios,rows.prontuarios);
  assert.deepEqual(Object.keys(j.tabelas),tables);assert.equal(j.manifesto.total_arquivos,2);
  const foto=j.arquivos.find(a=>a.path.endsWith('foto.jpg'));assert.deepEqual(Buffer.from(foto.conteudo,'base64'),bytes);
  assert.equal(foto.sha256,createHash('sha256').update(bytes).digest('hex'));assert.equal(j.manifesto.bytes_originais,bytes.length+pdf.length);
  assert.equal(f.calls.filter(c=>c[0]==='download').length,2);
});
test('recusa registro de outra clínica, sessão ou titular incorreto',async()=>{
  await assert.rejects(run(fixture({rows:{pacientes:[{id:1,clinica_id:'outra'}]}})),/fora da clínica/);
  await assert.rejects(run(fixture(),{ownerId:'outra'}),/titular/);
  let n=0;await assert.rejects(run(fixture(),{guard(){if(++n>3)throw new Error('mudou sessão')}}),/mudou sessão/);
});
test('recusa URLs ou caminhos perigosos, bytes faltantes e dados financeiros duplicados',async()=>{
  await assert.rejects(run(fixture({tree:{galeria:{'clinic-a':[{id:'x',name:'../secreto',metadata:{size:2}}]}}})),/Nome de arquivo/);
  await assert.rejects(run(fixture({tree:{galeria:{'clinic-a':[{id:'x',name:'foto.jpg',metadata:{size:2}}]}},files:{galeria:{'clinic-a/foto.jpg':new Blob(['a'])}}})),/mudou/);
  await assert.rejects(run(fixture({rows:{financeiro_config:[rec(1),rec(2)]}})),/mais de um registro/);
});
test('falha fechada em download e tamanho excessivo, sem cópia parcial',async()=>{
  const tree={galeria:{'clinic-a':[{id:'x',name:'foto.jpg',metadata:{size:3}}]}};
  await assert.rejects(run(fixture({tree,failDownload:true})),/Nenhum backup incompleto/);
  await assert.rejects(run(fixture({rows:{pacientes:[rec(1,{notas:'x'.repeat(3000)})]}}),{maxBytes:200}),/grande demais/);
  await assert.rejects(run(fixture({reorder:true})),/mudaram durante/);
});
test('interface usa o módulo e impede importação legada do novo formato',()=>{
  assert.match(html,/rw-backup-completo\.js/);assert.match(html,/onclick="prepararBackupCompleto\(\)"/);
  assert.match(html,/Salvar arquivo JSON/);assert.match(html,/Salvar em Arquivos/);
  assert.match(src,/if\(backup\.formato === 'rwdent-backup-clinica-v2'\) throw new Error/);
});
test('preparar e salvar com gesto direto: não grava dados, libera memória ao final',async()=>{
  const begin=src.indexOf('// ── BACKUP DE FOTOS / ANEXOS'),end=src.indexOf('// ── RESTAURAR BACKUP ──',begin);
  const elements=new Map(),clicks=[],stamp=[];
  function el(id){if(!elements.has(id))elements.set(id,{style:{},hidden:true,textContent:'',disabled:false});return elements.get(id);}
  const f=fixture({rows:{financeiro_config:[rec(1,{procs:[{preco:749.18}]})]}});
  const context={window:{RWBackupCompleto:{createArchive:(x)=>createArchive({...x,cryptoImpl:webcrypto})},addEventListener(){}},
    document:{getElementById:el,createElement(){return {click(){clicks.push(this.download)},remove(){}}},body:{appendChild(){}}},
    clinicaId:'clinic-a',clinicaData:clinic,currentUser:{id:'owner-a'},_papelUsuario:'dono',_financeiroCarregado:true,_saveLock:null,_sb:f.client,
    Blob,File:globalThis.File??class File extends Blob{},URL:{createObjectURL(){return 'blob:fake'},revokeObjectURL(){}},navigator:{},backupPermitido:()=>true,
    showToast(){},_cliStorageSet:(...args)=>stamp.push(args),atualizarUltimoBackup(){},setTimeout:()=>1,clearTimeout(){}};
  vm.createContext(context);vm.runInContext(src.slice(begin,end),context);
  await context.prepararBackupCompleto();assert.equal(el('backup-completo-acoes').hidden,false);assert.match(el('backup-completo-status').textContent,/Pronto/);
  assert.equal(stamp.length,0);assert.equal(clicks.length,0);
  await context.salvarBackupCompleto(false);
  assert.equal(clicks.length,1);assert.match(clicks[0],/rwdent-backup-com-arquivos-.*\.json/);
  assert.equal(stamp.length,1);assert.equal(el('backup-completo-acoes').hidden,true);
});

test('inclui lotes e CRM com chave composta sem confundir orçamentos de épocas diferentes',async()=>{
  const rows={estoque_lotes:[rec('lot-a',{material_id:1,validade:'2030-01-01'})],
    rwdent_orcamento_acompanhamento:[{clinica_id:'clinic-a',orcamento_id:1,criado_em:'2026-12-01T12:00:00Z',etapa:'novo'},{clinica_id:'clinic-a',orcamento_id:1,criado_em:'2026-12-02T12:00:00Z',etapa:'em_contato'}]};
  const archive=JSON.parse((await run(fixture({rows}))).json);assert.deepEqual(archive.tabelas.estoque_lotes,rows.estoque_lotes);assert.deepEqual(archive.tabelas.rwdent_orcamento_acompanhamento,rows.rwdent_orcamento_acompanhamento);
});
