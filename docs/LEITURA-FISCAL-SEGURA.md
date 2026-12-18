# Entrada de nota fiscal e consulta local
- A IA extrai linhas comerciais. Foto/PDF só é transmitido ao serviço OCR após confirmação. Em PDF pesquisável, envia-se apenas a seção da tabela quando detectada. Não enviar documentos de pacientes.
- Tudo começa desmarcado. Confirme material, unidade, número de embalagens e componentes. Duas caixas de promoção contendo três clareamentos de consultório e três caseiros por caixa propõem seis unidades de cada, nunca dois kits somados junto. Kit incerto pode ser desmembrado manualmente, sem adivinhar composição; cadastre materiais novos em Materiais antes de recebê-los.
- Confira saldo anterior + entrada = saldo final. Só o botão Confirmar entrada grava. A gravação afeta apenas estoque e a revisão temporal da configuração, não vendas, preços, custos, catálogo nem fórmulas. Mudança paralela do registro invalida a prévia. Em rede incerta, confira o saldo antes de tentar novamente.
- A ajuda do aplicativo calcula pendências a partir dos dados já presentes naquela sessão. Não transmite mensagens nem dados clínicos ao provedor de IA, e não opera vendas, financeiro, agenda ou estoque. Links levam para a tela nativa, onde a equipe decide. A API antiga do chat não executa ferramentas; não recebe o contexto automático do aplicativo atualizado.
- Teste isolado: `node --test tests/invoice-safe-receipt.test.cjs`. Valide autenticação, RLS, revisão da clínica e OCR com credenciais de homologação antes de publicar.

Para ajuda geral via IA, há ação separada que pede confirmação explícita e envia somente a pergunta digitada; nenhuma lista de pacientes, agenda, histórico de conversa ou catálogo é enviada automaticamente. O servidor valida clínica ativa e envia a pergunta sem ferramentas. A IA não pode gravar registros via chat.

## Recebimento atômico com proteção contra repetição

Candidato interno: aplicar primeiro `supabase/isolamento-clinica-candidato.sql` e
depois `supabase/nota-fiscal-atomica-candidato.sql` em homologação isolada.
Não exponha `rwdent_guard` no Data API. A RPC usa os privilégios e RLS do
usuário, autentica a clínica ativa e trava a configuração financeira. A
revisão `updated_at` deve ser a mesma da conferência; duas configurações ou
revisão ausente bloqueiam. A RPC valida materiais ativos, quantidade positiva
e saldo previsto; confirma as assinaturas e só modifica estoque e revisão em
uma transação. A sessão adota a nova revisão quando a base financeira local
corresponde. Sem RPC instalada não há fallback de gravação.

A clínica confirma uma entrada por nota. O navegador calcula SHA-256 sobre o
conjunto de arquivos (independente da ordem) e, para NF-e, também sobre a chave
de acesso de 44 dígitos validada localmente. Isso bloqueia reapresentação de
outro PDF/foto da mesma NF-e quando a mesma chave é conferida. A validação do
dígito não confirma autenticidade fiscal; referência:
[Manual de Orientação do Contribuinte, seção 2.2.6.2](https://www.nfe.fazenda.gov.br/Portal/exibirArquivo.aspx?AspxAutoDetectCookieSupport=1&conteudo=LrBx7WT9PuA%3D#page=19).
Se o documento não tiver chave, a proteção só reconhece o mesmo conjunto de
arquivos exatos. O estoque já importado antes desta mudança não tem assinatura
retroativa. Documentos não são incluídos no ledger: só SHA-256 escopado à
clínica + data. A chave, o texto, as imagens e o nome do arquivo não são
persistidos no ledger. A extração OCR continua separada com aviso de envio ao
serviço de IA; nenhuma validação faz chamada real ao provedor.

Verificação sintética: `tests/invoice-fingerprint.test.cjs`,
`tests/invoice-ledger.test.mjs` (PGlite), `tests/invoice-ledger-native.test.mjs`
(em PostgreSQL local descartável) e `tests/invoice-safe-receipt-ui.test.py`.
