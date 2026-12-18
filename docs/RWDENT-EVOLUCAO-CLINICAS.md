# Evolução para clínicas — candidato isolado

Todos os testes usam conteúdo fictício; não há novos deployments, migração ou gravação em produção. As rotinas e valores registrados de procedimentos, estoque, insumos, financeiro e odontograma não são reescritos.

| Módulo | O que o candidato entrega |
|---|---|
| Orçamentos | Funil, validade e pendências, além de etapa e data de retorno registradas à parte do orçamento. Sem notificação automática. |
| Agenda | Pendências, faltas e encaixes pela lista de espera, com rascunho do WhatsApp revisado manualmente. Não envia nem confirma sozinho. |
| Estoque | Estimativa consultiva a partir de baixas registradas, lotes e validade independentes, sem mexer no saldo. |
| Portal | Seleção do titular, código independente de uso único, sessão expira e pode ser revogada. Consulta limitada ao que foi compartilhado; não cria cobrança. |
| Agendamento online | Horários publicados pela clínica, pedido com expiração e confirmação humana e deduplicada, respeitando conflitos da agenda. |
| Primeiros passos | Atalhos de marca/equipe e CSV com revisão, confirmação e deduplicação; o importador atual aceita somente maiores de idade. |

## Validação do candidato
- Fluxos de browser em computador e tela móvel com rede externa bloqueada e base fictícia.
- PGlite: regras de acesso e concorrência de revisão para CRM, estoque e CSV.
- PostgreSQL 17.6 de teste: duas importações simultâneas, dupla solicitação/confirmação de horário, conflito com agenda manual, expiração e limite; validação de privilégios e resgate do portal.
- APIs públicas testadas com adaptadores fictícios; não incluem validação de Supabase, Vercel ou contas reais em conjunto.

## Antes de ativar
1. Revisar no ambiente isolado equivalente as migrations candidatas e permissões, aplicando pré-requisitos documentados em cada módulo. Não aplicar em produção como teste.
2. Confirmar recuperação de erros, contratos do PostgREST, retenção/limpeza de registros temporários e limitação de tráfego das páginas públicas. Portal e agendamento online ficam desativados por padrão.
3. Validar consentimento e vida útil de documentos e dos dados pessoais, e acesso revogável; não compartilhar prontuários completos.
4. Confirmar plano de rollback e janela separada para este pacote. A publicação visual previamente agendada não inclui estes módulos.
