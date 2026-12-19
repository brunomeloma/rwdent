/* Diretório somente leitura: usa exclusivamente a sessão e os pacientes já carregados. */
(function(root){
  'use strict';
  const tidy=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  const digits=value=>String(value??'').replace(/\D/g,'');
  const isArchived=p=>p.arquivado===true;
  const compare=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true}).compare;
  const perPage=12;
  function compute(rows,{query='',includeArchived=false,page=1,clinicId}={}){
    const list=Array.isArray(rows)?rows.filter(p=>p&&p.id!=null&&(p.clinica_id==null||String(p.clinica_id)===String(clinicId))):[];
    const active=list.filter(p=>!isArchived(p)).length;
    const q=tidy(query),num=/^[\d\s()+.-]+$/.test(q)?digits(q):'';
    const matches=q?list.filter(p=>(includeArchived||!isArchived(p))&&(tidy(p.nome).includes(q)||
      (num&&(digits(p.cpf).includes(num)||digits(p.telefone).includes(num))))):[];
    matches.sort((a,b)=>compare(String(a.nome??''),String(b.nome??''))||compare(String(a.id),String(b.id)));
    const pages=Math.max(1,Math.ceil(matches.length/perPage)), current=Math.min(pages,Math.max(1,page));
    return {count:list.length,active,archived:list.length-active,found:matches.length,pages,page:current,first:(current-1)*perPage+1,items:matches.slice((current-1)*perPage,current*perPage)};
  }
  function render(node,{data,state,onOpen,onPage,onSearch,onCreate,isFiltered}){
    if(!node)return;
    const doc=node.ownerDocument;
    function e(tag,cls,txt){
      const el=doc.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el;
    }
    node.replaceChildren();
    node.setAttribute('aria-busy',String(state==='loading'));
    function status(title,description){
      const block=e('div','rw-patient-directory__state');
      block.setAttribute('role','status');
      block.append(e('strong','',title),e('p','',description));node.append(block);
    }
    if(state==='loading'){status('Carregando pacientes…','A lista aparece quando a consulta terminar.');return;}
    if(state==='error'){status('Não foi possível carregar os pacientes','Os dados não foram apagados. Use Atualizar, no cabeçalho, para tentar novamente.');return;}
    const number=new Intl.NumberFormat('pt-BR');
    const overview=e('dl','rw-patient-directory__overview');
    for(const [label,value] of [['Total carregado',data.count],['Ativos',data.active],['Arquivados',data.archived]]){
      const card=e('div','rw-patient-directory__stat');
      card.append(e('dt','',label),e('dd','',number.format(value)));overview.append(card);
    }
    node.append(overview);
    if(!isFiltered){
      const hub=e('div','rw-patient-directory__hub');
      const search=e('button','rw-patient-directory__shortcut'),create=e('button','rw-patient-directory__shortcut');
      search.type=create.type='button';
      search.append(e('strong','','Consultar cadastro'),e('span','','Busque por nome, CPF ou telefone para abrir a ficha.'));
      create.append(e('strong','','Novo paciente'),e('span','','Abra o formulário e registre um novo cadastro.'));
      search.addEventListener('click',onSearch);create.addEventListener('click',onCreate);
      hub.append(search,create);node.append(hub);
      if(data.count)status('As fichas aparecem só depois de buscar','Nenhum nome, CPF ou telefone é exibido nesta tela inicial.'); else status('Nenhum paciente cadastrado','Use Novo paciente para adicionar o primeiro cadastro.');
      return;
    }
    if(!data.found){status('Nenhum resultado encontrado','Confira o nome ou os números e ajuste a busca ou o filtro de arquivados.');return;}
    const shelf=e('div','rw-patient-directory__shelf'), heading=e('div','rw-patient-directory__heading');
    const title=e('h3','',isFiltered?'Resultados da busca':'Lista de pacientes');
    const summary=e('p','',number.format(data.found)+(data.found===1?' paciente':' pacientes'));
    summary.setAttribute('role','status');heading.append(title,summary);shelf.append(heading);
    const list=e('ul','rw-patient-directory__list');
    for(const p of data.items){
      const name=String(p.nome??'').trim()||'Paciente sem nome', li=e('li','');
      const row=e('button','rw-patient-directory__row');row.type='button';row.setAttribute('aria-label','Abrir ficha de '+name);
      row.addEventListener('click',()=>onOpen(p.id));
      const badge=e('span','rw-patient-directory__avatar',name.split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toLocaleUpperCase('pt-BR'));
      badge.setAttribute('aria-hidden','true');
      const identity=e('span','rw-patient-directory__identity');
      identity.append(e('strong','',name),e('span','',p.plano?String(p.plano):'Sem convênio informado'));
      const archived=isArchived(p);
      const flag=e('span','rw-patient-directory__flag'+(archived?' rw-patient-directory__flag--archived':''),archived?'Arquivado':'Ativo');
      const arrow=e('span','rw-patient-directory__arrow','›');arrow.setAttribute('aria-hidden','true');
      row.append(badge,identity,flag,arrow);li.append(row);list.append(li);
    }
    shelf.append(list);
    if(data.pages>1){
      const nav=e('nav','rw-patient-directory__nav');
      nav.setAttribute('aria-label','Páginas de pacientes');
      const prev=e('button','btn-secondary','Anterior'),next=e('button','btn-secondary','Próxima');
      prev.type=next.type='button';prev.disabled=data.page<=1;next.disabled=data.page>=data.pages;
      prev.addEventListener('click',()=>onPage(data.page-1));next.addEventListener('click',()=>onPage(data.page+1));
      const range=e('span','',data.first+'–'+(data.first+data.items.length-1)+' de '+number.format(data.found));range.setAttribute('aria-live','polite');
      nav.append(prev,range,next);shelf.append(nav);
    }
    node.append(shelf);
  }
  const api={compute,render};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RWPatientDirectory=api;
})(typeof globalThis!=='undefined'?globalThis:this);
