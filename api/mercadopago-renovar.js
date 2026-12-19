'use strict';

// Checkout desativado nesta versão. Esta rota não altera assinaturas
// existentes e não afeta o webhook que recebe avisos do provedor.
module.exports = async function checkoutDisabled(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }
  return res.status(410).json({
    code: 'CHECKOUT_DESATIVADO',
    error: 'A contratação online está desativada. Fale com o suporte para combinar o acesso.'
  });
};
