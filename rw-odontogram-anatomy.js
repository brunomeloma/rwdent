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
  const shortArea=(n,area)=>({'Raiz mesiovestibular':'Raiz MV','Raiz distovestibular':'Raiz DV','Raiz palatina':'Raiz P','Raiz vestibular':'Raiz V','Raiz mesial':'Raiz M','Raiz distal':'Raiz D','Raiz adicional':'Raiz extra 1','Outra raiz adicional':'Raiz extra 2','Cervical':'Cervical'})[area]||label(n,area);
  const regions=n=>valid(n)?['Vestibular','Mesial',central(n),'Distal','Lingual','Cervical',...rootNames(n),'Raiz adicional','Outra raiz adicional','Região do implante']:[];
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
  const outlines={
    incisor:'M6 18Q11 8 30 10Q49 8 54 18L52 38Q45 48 30 46Q15 48 8 38Z',
    lateral:'M10 17Q15 9 30 10Q45 9 50 17L49 39Q42 47 30 46Q18 47 11 39Z',
    canine:'M30 6Q45 12 54 27Q48 46 30 50Q12 46 6 27Q15 12 30 6Z',
    premolar:'M30 5Q44 5 53 15Q58 29 51 43Q44 51 30 51Q15 51 8 43Q2 29 8 15Q16 5 30 5Z',
    molar:'M7 13Q15 4 28 7Q41 1 52 12Q59 21 56 32Q58 46 45 49Q31 55 18 50Q5 48 4 35Q1 23 7 13Z',
    primary:'M7 14Q14 5 27 7Q43 3 52 14Q62 27 53 42Q46 53 32 51Q18 55 8 43Q0 30 7 14Z'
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
  function occlusal(n,status={},colors={},detail=false){
    if(!valid(n))return '';
    n=+n;const t=type(n),id='rwo'+(++serial),upper=isUpper(n),u=n%10,primary=Math.floor(n/10)>=5;
    let p=outlines[t];
    // Esquemas oclusais distintos por arcada / grupo: não inferem cúspides do paciente.
    if(t==='molar'||t==='primary'){
      if(upper)p=u===8?'M9 11Q20 3 29 9Q44 4 51 14Q59 26 49 39Q44 48 29 52Q18 49 9 41Q2 29 9 11Z':'M9 9Q18 3 29 7L49 11Q58 17 55 31L47 48Q35 53 24 49L8 44Q3 34 5 22Z';
      else if((!primary&&u===6)||(primary&&u===5))p='M7 13Q13 5 24 7Q32 3 42 7Q51 7 55 17L57 29Q53 38 46 43Q37 51 24 50Q9 49 5 39Q1 24 7 13Z';
      else p=u===8?'M7 15Q17 4 30 7Q45 5 53 17Q61 33 49 45Q38 53 23 49Q6 47 5 35Z':'M8 9Q15 5 28 7Q43 5 51 10Q56 17 55 30L52 44Q46 51 30 50Q15 51 7 45Q3 36 4 22Z';
    }
    const top=upper?'Vestibular':'Lingual',bottom=upper?'Lingual':'Vestibular';
    const left=right(n)?'Distal':'Mesial',rgt=right(n)?'Mesial':'Distal';
    const zones=[
      [top,'M0 0H60L39 19H21Z',30,13],
      [left,'M0 0L21 19V37L0 56Z',11,30],
      [central(n),'M21 19H39V37H21Z',30,30],
      [rgt,'M60 0L39 19V37L60 56Z',49,30],
      [bottom,'M0 56L21 37H39L60 56Z',30,45]
    ];
    const fill=colors.oclFill||'#fffaf1',letter=area=>({'Vestibular':'V','Lingual':upper?'P':'L','Mesial':'M','Distal':'D','Incisal':'I','Oclusal':'O'})[area]||'';
    return '<svg class="rw-dental-occlusal" viewBox="0 0 60 56" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Faces do dente '+n+'"><defs><clipPath id="'+id+'"><path d="'+p+'"/></clipPath></defs><path d="'+p+'" fill="'+fill+'" stroke="#b3a996" stroke-width="1.4"/><g clip-path="url(#'+id+')">'+zones.map(([area,d,x,y])=>{const st=status[area];return '<g '+attrs(n,area,st)+'><title>'+xml(label(n,area)+' — '+statusText(st))+'</title><path d="'+d+'" fill="'+(tint(st)||fill)+'" stroke="'+(border(st)||'#b5ac9b')+'" stroke-width="1.1"/>'+(detail?'<text x="'+x+'" y="'+y+'" font-size="7" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="'+(st?'#fff':'#695e48')+'" pointer-events="none">'+letter(area)+'</text>':'')+'</g>'}).join('')+'</g><path d="'+p+'" fill="none" stroke="#a29782" stroke-width="1.3" pointer-events="none"/>'+(detail?'':'<path d="M24 21Q30 24 36 21M30 24L30 34" fill="none" stroke="#665e4b" stroke-opacity=".36" stroke-width=".7" pointer-events="none"/>')+'</svg>';
  }
  function cycle(map,area){const out={...(map||{})};if(!out[area])out[area]='untreated';else if(out[area]==='untreated')out[area]='treated';else delete out[area];return out;}
  return {valid,isUpper,type,rootCount:count,rootNames,central,regions,label,shortArea,toothName,frontal,occlusal,cycle,statusText};
});
