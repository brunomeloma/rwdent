// Run from repo root: node --test tests/nota-fiscal-ocr.test.js
// Optional local tools: Python 3/Pillow, DejaVu Sans Mono, Tesseract (eng).
// Renders a fiction-only PNG in memory, OCRs pixels, and passes the OCR text
// through the real POST handler. Gemini extraction and DB are explicit mocks.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

const python=String.raw`
from PIL import Image,ImageDraw,ImageFont
import sys
im=Image.new("RGB",(1760,850),"white")
d=ImageDraw.Draw(im)
font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",24)
lines=["DANFE FICTICIA | SEM VALOR FISCAL | TESTE","DADOS DOS PRODUTOS","","001  KIT PROMOCIONAL: 3 clareamentos de consultorio + 3 clareamentos caseiros gratis","UNIDADE KIT | QUANTIDADE 1,0000 | VALOR UNITARIO 300,00 | TOTAL 300,00","","002  LUVAS DE PROCEDIMENTO CAIXA COM 100 UN","UNIDADE CX | QUANTIDADE 2,0000 | VALOR UNITARIO 45,00 | TOTAL 90,00"]
for j,line in enumerate(lines):
    d.text((70,65+j*77),line,fill="black",font=font)
im.save(sys.stdout.buffer,format="PNG")
`;

function fixtureExtraction(text) {
  return [...text.matchAll(/^\d{3}\s+(.*?)\n+\s*UNIDADE (\w+) \| QUANTIDADE ([\d,]+) \| VALOR UNITARIO ([\d,]+)/gm)].map(
    ([,produto_nota,unidade_nota,q,p])=>({
      produto_nota,unidade_nota,quantidade:Number(q.replace(',','.')),valor_unitario:Number(p.replace(',','.')),
      material_id:unidade_nota==='CX'?3:0,confianca:'alta',
      componentes:unidade_nota==='KIT'?[...produto_nota.matchAll(/(\d+) (clareamentos[^+]+?)(?=\s*\+|$)/gi)].map(
        ([trecho_nota,qtd,nome],i)=>({nome,trecho_nota,quantidade_por_kit:Number(qtd),material_id:i+1,bonificacao:/gratis/i.test(nome)})
      ):[]
    })
  );
}

test('DANFE fictícia: pixels → OCR local → POST de revisão (provedor e banco simulados)', async t=>{
  const deps=spawnSync('python3',['-c','import PIL; from PIL import ImageFont; ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",24)']);
  const langs=spawnSync('tesseract',['--list-langs'],{encoding:'utf8'});
  if(deps.status!==0 || langs.status!==0 || !/^eng$/m.test(langs.stdout)) {
    t.skip('Requer Pillow, fonte DejaVu Sans Mono e Tesseract com modelo eng');
    return;
  }
  const raster=spawnSync('python3',['-c',python],{maxBuffer:10_000_000});
  assert.equal(raster.status,0,raster.stderr?.toString());
  assert.equal(raster.stdout.subarray(1,4).toString(),'PNG');
  const recognized=spawnSync('tesseract',['stdin','stdout','-l','eng','--psm','6'],{input:raster.stdout,encoding:'utf8'});
  assert.equal(recognized.status,0,recognized.stderr);
  const ocr=recognized.stdout;
  assert.match(ocr,/SEM VALOR FISCAL/);
  assert.equal(fixtureExtraction(ocr).length,2);
  const mats=[
    {id:1,nome:'Clareamento de consultório',unid:'unid',qtde:1,preco:99},
    {id:2,nome:'Clareamento caseiro',unid:'unid',qtde:1,preco:55},
    {id:3,nome:'Luva',unid:'unid',qtde:100,preco:100}
  ];
  const mocks={
    openai:{OpenAI:class {
      chat={completions:{create:async ({messages})=>({
        choices:[{message:{content:JSON.stringify({itens:fixtureExtraction(messages[1].content[0].text)})}}]
      })}};
    }},
    '@supabase/supabase-js':{createClient:()=>({
      auth:{getUser:async()=>({data:{user:{id:'fixture'}}})},
      from:()=>{const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:{id:'fixture-clinic'}}),
        limit:async()=>({data:[{mats:JSON.stringify(mats)}]})};return query}
    })}
  };
  const module={exports:{}};
  runInNewContext(readFileSync('api/ler-nota-fiscal.js','utf8'),{
    require:k=>mocks[k],process:{env:{GEMINI_API_KEY:'mock',SUPABASE_URL:'mock',SUPABASE_ANON_KEY:'mock'}},
    module,console:{log(){},warn(){},error(){}},setTimeout
  });
  const res={setHeader(){},status(code){this.code=code;return this},json(out){this.out=out}};
  await module.exports({method:'POST',body:{textoPdf:ocr,clinicaId:'fixture-clinic'},headers:{authorization:'Bearer simulated'}},res);
  assert.equal(res.code,200,JSON.stringify(res.out));
  assert.deepEqual(Array.from(res.out.itens,x=>[x.material_id,x.quantidade,x.valor_unitario,x.revisar_quantidade]),
    [[1,3,null,true],[2,3,null,true],[3,200,0.45,false]]);
  assert.ok(res.out.itens[1].observacao.includes('Bonificação'));
  assert.deepEqual(mats.map(m=>m.preco),[99,55,100]);
});
