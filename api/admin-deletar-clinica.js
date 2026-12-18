// Temporariamente bloqueado. A rotina antiga excluía tabelas em sequência,
// ignorava falhas e podia deixar a clínica parcialmente apagada. A revogação
// de acesso continua disponível no Painel sem apagar registros.
module.exports=async function handler(req,res){
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST') return res.status(405).json({error:'Método não permitido.'});
  return res.status(423).json({
    code:'EXCLUSAO_INDISPONIVEL',
    error:'A exclusão definitiva está desativada. Para interromper o acesso sem apagar dados, use Revogar no Painel de Administração.'
  });
};
