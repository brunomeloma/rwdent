'use strict';

module.exports = function pagamentosDesativados(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    code: 'CHECKOUT_DESATIVADO',
    error: 'A contratação online está desativada. Fale com o suporte para combinar o acesso.'
  });
};
