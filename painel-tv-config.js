// Demonstração local, sem rede ou acesso ao banco.
window.RWDENT_TV_CONFIG={url:'https://fixture.invalid',anonKey:'fixture-only'};
window.fetch=async (url,opt)=>{
  let state=null,body={};try{state=JSON.parse(localStorage.getItem('rw-demo-tv-v1')||'null');body=JSON.parse(opt.body||'{}')}catch{}
  const data=state?.token===body.p_token&&state.expira>Date.now() ? (state.atual&&Date.now()-state.atual.chamado_em<120000?state.atual:{}):null;
  return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
};
