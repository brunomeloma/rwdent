# RWDent · proteção concorrente de agendamentos (candidato)
Este candidato não foi instalado na clínica real. Aplique primeiro em PostgreSQL descartável com cópia do schema e dados sintéticos; o SQL é transacional e verifica as colunas e a PK antes de criar o gatilho.

## Comportamento
- Protege inclusão, mudança de profissional, horário/data/duração e reativação. Confirmação, observações e outras edições sem mudança de ocupação preservam o histórico; remover/cancelar libera a vaga. Um registro remarcado legado é tratado como inativo, como já ocorre no calendário.
- O escopo é clínica + profissional. O profissional deve pertencer à clínica quando muda a ocupação. Registros sem profissional continuam permitidos e não reservam a agenda de uma pessoa até serem atribuídos. Retorno de erro não contém nome, ID de paciente ou tratamento.
- Usa faixas semiabertas, inclui passagem de meia-noite e aceita no limite quando um atendimento começa exatamente na hora em que outro termina. Usa duração existente em minutos (quando disponível e válida, até 24h). No esquema atual não há a coluna `duracao`: aplica os mesmos 30 minutos usados como fallback pelo calendário, sem adicionar coluna ou regravar horários.
- O gatilho AFTER faz o bloqueio por transação antes da decisão, após autorização de gravação pela RLS. Consulta posterior no banco em READ COMMITTED vê os commits concorrentes. REPEATABLE READ/SERIALIZABLE não podem introduzir/modificar ocupação por esse caminho e falham de forma explícita, evitando consultas com snapshots antigos. Uma colisão retorna `23P01` e desfaz a operação; o formulário não atualiza a agenda local como se tivesse salvo.
- As filas de espera, preços, estoque, pagamentos e envio de notificações não mudam. A pré-checagem na interface é apenas conveniência e o PostgreSQL tem a decisão final.

## Dados anteriores e operação
O instalador **não** reescreve, desativa, corrige ou apaga consultas antigas. Um intervalo legado sobreposto continua visível; uma nova tentativa na mesma faixa falha. Um registro ativo sem intervalo verificável impede nova reserva no recorte daquele profissional, em vez de o ignorar. A clínica deve revisar manualmente os horários afetados em cópia e decidir qual atendimento manter/remarcar, com backup, sem correção em massa automática. Contatos com o paciente são separados.

Se uma inserção em lote contiver linhas conflitantes, a declaração inteira falha. Se duas operações com vários profissionais entrarem em deadlock, o PostgreSQL rejeita uma delas; revise e tente de novo. Os locks duram até o commit/rollback e são por profissional (independentes entre clínicas/profissionais). Não desabilite triggers durante operações normais. A proteção não cobre horário de expediente, feriados, recursos físicos ou a agenda de registros sem profissional.

## Testes
- `node tests/agenda-concorrencia.test.mjs` com `@electric-sql/pglite` (dependência de desenvolvimento isolada): esquema fictício, RLS, conflitos existentes, privilégios, lote, limites de horários, cancelamento e isolamento.
- `node --test tests/agenda-concorrencia-app.test.cjs`: ambos formulários contra rejeição concorrente já no servidor, pré-checagem de meia-noite e edição sem mudança de ocupação.
- `RW_PG_TEST_LOOPBACK=1 RW_PG_TEST_PORT=55439 node tests/agenda-concorrencia-native.test.mjs` com o driver de desenvolvimento `pg`, PostgreSQL descartável em 127.0.0.1 e banco NOVO vazio `agenda_concurrency_test`. Alternativa: `RW_PG_TEST_SOCKET=/tmp/rwdent-...` para socket local. O teste confirma servidor local e banco alvo vazio antes de criar qualquer tabela. Verifica espera real entre duas conexões, conflito após commit, sucesso após rollback/cancelamento, remarcação e escopos independentes, sem Supabase ou credencial real.
