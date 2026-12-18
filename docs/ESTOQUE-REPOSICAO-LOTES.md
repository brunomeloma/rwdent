# Estoque: reposição, lotes e validade

Abra **Reposição e validade** em Estoque. A previsão lê as baixas registradas em vendas finalizadas com data real, sem recalcular consumos, preços ou receitas. Não usa venda cancelada, orçamento, histórico incompleto ou duplicado. Com pelo menos três dias de saída por material, mostra cobertura estimada na janela de 30, 60 ou 90 dias; os alertas também usam mínimo e ponto de compra já cadastrados. A cobertura não considera lotes vencidos nem pedidos em trânsito. Confirme fisicamente antes de comprar.

Lotes guardam material, código e validade. Cadastro, edição e arquivamento não alteram saldo ou compras. Alertas locais distinguem vencido, vence hoje e vence em até 30 dias. Não há envio de notificações ou associação automática com notas. A interface exibe a alteração só mediante resposta confirmada do servidor e bloqueia novas escritas em resultado incerto até reler a lista.

- `supabase/estoque-lotes-candidato.sql`: depende de `isolamento-clinica-candidato.sql`. Tabela aditiva com RLS do escopo ativo, validação do catálogo do tenant, revisão e arquivamento; nenhuma migração no ambiente principal. Valide PostgREST, funções e grants com schema descartável antes de disponibilizar.
- Se a tabela ou as permissões não estiverem prontas, o cadastro fica indisponível sem simular gravação; a previsão permanece consultiva.
- `node --test tests/stock-forecast.test.cjs`; `node tests/stock-lots-rls.test.mjs` (PGlite instalado). A UI é exercitada via fixture isolada após gerar com `tests/build-local-fixture.py`, usando `CHROMIUM_PATH=… RWDENT_ODONTO_FIXTURE_ROOT=… python3 tests/stock-forecast-ui.test.py`.
