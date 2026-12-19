'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const a=require('../rw-odontogram-anatomy');
test('FDI permanent and primary charts have 52 valid teeth; no invalid codes',()=>{
 let n=0;for(let q=1;q<=8;q++)for(let i=1;i<=(q<=4?8:5);i++){assert.ok(a.valid(q*10+i));n++}
 assert.equal(n,52);[0,19,50,56,66,76,86,99].forEach(n=>assert.equal(a.valid(n),false));
});
test('typical root counts and explicit additional-root options, not assumed canal counts',()=>{
 for(const n of [11,12,13,15,21,22,23,25,31,32,33,34,35,41,42,43,44,45,51,52,53,61,62,63,71,72,73,81,82,83])assert.equal(a.rootCount(n),1,n);
 [14,24,36,37,38,46,47,48,74,75,84,85].forEach(n=>assert.equal(a.rootCount(n),2,n));
 [16,17,18,26,27,28,54,55,64,65].forEach(n=>assert.equal(a.rootCount(n),3,n));
 assert.ok(a.regions(18).includes('Raiz adicional'));assert.ok(a.regions(18).includes('Outra raiz adicional'));
});
test('named roots mirror left/right convention and molar anatomy',()=>{
 assert.deepEqual(a.rootNames(16),['Raiz distovestibular','Raiz palatina','Raiz mesiovestibular']);
 assert.deepEqual(a.rootNames(26),['Raiz mesiovestibular','Raiz palatina','Raiz distovestibular']);
 assert.deepEqual(a.rootNames(46),['Raiz distal','Raiz mesial']);
 assert.deepEqual(a.rootNames(36),['Raiz mesial','Raiz distal']);
 assert.deepEqual(a.rootNames(14),['Raiz vestibular','Raiz palatina']);
 assert.match(a.toothName(74),/1º molar inferior esquerdo.*decíduo/);
});
test('correct anterior incisal, posterior occlusal, maxillary palatal name, mirror faces',()=>{
 assert.equal(a.central(11),'Incisal');assert.equal(a.central(16),'Oclusal');assert.equal(a.label(16,'Lingual'),'Palatina');assert.equal(a.label(46,'Lingual'),'Lingual');
 function zones(n){return [...a.occlusal(n,{},{}).matchAll(/data-rw-area="([^"]+)"/g)].map(x=>x[1])}
 assert.deepEqual(zones(16),['Vestibular','Distal','Oclusal','Mesial','Lingual']);
 assert.deepEqual(zones(26),['Vestibular','Mesial','Oclusal','Distal','Lingual']);
 assert.deepEqual(zones(46),['Lingual','Distal','Oclusal','Mesial','Vestibular']);
 assert.deepEqual(zones(36),['Lingual','Mesial','Oclusal','Distal','Vestibular']);
});
test('no magic diagnoses, red -> blue -> clear marking is local and independent',()=>{
 const src={};const a1=a.cycle(src,'Raiz palatina');assert.deepEqual(src,{});assert.equal(a1['Raiz palatina'],'untreated');
 const a2=a.cycle(a1,'Raiz palatina');assert.equal(a2['Raiz palatina'],'treated');assert.deepEqual(a.cycle(a2,'Raiz palatina'),{});
 assert.equal((a.frontal(16,'higido',a1,{}).match(/data-rw-area="Raiz /g)||[]).length,3);
});
test('implant is represented as an implant, not selectable natural roots',()=>{
 const svg=a.frontal(16,'implante',{},{}); assert.match(svg,/Região do implante/); assert.doesNotMatch(svg,/data-rw-area="Raiz /);
});


test('fine occlusal sites are distinct, mirrored, named and persist via plain-text face keys',()=>{
  for(const n of [16,26,36,46,54,64,74,84,14,34]){
    const sites=a.precision(n);assert.equal(sites.length,5);
    for(const site of sites){assert.ok(a.regions(n).includes(site.area));assert.doesNotMatch(site.area,/[,=\n]/);assert.ok(a.shortArea(n,site.area));}
    assert.ok(sites.some(site=>site.area==='Oclusal mesio'+(a.isUpper(n)?'palatina':'lingual')));
    const area=sites[0].area, changed=a.cycle({},area),treated=a.cycle(changed,area);
    assert.deepEqual(treated,{[area]:'treated'});
    assert.match(a.occlusal(n,treated,{},true),new RegExp('data-rw-area="'+area+'" data-status="treated"'));
    assert.match(a.occlusal(n,treated,{}),/fill="#2374c6"/);
    assert.equal((a.occlusal(n,{}, {}, true).match(/data-rw-area="Oclusal /g)||[]).length,5);
  }
  [11,13,21,33,51,83].forEach(n=>assert.equal(a.precision(n).length,0));
  const marker=(n)=>a.occlusal(n,{}, {},true).match(/data-rw-area="Oclusal mesiovestibular"[^>]+><title>[^<]+<\/title><circle cx="([^"]+)" cy="([^"]+)"/).slice(1);
  assert.deepEqual(marker(16),['40','17']);assert.deepEqual(marker(26),['20','17']);
  assert.deepEqual(marker(46),['40','39']);assert.deepEqual(marker(36),['20','39']);
});

test('reversible extracted condition without losing the previous saved condition',()=>{assert.equal(a.conditionAfterClick('higido','extraido','higido'),'extraido');assert.equal(a.conditionAfterClick('extraido','extraido','restaurado'),'restaurado');assert.equal(a.conditionAfterClick('extraido','extraido','extraido'),'higido');});
test('root link changes affect only a new draft, never prices or saved history',()=>{const prior={nome:'Registro',regions:['Raiz palatina'],_jaRegistrado:true};const draft={nome:'Endodontia',procId:25,preco:987.65,regions:[]};let x=a.regionLinks([prior,draft],'Raiz palatina',undefined,'untreated');assert.equal(x[1].preco,987.65);assert.deepEqual(x[1].regions,['Raiz palatina']);assert.deepEqual(draft.regions,[]);x=a.regionLinks(x,'Raiz palatina','treated',undefined);assert.deepEqual(x[1].regions,[]);assert.deepEqual(x[0],prior);assert.deepEqual(a.regionLinks([draft,{...draft,procId:26}],'Raiz palatina',undefined,'untreated').map(p=>p.regions),[[],[]]);});
test('root catalog shortcuts match existing catalog terms, not diagnosis or price',()=>{assert.ok(a.rootCatalogMatches('Apicectomia com Obturação Retrógrada','apical'));assert.ok(a.rootCatalogMatches('Núcleo intrarradicular','pino'));assert.ok(!a.rootCatalogMatches('Clareamento','canal'));});
