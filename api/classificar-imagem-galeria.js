// Não encaminha fotografias ou radiografias clínicas a serviço de IA.
 // A categorização manual continua disponível na galeria.
module.exports=async function handler(req,res){
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST') return res.status(405).json({error:'Método não permitido.'});
  return res.status(410).json({error:'Use a categorização manual no prontuário. A classificação externa está desativada.'});
};
