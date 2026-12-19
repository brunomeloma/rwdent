/* Odontograma esquemático FDI. As raízes são regiões2D selecionáveis, não diagnóstico
   nem contagem automática de canais. Nenhuma regra de faturamento vive neste módulo. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RW_ODONTO_ANATOMIA=api;
})(typeof window==='undefined'?globalThis:window, function(){
  'use strict';
  let serial=0;
  const xml=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const valid=n=>Number.isInteger(+n)&&((Math.floor(+n/10)>=1&&Math.floor(+n/10)<=4&&+n%10>=1&&+n%10<=8)||(Math.floor(+n/10)>=5&&Math.floor(+n/10)<=8&&+n%10>=1&&+n%10<=5));
  const isUpper=n=>[1,2,5,6].includes(Math.floor(+n/10));
  const type=n=>+n%10<=2?(+n%10===1?'incisor':'lateral'):+n%10===3?'canine':Math.floor(+n/10)>=5?'primary':+n%10<=5?'premolar':'molar';
  const count=n=>{if(!valid(n))return 0;const t=type(n);return ['molar','primary'].includes(t)?(isUpper(n)?3:2):t==='premolar'&&isUpper(n)&&+n%10===4?2:1};
  // Vista frontal convencional: no lado direito do paciente, distal está à esquerda da tela.
  const right=n=>[1,4,5,8].includes(Math.floor(+n/10));
  const central=n=>+n%10<=3?'Incisal':'Oclusal';
  function rootNames(n){
    if(count(n)===1)return ['Raiz única'];
    if(count(n)===3)return right(n)?['Raiz distovestibular','Raiz palatina','Raiz mesiovestibular']:['Raiz mesiovestibular','Raiz palatina','Raiz distovestibular'];
    if(type(n)==='premolar')return ['Raiz vestibular','Raiz palatina']; // vistas separadas, não projeção radiográfica
    return right(n)?['Raiz distal','Raiz mesial']:['Raiz mesial','Raiz distal'];
  }
  const label=(n,area)=>area==='Lingual'&&isUpper(n)?'Palatina':area==='Cervical'?'Região cervical':area;
  const shortArea=(n,area)=>precision(n).find(p=>p.area===area)?.short||({'Raiz mesiovestibular':'Raiz MV','Raiz distovestibular':'Raiz DV','Raiz palatina':'Raiz P','Raiz vestibular':'Raiz V','Raiz mesial':'Raiz M','Raiz distal':'Raiz D','Raiz adicional':'Raiz extra 1','Outra raiz adicional':'Raiz extra 2','Cervical':'Cervical'})[area]||label(n,area);
  const regions=n=>valid(n)?['Vestibular','Mesial',central(n),'Distal','Lingual',...precision(n).map(p=>p.area),'Cervical',...rootNames(n),'Raiz adicional','Outra raiz adicional','Região do implante']:[];
  function toothName(n){
    if(!valid(n))return '';
    const u=+n%10,dec=Math.floor(+n/10)>=5;
    const name=u===1?'Incisivo central':u===2?'Incisivo lateral':u===3?'Canino':dec?(u===4?'1º molar':'2º molar'):u===4?'1º pré-molar':u===5?'2º pré-molar':u===6?'1º molar':u===7?'2º molar':'3º molar (siso)';
    return name+' '+(isUpper(n)?'superior':'inferior')+' '+(right(n)?'direito':'esquerdo')+(dec?' · decíduo':'');
  }
  const statusText=s=>s==='treated'?'tratado':s==='untreated'?'não tratado':'sem marcação';
  const tint=s=>s==='treated'?'#2374c6':s==='untreated'?'#d63d46':null;
  const border=s=>s==='treated'?'#14599c':s==='untreated'?'#a91f2a':null;
  const crowns={
    incisor:'M13 6Q26 2 39 6Q45 10 45 23L43 40Q41 48 32 49Q21 50 16 43L13 23Q11 12 13 6Z',
    lateral:'M17 7Q26 3 36 7Q43 10 42 24L40 39Q38 46 30 48Q23 47 20 40L16 23Q14 12 17 7Z',
    canine:'M12 10Q19 7 28 3Q32 1 36 5L49 12Q52 19 45 35Q40 46 32 51Q24 46 18 35Q11 23 12 10Z',
    premolar:'M9 11Q14 4 23 8L31 10Q39 4 49 9Q57 15 52 33Q48 44 40 47Q31 51 23 48Q14 43 11 34Q6 18 9 11Z',
    molar:'M5 14Q8 6 16 8Q22 2 30 8Q38 2 44 8Q54 5 59 14Q63 25 57 36Q52 46 43 49Q31 52 20 49Q9 47 6 37Q1 24 5 14Z',
    primary:'M6 13Q11 6 19 9Q27 3 33 9Q42 4 49 9Q59 11 57 25Q57 40 46 48Q32 56 17 48Q5 41 6 29Q2 19 6 13Z'
  };
  const grooves={
    incisor:'M22 11Q20 20 23 40M36 11Q38 23 35 41',
    lateral:'M25 13Q23 27 26 39M35 14Q36 25 34 40',
    canine:'M31 8Q29 23 32 43M22 17Q24 14 27 13M36 13Q41 15 43 18',
    premolar:'M31 11Q29 28 33 43M16 19Q22 15 27 19M36 18Q46 15 49 20',
    molar:'M32 11Q29 22 32 44M13 19Q23 14 30 19Q42 14 51 18M12 33Q23 28 32 33Q43 28 53 32',
    primary:'M31 12Q28 26 32 44M14 22Q26 15 31 22Q41 16 50 22'
  };
  function rootPaths(n){
    if(count(n)===1)return ['M20 44Q16 57 22 77Q25 90 29 98Q31 102 34 97Q40 80 43 64Q46 53 40 44Z'];
    if(count(n)===2)return ['M11 44Q10 55 8 68Q6 83 12 98Q15 102 18 97Q22 90 25 78Q30 62 31 45Z','M32 45Q34 61 39 77Q43 91 47 99Q50 103 53 97Q58 83 54 68Q52 54 50 44Z'];
    return ['M7 44Q6 59 7 73Q6 89 11 98Q14 102 17 96Q21 78 22 63L24 45Z','M24 44Q22 58 25 74Q28 92 31 99Q33 102 36 97Q41 87 41 73Q42 57 39 44Z','M40 44Q43 60 44 74Q48 91 52 99Q55 102 58 95Q62 80 57 65Q56 53 54 44Z'];
  }
  function attrs(n,area,status){
    return 'class="rw-dental-zone" role="button" tabindex="0" aria-label="'+xml('Dente '+n+' — '+label(n,area)+': '+statusText(status))+'" data-rw-dente="'+n+'" data-rw-area="'+xml(area)+'" data-status="'+xml(status||'none')+'" onclick="pacOdontoSelecionarArea(event,'+n+',\''+area+'\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();pacOdontoSelecionarArea(event,'+n+',\''+area+'\')}"';
  }
  function frontal(n,cond,status={},colors={},detail=false){
    if(!valid(n))return '';
    n=+n;const t=type(n),id='rwa'+(++serial),enamel=colors.fill||'#fffdf7',line=colors.stroke||'#a49b87',extr=cond==='extraido';
    const rootGrad=id+'root',crownGrad=id+'crown',flip=isUpper(n)?'translate(0 106) scale(1 -1)':'';
    const names=rootNames(n),u=n%10,primary=Math.floor(n/10)>=5;
    // Incisivos/caninos unitários; caninos mais longos. Molares posteriores
    // têm raízes progressivamente menos divergentes; sisos são apenas representativos.
    const spread=primary&&t==='primary'?1.04:t==='molar'&&u===8?.77:t==='molar'&&u===7?.88:1;
    const length=primary&&t==='primary'?.98:t==='molar'&&u===8?.72:t==='molar'&&u===7?.88:t==='canine'?1.025:t==='lateral'?.84:t==='incisor'?.90:t==='premolar'?.91:1;
    let r=rootPaths(n).map((d,i)=>{
      const area=names[i],st=status[area]||status.Raiz||status['Raiz '+(i+1)];
      const palatal=count(n)===3&&i===1,rx=palatal?1.12:1,ry=palatal&&u!==8?1.015:1;
      const trans='translate(32 44) scale('+spread+' '+length+') translate(-32 -44) translate(32 44) scale('+rx+' '+ry+') translate(-32 -44)';
      return '<g '+attrs(n,area,st)+' transform="'+trans+'"><title>'+xml(area+' no dente '+n+' — região esquemática')+'</title><path class="rw-root-fill" d="'+d+'" fill="'+(tint(st)||'url(#'+rootGrad+')')+'" stroke="'+(border(st)||'#a39372')+'" stroke-width="1.25"/><path d="'+d+'" fill="none" stroke="#fff" stroke-opacity=".24" stroke-width=".5" pointer-events="none"/></g>';
    }).join('');
    if(cond==='implante'){
      const area='Região do implante',st=status[area];
      r='<g '+attrs(n,area,st)+'><title>Implante esquemático, não uma raiz natural</title><path d="M23 43H41V51L44 55V90Q32 103 20 90V55L23 51Z" fill="'+(tint(st)||'#b1abb9')+'" stroke="'+(border(st)||'#625d69')+'" stroke-width="1.4"/>'+Array.from({length:7},(_,i)=>'<path d="M20 '+(55+i*5)+'L44 '+(59+i*5)+'" stroke="#6f6975" stroke-width="1.35" fill="none" pointer-events="none"/>').join('')+'<path d="M25 45H39M25 49H39" stroke="#fff" opacity=".8" pointer-events="none"/></g>';
    }
    const crownStatus=status.Cervical;
    return '<svg class="rw-dental-front" viewBox="0 0 64 106" role="group" aria-label="Dente '+n+', desenho frontal esquemático" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="'+rootGrad+'" x1="0" x2="1"><stop offset="0" stop-color="#d0b894"/><stop offset=".48" stop-color="#f9e9cc"/><stop offset="1" stop-color="#d9c3a1"/></linearGradient><linearGradient id="'+crownGrad+'" x1=".15" x2=".85" y1=".1" y2=".8"><stop offset="0" stop-color="'+(colors.light||'#fffefa')+'"/><stop offset=".52" stop-color="'+enamel+'"/><stop offset="1" stop-color="'+(colors.light||'#eae4d5')+'"/></linearGradient></defs><g transform="'+flip+'"'+(extr?' opacity=".5"':'')+'>'+r+'<g class="rw-crown-zone rw-dental-zone" role="button" tabindex="0" aria-label="Abrir dente '+n+'" onclick="pacOdontoAbrirDente('+n+')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();pacOdontoAbrirDente('+n+')}"><path d="'+crowns[t]+'" fill="url(#'+crownGrad+')" stroke="'+line+'" stroke-width="1.35"/><path d="'+grooves[t]+'" fill="none" stroke="'+line+'" stroke-width=".9" stroke-opacity=".48" stroke-linecap="round"/><path d="M15 15Q13 25 19 35" fill="none" stroke="#fff" stroke-width="2" stroke-opacity=".65" stroke-linecap="round"/></g><g '+attrs(n,'Cervical',crownStatus)+'><path d="M18 43Q32 49 46 43L45 48Q32 55 19 48Z" fill="'+(tint(crownStatus)||'#c7bda8')+'" fill-opacity="'+(crownStatus?'1':'.38')+'" stroke="'+(border(crownStatus)||'#b2a58c')+'" stroke-width=".8"/></g>'+(extr?'<path d="M12 9L50 47M50 9L12 47" stroke="#666" stroke-width="3" opacity=".7" pointer-events="none"/>':'')+'</g></svg>';
  }
  // Canonical crown: mesial left, vestibular above. Mirror geometry for FDI
  // quadrants; text stays upright. Sites refer to schematic subregions, not
  // an inferred diagnosis, photograph, or count of individual restorations.
  function precision(n){
    if(!valid(n)||+n%10<=3)return [];
    const oral=isUpper(n)?'palatina':'lingual',abbr=isUpper(n)?'P':'L';
    return [
      {area:'Oclusal mesiovestibular',short:'Oclusal MV',x:20,y:17},
      {area:'Oclusal distovestibular',short:'Oclusal DV',x:40,y:17},
      {area:'Oclusal mesio'+oral,short:'Oclusal M'+abbr,x:20,y:37},
      {area:'Oclusal disto'+oral,short:'Oclusal D'+abbr,x:40,y:37},
      {area:'Oclusal central',short:'Oclusal central',x:30,y:27}
    ];
  }
  function topography(n){
    const t=type(n),u=+n%10,upper=isUpper(n),dec=Math.floor(+n/10)>=5;
    // Distinct outlines and relief for anterior teeth, premolars and molars.
    // Four major cusps in upper molars; mandibular first permanent / second
    // primary typically five; lower second permanent typically four.
    const incisive=t==='incisor'||t==='lateral';
    if(incisive)return {p:t==='incisor'?'M5 14Q8 6 30 7Q49 6 55 14L51 28Q45 43 30 49Q15 43 9 28Z':'M10 14Q15 7 30 8Q46 8 50 15L47 32Q41 43 30 48Q18 43 13 32Z',lobes:[[30,17,22,10],[30,39,11,8]],groove:'M10 20Q28 26 50 20M18 28Q20 39 30 40Q40 38 43 28',pits:[]};
    if(t==='canine')return {p:'M30 5Q40 9 49 20Q56 28 47 38Q40 47 30 51Q20 47 13 38Q4 29 12 19Q22 10 30 5Z',lobes:[[30,17,16,13],[30,40,10,9]],groove:'M13 29Q23 24 30 12Q37 25 48 29M30 14Q28 29 30 42M19 33Q23 39 30 40Q38 37 41 33',pits:[]};
    if(t==='premolar'){
      const lowerSecond=!upper&&u===5;
      return {p:upper?'M29 4Q46 4 51 18Q56 28 50 42Q46 51 30 52Q15 51 9 42Q3 29 9 17Q15 4 29 4Z':'M29 5Q46 6 52 21Q56 35 46 47Q33 54 18 48Q5 41 7 24Q10 9 29 5Z',lobes:lowerSecond?[[30,17,20,14],[20,39,11,10],[40,39,10,9]]:[[30,17,20,14],[30,39,upper?18:14,upper?12:9]],groove:lowerSecond?'M13 27Q22 30 30 27Q39 31 49 27M30 27Q30 39 31 47M14 27L19 19M47 27L42 20':'M12 28Q18 22 23 27Q30 31 38 27Q44 23 49 28M16 28L19 20M16 28L21 35M45 28L42 20M45 28L40 35',pits:[[16,28],[45,28]]};
    }
    if(upper){
      const third=!dec&&u===8;
      return {p:third?'M9 10Q18 3 29 7Q42 3 51 14Q58 26 49 39Q43 51 28 52Q17 50 8 40Q2 26 9 10Z':'M7 13Q9 5 22 6Q34 4 46 10Q56 11 56 23Q57 34 49 41Q46 50 33 51Q21 54 9 46Q3 36 5 25Z',lobes:[[18,17,13,12],[43,18,12,11],[19,39,15,13],[42,38,10,9]],groove:'M13 27Q21 24 26 29Q31 31 35 27M29 28Q29 20 31 10M26 29Q23 34 16 36M35 30Q39 35 48 28M39 34Q42 41 42 47',ridge:'M20 38Q30 30 41 18',pits:[[26,29],[39,34]]};
    }
    const five=(!dec&&u===6)||(dec&&u===5);
    return five?{p:'M7 12Q12 5 23 7Q28 3 36 7Q46 5 51 14Q58 18 57 29Q55 42 47 46Q37 53 24 50Q10 50 5 41Q1 25 7 12Z',lobes:[[17,17,12,11],[35,16,12,11],[49,25,9,10],[18,39,13,11],[40,39,13,10]],groove:'M12 28Q20 25 28 29Q36 24 45 30Q50 31 54 28M27 28Q26 19 26 9M43 28Q43 20 45 13M29 29Q28 39 30 48',pits:[[17,28],[29,29],[45,30]]}:{p:'M7 13Q13 5 28 7Q42 4 51 12Q56 20 54 29Q57 41 49 47Q38 52 28 50Q13 54 7 44Q2 32 5 22Z',lobes:[[18,17,13,12],[41,17,13,12],[18,39,13,11],[41,39,13,11]],groove:'M12 28Q20 26 29 29Q40 26 49 28M29 29Q27 19 30 9M29 29Q31 38 29 48',pits:[[14,28],[29,29],[47,28]]};
  }
  function occlusal(n,status={},colors={},detail=false){
    if(!valid(n))return '';
    n=+n;const id='rwo'+(++serial),upper=isUpper(n),m=topography(n),p=m.p,flipX=right(n),flipY=!upper;
    const top=upper?'Vestibular':'Lingual',bottom=upper?'Lingual':'Vestibular';
    const left=right(n)?'Distal':'Mesial',rgt=right(n)?'Mesial':'Distal';
    const tr=(flipX?'translate(60 0) scale(-1 1) ':'')+(flipY?'translate(0 56) scale(1 -1)':'');
    const coord=(x,y)=>[flipX?60-x:x,flipY?56-y:y];
    const z=[
      [top,'M0 0H60L46 15Q30 9 14 15Z',30,11],
      [left,'M0 0L14 15Q9 28 14 41L0 56Z',11,28],
      [central(n),'M14 15Q30 9 46 15Q51 28 46 41Q30 47 14 41Q9 28 14 15Z',30,22],
      [rgt,'M60 0L46 15Q51 28 46 41L60 56Z',49,28],
      [bottom,'M0 56L14 41Q30 47 46 41L60 56Z',30,45]
    ];
    const letter=area=>({'Vestibular':'V','Lingual':upper?'P':'L','Mesial':'M','Distal':'D','Incisal':'I','Oclusal':'O'})[area]||'';
    const fill=colors.oclFill||'#fffaf1';
    const defs='<defs><clipPath id="'+id+'"><path d="'+p+'" transform="'+tr+'"/></clipPath><radialGradient id="'+id+'enamel" cx="45%" cy="35%" r="72%"><stop stop-color="#fffefb"/><stop offset=".58" stop-color="'+fill+'"/><stop offset=".86" stop-color="#e4d6ba"/><stop offset="1" stop-color="#bdaa88"/></radialGradient><radialGradient id="'+id+'cusp"><stop stop-color="#fffffc" stop-opacity=".99"/><stop offset=".38" stop-color="#fffdf6" stop-opacity=".9"/><stop offset="1" stop-color="#c4ad87" stop-opacity=".06"/></radialGradient></defs>';
    const anatomy='<g transform="'+tr+'" pointer-events="none"><path d="'+p+'" fill="url(#'+id+'enamel)" stroke="#927d5a" stroke-width="1.05"/>'+m.lobes.map(([x,y,rx,ry])=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="url(#'+id+'cusp)"/>').join('')+(m.ridge?'<path d="'+m.ridge+'" fill="none" stroke="#fffdf5" stroke-width="5" opacity=".8" stroke-linecap="round"/>':'')+'<path d="'+m.groove+'" fill="none" stroke="#aa9672" stroke-width="1.8" stroke-opacity=".55" stroke-linecap="round" stroke-linejoin="round"/><path d="'+m.groove+'" fill="none" stroke="#887654" stroke-width=".58" stroke-opacity=".85" stroke-linecap="round"/>'+m.pits.map(([x,y])=>'<ellipse cx="'+x+'" cy="'+y+'" rx=".9" ry=".65" fill="#948062" opacity=".75"/>').join('')+'</g>';
    const faces=z.map(([area,d,x,y])=>{const st=status[area];return '<g '+attrs(n,area,st)+'><title>'+xml(label(n,area)+' — '+statusText(st))+'</title><path d="'+d+'" fill="'+(tint(st)||'transparent')+'" fill-opacity="'+(st?'.56':'1')+'" stroke="'+(st?border(st):'transparent')+'" stroke-width=".75"/>'+(detail?'<text x="'+x+'" y="'+y+'" font-size="5" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="'+(st?'#fff':'#5c5344')+'" paint-order="stroke" stroke="'+(st?border(st):'#fffaf1')+'" stroke-width=".6" pointer-events="none">'+letter(area)+'</text>':'')+'</g>'}).join('');
    const points=precision(n).map(({area,x,y})=>{[x,y]=coord(x,y);const st=status[area];if(!detail&&!st)return '';const marker='<circle cx="'+x+'" cy="'+y+'" r="'+(st?'3.6':'1.25')+'" fill="'+(tint(st)||'#8d795b')+'" fill-opacity="'+(st?'.92':'.65')+'" stroke="'+(st?'#fffaf1':'#fffcf4')+'" stroke-width=".65" pointer-events="none"/>';return detail?'<g '+attrs(n,area,st)+'><title>'+xml(area+' — '+statusText(st))+'</title><circle cx="'+x+'" cy="'+y+'" r="6.1" fill="transparent" stroke="transparent"/>'+marker+'</g>':marker;}).join('');
    return '<svg class="rw-dental-occlusal" viewBox="0 0 60 56" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="'+(n%10<=3?'Vista incisal':'Vista oclusal')+' do dente '+n+'">'+defs+'<g clip-path="url(#'+id+')">'+anatomy+faces+points+'</g><path d="'+p+'" transform="'+tr+'" fill="none" stroke="#998463" stroke-width=".9" pointer-events="none"/></svg>';
  }
  function cycle(map,area){const out={...(map||{})};if(!out[area])out[area]='untreated';else if(out[area]==='untreated')out[area]='treated';else delete out[area];return out;}
  function conditionAfterClick(current,chosen,saved){
    return chosen!==current?chosen:current==='higido'?'higido':current!==saved?(saved||'higido'):'higido';
  }
  function regionLinks(list,area,before,after){
    const fresh=list.filter(p=>!p._jaRegistrado);
    return list.map(p=>{
      if(p._jaRegistrado)return p;
      const old=p.regions||[];
      const next=!after?old.filter(x=>x!==area):!before&&fresh.length===1?[...new Set([...old,area])]:old;
      return {...p,regions:next};
    });
  }
  const rootFilters={canal:['endodont','canal','pulpotomia','pulpectomia'],retratamento:['retratamento','desobturacao'],apical:['apicectomia','parendodont','cirurgia apical'],pino:['intrarradicular','pino','nucleo'],extracao:['exodont','extracao','resto radicular','raiz residual']};
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function rootCatalogMatches(name,kind){return Boolean(rootFilters[kind]?.some(s=>norm(name).includes(s)));}
  return {valid,isUpper,type,rootCount:count,rootNames,central,precision,regions,label,shortArea,toothName,frontal,occlusal,cycle,statusText,conditionAfterClick,regionLinks,rootCatalogMatches};
});

