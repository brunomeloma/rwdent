# Auditoria geral — RWDent

A base da revisão é `072b4b2547a6fc91bf256636decf16601d6747e1` (candidato integrado da evolução geral). O objetivo é não confundir abrir uma tela com testar uma operação. Este inventário distingue **interface/controle inspecionado**, **ação exercitada com dados fictícios**, **problema encontrado/corrigido** e **dependência real pendente**. Nenhum prontuário real, preço, estoque, pagamento, credencial ou publicação foi alterado.

## Cobertura por área

| Área e locais | Ações concretas inspecionadas/testadas | Achados tratados |
|---|---|---|
| Páginas públicas: login, landing, comercial, Rhaiza, termos, privacidade, TV, anamnese por link, admin independente | Render desktop/iPhone, links estáticos e controles, entrada com conta fictícia, invalidade de contexto, inspecionar rotas | Sem promessa de serviços externos ativos; páginas e links carregaram em ambiente fechado |
| Início, navegação, calendário e agenda do dia | Dia, semana, mês, filtros, botões agendar, editar/remarcar, confirmar, cancelar, horários, resumo, comercial, status | Sobreposição de horários, cancelado bloqueando vaga, erro de leitura, confirmação sem retorno; remarcação de verdade |
| Lista de espera, captação e retornos | Buscar, adicionar, mudar estado, preparar contato, confirmar registro, encaminhar para a agenda | Não declarar mensagem enviada ao apenas abrir rascunho; contato explícito |
| Pacientes, dados e ficha | Buscar, abrir, editar, arquivar/restaurar, data inválida, paciente/troca de ficha | Escopo, retorno confirmado, clique duplo |
| Anamnese, histórico, atendimento/evolução | Dados, profissional, questionário, salvar, registrar histórico sem reescrever odontograma, duas assinaturas, reabertura | Eliminação de sobrescrita de marcas e proteção de atendimento assinado; edição de anamnese assinada bloqueada |
| Odontograma anatômico | 32 permanentes/20 decíduos, faces/raízes/pontos oclusais, quadrante, detalhe, histórico separado de orçamento, plano e preço exato | Mantém desenho e registro; não cobrar automaticamente, nem puxar marcações antigas; seleção financeira exata |
| Odontograma antigo oculto | Inventário do painel legado, leitura, handlers ocultos e rotas | Escrita antiga em dentes/atendimentos desativada, sem mover histórico; navegação encaminha para ficha |
| Plano, orçamento na ficha, realizados e financeiro do paciente | Selecionar procedimento, aprovação, recebimento, finalização integral/parcial, vencimento, remover pagamento, duplicidade, falha de gravação | Escopo, rejeição de estado ambíguo, fallback explícito, restauração de memória em erro e preservação de vínculos |
| Vendas, venda rápida, aparelhos, clareamento e alinhador | Catálogo, taxa, desconto, parcelas, pagamento, estoque, baixa/devolução, cancelamento e metadados | Valor manual fixo preservado; evitar estoque fictício em cancelamento legado; edição de metadados não recalcula venda |
| Financeiro e saldos | Período, todo histórico, estimativas de custo/taxa/resultado, saldo a receber | Datas de filtro; diferença entre estimado e registrado; sem novo cálculo de preço salvo |
| Materiais, procedimentos e insumos | Criar/editar, filtro/busca, ordenação, inativar, arquivar/restaurar, entrada de quantidade, receita vazia, confirmação de recálculo, impressão simulada | Negativos/quantidade fracionária inválida, receita vazia reintroduzida, seleção de arquivado, blur reentrante |
| Estoque, restauração JSON, nota fiscal | Editar saldo, caixas/unidades, prévia, confirmação, falha, seleção, arquivo em lote, restauração limitada, kit 3+3 | Não substituir saldos ausentes, validação, revisão concorrente; duas caixas de 3+3 → 6+6 no teste |
| Ajuda IA | Pendências locais, navegação, aviso e confirmação para pergunta geral sem contexto; nota fictícia | Sem ações automáticas ou envio de dados clínicos pelo modo local; sem ferramentas de gravação no chat |
| Termos e assinaturas | Modal, desenho vazio, assinaturas separadas, profissional/CRO, responsável legal, caso específico, texto/data congelados, PDF da versão fictícia | Antes: modal invisível, sobrescrita de primeira assinatura e data atual em documento antigo; preservação de versões, revisão pequena e gatilhos candidatos |
| Galeria e prontuário integrado | Arquivo, categorias, navegação, troca de paciente, foto/radiografia por metadados, filtros e falha parcial | Não enviar imagem clínica à classificação externa sem autorização, não reutilizar resultado de ficha anterior |
| Configurações, marca, profissão e equipe | Nome, cor, prévia/cancelar, logo, vínculo individual, leitura de profissional, permissões | Marca sem regravar financeiro, equipe sem bloquear dados de outra clínica, escopo de profissionais |
| Admin, aprovação, teste, Pix e revogação | Gate, estado, retorno confirmado, prazo, não excluir definitivamente, reset de demo | Exclusão irreversível desativada; não reduzir prazo já concedido nem presumir cancelamento de cobrança |
| Integrações e infraestrutura | 12 APIs inventariadas, pagamento/renovação/webhook mock, autenticação, RLS/Storage candidatos, PWA opt-in/idle, headers e arquivos de operação | HMAC/conciliation/idempotência, endpoints perigosos bloqueados, arquivos de teste fora de publicação, isolamento sintético |

## O que os testes não comprovam

- Cada ação de terceiros e todas as combinações de estados, rede, usuário e dados reais não foram executadas. Controles repetidos foram inventariados; testes de domínio cobrem caminhos típicos e casos de falha. Nenhum teste no original usou um paciente real.
- Necessário validar em um **ambiente de teste isolado com schema Supabase compatível**, não no banco de produção: RLS, Storage, anamnese pública, Auth/SMTP, migrar as revisões/gatilhos de assinatura, migrações de cobrança, RPC, atomicidade entre tabelas e concorrência de operações financeiras legadas. O SQL candidato protege marcas anteriores de alteração/remoção via gatilho, mas não certifica identidade, carimbo ou arquivo imutável.
- A assinatura manuscrita no aparelho não se torna assinatura qualificada ICP-Brasil automaticamente. Termos exigem revisão clínica e jurídica, específicos para cada caso conforme [orientações CFO](https://website.cfo.org.br/modelos-de-prontuarios/).
- Mercado Pago somente no sandbox com credenciais de teste, Pix confirmado manualmente por responsável, OCR real (sem dados sensíveis), impressão física e notificações em iPhone instalado/permitido ainda precisam de validação. Recibos legados e exportações não exercitadas integralmente devem ser revisados antes de comercialização; não declarar todo recibo juridicamente válido.
- Não publicar a versão nova sem revisão do schema e testes de integração isolados. A checagem de publicação visual já planejada é distinta. Fazer uma única liberação agrupada após aprovação de critérios; nada de deploy repetido de testes.

## Repetir o teste em futuras mudanças

`tests/build-local-fixture.py` gera uma cópia fictícia sem chamadas externas. Executar os testes Node, os três testes PostgreSQL/PGlite em base sintética e os testes Playwright de cada fluxo. O script `tests/full-control-inventory.test.py` registra as telas e controles visíveis, referências inline conhecidas, erros de JS e largura. O `tests/public-pages-audit-ui.test.py` verifica as páginas independentes com rede bloqueada. Não confundir contagem de controles com número de cliques de ação.

Relatórios detalhados de agenda, financeiro, acesso/cobrança, IA fiscal e assinaturas estão ao lado deste documento. Todos os novos testes e docs são excluídos da disponibilização pública.

## Resultado da rodada integrada

- 10 arquivos HTML inventariados: 583 elementos estáticos (botões, links, campos, seletores, áreas de texto e formulário) e 377 atributos de evento. Nenhum ID estático duplicado.
- 35 estados de tela, incluindo o odontograma legado somente leitura, em 1440×1000 e 390×844: 70 estados, 5.458 instâncias de controles visíveis (menus repetidos contam novamente), 225 nomes encontrados em referências inline. Nenhum erro de JS, referência direta detectada faltando, erro sintático de handler, ID duplicado ou rolagem horizontal do documento nas visões medidas. Nenhum botão/link ativo encontrado sem rótulo ou com altura inferior a 30 px nas visões móveis medidas; controles de face legados foram desativados. A tela do aparelho real não foi usada.
- Nove páginas independentes também abriram nos dois tamanhos, sem erro de JS ou overflow, com o backend/fetch substituído ou bloqueado. Isso não confirma login, formulários/token ou operações reais.
- 66 testes Node aprovados, três conjuntos de teste PostgreSQL/PGlite aprovados, 14 scripts Playwright da rodada integrada aprovados. Repetimos o inventário e testes de proteção do legado depois de desativar a escrita da tela antiga.
- Comparadas 21 rotinas originais de cálculo, persistência financeira, estoque e odontograma, permanecem textualmente iguais. O que mudou foram verificações, validações, tratamento de erro, escopo e interface. Dados dos testes são totalmente fictícios.
