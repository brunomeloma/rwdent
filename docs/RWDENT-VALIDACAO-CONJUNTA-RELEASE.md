# Validação conjunta de liberação — 18/12/2026

Ambiente exclusivamente local e descartável, sem acessar linhas clínicas ou financeiras reais. Esquema público reconstruído de metadados (19 tabelas, 188 colunas, 53 restrições, 55 índices, 34 políticas públicas/storage, 12 funções e 2 triggers). Auth/Storage/Vault/pg_net simulados; PostgreSQL 17.6 e PostgREST 16.8 reais, JWT local sintético.

## Resultado
- Todas as 17 migrations candidatas aplicadas, juntas, nesta ordem: isolamento-clinica; protecao-estrutura; agenda-concorrencia; assinaturas-revisao; anamnese-publica; financeiro-cas-finalizacao; nota-fiscal-atomica; mercadopago-eventos; painel-tv; push-agendador-assinado; push-teste-dispositivo; estoque-lotes; orcamento-acompanhamento; importacao-pacientes-csv; agenda-online; portal-paciente; portal-limites.
- Duas clínicas fictícias, titular, membro de equipe e anônimo. Acesso cruzado negado. Catálogo, saldo, receita, vendas, taxas e valores manuais (R$749,18 e R$888,88 fictícios) idênticos antes e depois, byte a byte.
- Via REST real local: contexto da clínica e dados corretos; lotes independentes e RLS; importação CSV duplicada não reinseriu; tentativa de outra clínica/equipe negada; RPCs privadas do portal e agendamento recusam clientes comuns. Dados financeiros permaneceram idênticos.

## Pendências
Bruno escolheu manter os testes locais, sem criar projeto externo ou gerar custos. Validação física de Auth/Storage/SMTP, Mercado Pago em contas de teste, provedor OCR, notificações no iOS e tráfego Vercel ainda não efetuada. Não publicar o conjunto clínico/financeiro nem executar migrations no banco original como tentativa de teste. Exigir ambiente autorizado, backup verificado, plano de rollback, validação das integrações e janela de corte. A atualização visual isolada já foi publicada oficialmente no commit e79b2dd88543cec683801a1915e0d6a52b046e6a, sem mudanças de banco.
