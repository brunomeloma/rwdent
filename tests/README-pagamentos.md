# Testes isolados de pagamentos (RWDent)

## Testes de código sem serviços externos

Na raiz do checkout, com Node.js 20 ou posterior:

```sh
node --test tests/payment-handlers.test.cjs
```

Não precisa instalar dependências nem configurar `.env`. O teste carrega os handlers reais, substitui autenticação/Supabase e a API Mercado Pago por objetos em memória e usa o HMAC de Node com segredo fictício. Não abre checkout, faz cobrança, lê dados reais ou chama a internet. Os dois grupos cobrem:

- renovação: autorização, clínica suspensa/pendente ou não vencida, checkout pendente reaproveitado, recusa de contrato autorizado/múltiplo, falha ao associar, recuperação, timeout, cliques simultâneos e URL de destino inválida;
- webhook: assinatura legítima, ausência/alteração de assinatura ou ID, conflito de tópico, configuração incompleta, pagamento aprovado/recorrente, repetição sem prorrogar, vínculo substituído, clínica revogada, valor/moeda divergentes, estorno e período posterior preservado.

As condições PostgREST usam um análogo em memória. Esses testes **não** validam a migração SQL, RLS, autenticação real, o formato real das respostas ou as entregas do provedor.

## Antes de liberar pagamentos no site original

1. Use um Supabase isolado, com donos/clínicas sintéticos e variáveis exclusivas desse ambiente. Aplique `supabase/renewal-attempts.sql` nesse banco e teste concorrência e associação reais. Nunca dê a credencial de serviço do banco original a uma prévia.
2. No painel **Suas integrações** do Mercado Pago, verifique com o titular o aplicativo e a conta recebedora selecionados, a URL do webhook e os tópicos (Pagamentos e Planos e assinaturas). Não copie nem revele credenciais de produção. Use Webhooks assinados; o IPN antigo não é aceito.
3. Para homologação, configure um aplicativo/credenciais de **teste** do Mercado Pago e as contas de comprador/vendedor de teste quando requeridas. Use somente a URL isolada e o segredo próprio daquela configuração. Simule entrega assinada com o painel para `payment`, `subscription_preapproval` e `subscription_authorized_payment`. Valide o domínio e formato do link, a busca paginada, o vínculo com a clínica e a expiração calculada. Se for preciso simular cobrança, use somente o fluxo documentado para comprador/cartão de teste, nunca credenciais ou meios reais.
4. Confirme no banco isolado que entrega repetida, pagamento divergente e falha de associação não reabrem acesso ou criam checkout duplicado. Em caso de timeout ambíguo sem assinatura encontrada, revisar no painel do Mercado Pago antes de qualquer liberação manual de nova tentativa.

Referências oficiais:
- [Testar uma assinatura](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-test/payment-approval)
- [Webhooks de Assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks)
- [IPN de Assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/ipn)
