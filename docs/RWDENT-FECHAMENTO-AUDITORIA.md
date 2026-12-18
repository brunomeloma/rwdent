# Fechamento de correções — candidato isolado
Data: 18/12/2026. Não executar como instrução de alteração do banco original. Nenhum preço, estoque, venda, paciente, documento ou assinatura real foi modificado.

## Verificações
- Esquema público reconstruído de metadados do PostgreSQL 17.6: 19 tabelas, 188 colunas, 53 constraints, 55 índices, 26 policies públicas, 7 policies de storage, 12 funções, 2 triggers. Sem copiar linhas de clientes. Auth e Storage simulados localmente; não confundir com serviço Supabase integrado.
- 11 migrations de candidato executadas nessa cópia; operação de clínica e escopo ambíguo/vencido, proteção de cobrança, termo assinado, anamnese de uso único, webhook simulado idempotente e TV com chave revogável passaram. PostgREST 16.8 com JWT exclusivamente sintético confirmou isolamento, contexto, preço fixo e RPCs públicas.
- Testes PostgreSQL nativo com duas conexões concorrentes: agenda, fechamento/estoque, e recebimento único de nota fiscal. O estoque de uma nota repetida não duplica e revisão stale é recusada. Fictícios R$749,18 e R$888,88 permaneceram intactos.
- Recibos baseados em valores registrados, sem reprecificação. Assinaturas/documentos protegidos por revisão; metadados não substituem conteúdo assinado.
- Painel TV: fila, senha, primeiro nome opcional, chave de oito horas e revogação; sem sessão de prontuário na TV.
- A API de leitura fiscal trabalha com revisão explícita de embalagem e quantidade, por unidade; kit de clareamento 3 de consultório + 3 caseiros deve ser confirmado pelo operador. Não enviar nota verdadeira para testes.
- Sem deploys de teste, sem mudança de branch principal e sem credenciais de produção para os testes.

## Limites restantes
Mercado Pago: não houve pagamento real, credencial sandbox ou teste de webhook do provedor. Push: APNs no iPhone físico não foi verificado; teste do cron/Vault/pg_net e entrega real em ambiente autorizado ainda necessário. OCR: extração de uma nota real no provedor externo não foi feita. Auth: confirmação de e-mail/recuperação e storage físico dependem do serviço real. Assinatura desenhada não é certificação ICP-Brasil. Nunca afirmar conformidade jurídica sem avaliação profissional. A publicação das migrations e do app clínico/financeiro exige validação completa dos serviços de homologação e estratégia de rollback. Não executar migração parcial nem promover este commit como mero ajuste visual.
