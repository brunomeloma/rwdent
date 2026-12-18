
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=process.env.RW_AGENDA_SOURCE||fs.readFileSync(require('node:path').join(__dirname,'..','rw-calendar.js'),'utf8');
function setup(titular=true,screenWidth=1200){
  class Node{
    constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.events={};this.className='';this.value='';this.dataset={};this.classList={add:(n)=>{this.className+=' '+n},toggle:()=>{}}}
    setAttribute(k,v){this.attributes[k]=v}
    addEventListener(k,fn){this.events[k]=fn}
    removeAttribute(k){delete this.attributes[k]}
    append(...cs){cs.forEach(c=>{c.parent=this;this.children.push(c)})}
    prepend(c){c.parent=this;this.children.unshift(c)}
    replaceChildren(...cs){this.children=[];this.append(...cs)}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this)}
    focus(){}
    querySelector(sel){return find(this,e=>e.className.split(' ').includes(sel.slice(1)))}
    click(){const ev={preventDefault(){this.prevented=true}};this.events.click?.(ev);return ev}
  }
  const els=new Map(['cal-card','cal-body','cal-summary-slot','cal-range','cal-prof'].map(id=>[id,new Node('div')]));
  const document={createElement:t=>new Node(t),getElementById:i=>els.get(i),querySelectorAll:()=>[]};
  const ag=(id,name,data,status='',clinic='c')=>({id,nome:name,data,horario:'23:59',prof_id:1,procedimento:'Segredo clínico',telefone:'(55) 99111-2222',clinica_id:clinic,status});
  const opened=[];
  const ctx={document,clinicaId:'c',currentUser:{id:'u'},calRef:new Date(2026,11,18,12),calView:'dia',CAL_START_MIN:480,CAL_END_MIN:1200,DAYS_PT:[],hoje:()=>'2026-12-18',
    calISO:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),calWeekStart:d=>d,
    _titularDaClinica:()=>titular,_financeiroCarregado:true,agStatusInfo:a=>({k:a.status||'agendado'}),calOpenEvent:(e,id)=>opened.push(id),switchTab:tab=>opened.push(tab),selectPatient:id=>opened.push('p'+id),renderPatientDetail:tab=>opened.push(tab),
    window:{matchMedia:()=>({matches:screenWidth<=768})},
    agendamentos:[ag(1,'Ana','2026-12-18'),ag(2,'Bia','2026-12-19','confirmado'),ag(3,'Cancelado','2026-12-18','cancelado'),ag(4,'Estrangeiro','2026-12-18','','outra'),ag(5,'Dia anterior','2026-12-17')],
    pacientes:[{id:1,clinica_id:'c',nome:'Ana',telefone:'(99) 99111-2222'},{id:2,clinica_id:'outra',nome:'Estrangeiro',telefone:'(99) 99111-2222'},{id:3,clinica_id:'c',nome:'Fechado',telefone:'(99) 99111-2222'}],
    vendas:[{id:1,pacienteId:1,status:'orcamento',itens:[{}],data:'2026-12-17'},{id:2,pacienteId:1,status:'orcamento',itens:[{}],data:'2026-12-18'},{id:3,pacienteId:2,status:'orcamento',itens:[{}]},{id:4,pacienteId:3,status:'finalizada',itens:[{}]},{id:5,pacienteId:3,status:'orcamento',clinica_id:'outra',itens:[{}]}]};
  vm.createContext(ctx);vm.runInContext(source,ctx);ctx.window.renderCalendario();
  return {ctx,slot:els.get('cal-summary-slot'),opened};
}
function find(node,test){if(test(node))return node;for(const c of node.children){const found=find(c,test);if(found)return found;}}
function hasText(node,s){return !!find(node,e=>e.textContent===s);}
function click(node,label){const bt=find(node,n=>n.tag==='button'&&n.textContent===label);assert.ok(bt,label);bt.click();}
test('confirmed and pending queues use date/status/clinic, and reminders are just minimal drafts',()=>{
  const {ctx,slot,opened}=setup(true,390);
  find(slot,n=>n.dataset.queue==='agenda').click();
  assert.ok(hasText(slot,'Ana'));assert.ok(hasText(slot,'Bia'));
  for(const t of ['Cancelado','Estrangeiro','Dia anterior'])assert.ok(!hasText(slot,t));
  assert.equal(find(slot,n=>n.tag==='a'),undefined);click(slot,'Preparar lembrete');
  const link=find(slot,n=>n.tag==='a');assert.match(link.href,/^https:\/\/wa\.me\/5555991112222\?/);
  const message=decodeURIComponent(link.href);assert.match(message,/19\/12\/2026/);assert.doesNotMatch(message,/Segredo clínico|Bia/);
  assert.deepEqual(opened,[]);
  ctx.clinicaId='outra';assert.equal(link.click().prevented,true);
});
test('quote queue groups by current-clinic patient, is titular-only, and opens the existing patient tab',()=>{
  const {slot,opened}=setup(true);find(slot,n=>n.dataset.queue==='orc').click();
  assert.ok(hasText(slot,'Ana'));assert.ok(hasText(slot,'2 orçamento(s) em aberto'));
  assert.ok(!hasText(slot,'Fechado'));assert.ok(!hasText(slot,'Estrangeiro'));
  click(slot,'Preparar retorno');const link=find(slot,n=>n.tag==='a');assert.doesNotMatch(decodeURIComponent(link.href),/Ana|R\$|2026/);
  click(slot,'Ver orçamentos');assert.deepEqual(opened,['pacientes','p1','orcamentos']);
  const other=setup(false,390);assert.equal(find(other.slot,n=>n.dataset.queue==='orc'),undefined);
});
