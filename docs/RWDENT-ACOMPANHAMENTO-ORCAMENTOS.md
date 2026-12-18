# Acompanhamento de orçamentos
Em **Vendas e Orçamentos**, a clínica vê propostas em aberto, vencidas, próximas do vencimento, convertidas e canceladas. A busca usa nome ou número da proposta. A lista ordena primeiro propostas vencidas e próximas do vencimento.

O período é o da criação da proposta, usando os seletores existentes de Vendas. A conversão é a proporção de propostas identificáveis daquele período que estão finalizadas. Orçamentos abertos legados entram como abertos, mas vendas finalizadas/canceladas sem origem ou de venda direta não são presumidas como conversões. O painel não calcula saldo nem receita; exibe apenas o total individual já registrado. Uma consulta futura não comprova contato ou confirmação da proposta.

Os botões levam à linha original de venda, à aba Orçamentos da ficha vinculada ou ao formulário existente de agenda. Preparar agendamento não salva nem envia confirmação. Registros sem vínculo por ID não são vinculados por nome pelo painel. Nenhuma anotação de atendimento ou mensagem é persistida. Nenhuma alteração de preços/insumos/estoque, chamada externa, credencial ou deploy. O complemento isolado permite etapa administrativa e data de retorno compartilhadas pela equipe, sem texto livre nem disparo automático. Exige a migration aditiva orcamento-acompanhamento-candidato.sql depois do isolamento da clínica. Registra separadamente a data de atualização e número da revisão; conflitos exigem reabrir. Sem migration, somente o acompanhamento compartilhado fica indisponível, e o painel de leitura funciona normalmente.

## Validação local
- `node --test tests/budget-pipeline.test.cjs`
- Crie a fixture isolada com `python3 tests/build-local-fixture.py /tmp/rw-budget-fixture`. Execute `RWDENT_ODONTO_FIXTURE_ROOT=/tmp/rw-budget-fixture CHROMIUM_PATH=/tmp/chromium python3 tests/budget-pipeline-ui.test.py`.
