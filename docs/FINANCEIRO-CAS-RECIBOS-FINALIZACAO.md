# Concorrência financeira, fechamento e recibos

**Candidato, não aplicado a banco real.** A revisão `financeiro_config.updated_at` acompanha a linha e a identidade carregadas. Cada escrita normal inclui clínica, ID e revisão no filtro de `UPDATE`; alterações esperadas depois de um lock não são rebaseadas em revisão mais nova. O payload só contém as colunas realmente editadas e o novo marcador. Resposta perdida, recusa ou concorrência invalidam a cópia local e exigem reabrir o financeiro e consultar o registro confirmado. Não há retry automático. Um registro legado com revisão explicitamente nula só pode ser adquirido com filtro `IS NULL`; duplicatas, versão inválida e remoção inesperada bloqueiam antes de repor dados.

A inicialização pela interface usa `ON CONFLICT (clinica_id) DO NOTHING` sob chave única. O SQL candidato aborta se já houver duplicatas de clínicas vinculadas, sem apagar ou mesclar registros. A chave não faz registros nulos serem tratados como clínicas válidas. Uma sessão antiga anterior a esta versão ainda pode gravar pela rota antiga; assegure a atualização das sessões e valide RLS antes de produção.

A integração nota fiscal / restauração de estoque usa o mesmo lock local e revisão. A NF/restore atualiza só quantidades, não valores. O avanço da revisão local inteira só ocorre se o snapshot antigo inteiro corresponder ao que a aba já carregou. Se uma gravação parcial já ocorreu mas a aba estiver atrasada, o estoque no banco continua válido; a aba é invalidada em vez de autorizar reenvio de vendas ou preços antigos.

**Fechamento pela ficha.** `rwdent_fin_finalizar_itens` roda como invocador autenticado sob RLS, compara revisão e paciente, verifica o delta da venda em relação ao orçamento original, valor unitário, taxa/desconto informados, plano e baixa de materiais registrados, e grava caixa/estoque, status de plano e atendimento na mesma transação. A API não pode substituir outras vendas nem escrever colunas de catálogo. Sem RPC/versão compatível, a ficha recusa finalizar sem marcar atendimento ou descontar estoque; fechamento integral pela lista de Vendas continua separado. Rejeição após submit ou resposta perdida exige conferir antes de repetir; não há garantia automática de deduplicação de recusa de rede para uma decisão futura do usuário.

**Recibos.** Valores unitários saem de `precoUnit` salvo ou do campo histórico `preco` se existir. A venda total é diferente do que o extrato registra como recebido. Em venda antiga sem extrato o recibo geral vira resumo, sem presumir que foi quitada. Meios de pagamento e parcelas vêm dos registros, sem compensação, taxa ou repasse inventado. O PDF de pagamento individual usa o pagamento e o saldo confirmado de seu extrato, no paciente correto.

## Verificação

- `node --test tests/finance-concurrency.test.cjs`: duas sessões, revisão antiga, resposta perdida, lock com múltiplas esperas, NF, rev. nula, inicialização única e recibo.
- `node --test tests/clinic-finance-actions-audit.test.cjs`: oito testes da auditoria local, incluindo recusa/retry da RPC e invariantes do orçamento/estoque.
- `RWDENT_PG_DRIVER=/caminho/pg RWDENT_PG_PORT=55439 node --test tests/finance-concurrency.pg.test.cjs`: cria e remove apenas uma base sintética em 127.0.0.1 com esquema e RLS de teste; duas transações concorrentes, rollback de atendimento, alteração proibida, cruzamento de clínica e legado nulo.
- SQL nunca aplicado a produção por este trabalho. Adequação de PostgREST/RLS real, operadores simultâneos do processo antigo e estornos de adquirente não cobertos por estes testes.
