# RWDent — evolução geral para clínicas (candidato isolado)

Base: c8f99baa5a7ca25b29042c6cc5f5ab422cec5ba7 (odontograma anatômico, registro clínico e orçamento separados). Este candidato não move a branch de produção e não executa nenhuma migração. As cinco áreas:

- **Prontuário:** linha do tempo filtrável do paciente, eventos clínicos, tratamentos, agendamentos, fotos/radiografias (referências privadas e metadados), plano, orçamento e pagamentos. Não cria dados clínicos nem expõe links de arquivos na linha do tempo.
- **Financeiro:** leitura de vendas e despesas registradas, estimativa de resultado por procedimento e de taxas com a tabela atual, saldos por vencimento cadastrado. Separação explícita entre registros e estimativas; sem cálculo contábil ou conciliação inventada. Corrigido o filtro Todo o histórico na tela financeira e de vendas.
- **Agenda:** acompanhamento de confirmações de hoje/amanhã e de pacientes com orçamento aberto (titular), rascunhos mínimos de WhatsApp revisados pela equipe. Sem envio automático ou inclusão de dados clínicos na mensagem.
- **Marca/equipe:** nome, logo e cor independentes do financeiro, prévia reversível, permissões individuais de edição de profissionais e revogação exclusiva do vínculo da clínica; SQL candidato de isolamento de registros e galeria, com bloqueio clínico de assinaturas vencidas. Sem alterar dados da clínica real.
- **Insumos/IA:** revisão de nota sem seleção automática, unidade comercial e embalagem explícitas, kit desmembrado em componentes, prévia de saldo + entrada, gravação condicionada à versão do estoque. Nenhuma alteração de preço/custo/catálogo ou vendas. Pendências locais; IA geral opt-in envia somente a pergunta, sem ferramentas de gravação.

## Validação e preservação
- Testes Node e UI em fixture local, preços manuais e estoque fictícios, sem rede externa. As rotinas de cálculo, preço, baixa/devolução de estoque, taxa e vínculo de odontograma base permanecem textualmente iguais. Os testes verificam que as novas consultas não alteram os snapshots de estoque, materiais, receitas, procedimentos e taxas.
- O SQL foi exercitado duas vezes em PostgreSQL sintético/PGlite, testando duas clínicas, isolamento de dados e galeria, papéis, perfis ambíguos, vencimento, revogação e valores existentes.
- A importação fiscal usa um mock de duas caixas de kit 3+3: seis unidades de consultório e seis caseiras. Sem reconhecimento fiscal persistente contra reimportação da mesma nota em outra sessão, sem garantia de OCR para toda nota real.

## Antes de publicar em produção
1. Uma cópia descartável do schema Supabase real, sem prontuários ou dados pessoais. Confirmar inventário das políticas, grants, RPCs e storage, testar titular/equipe de duas clínicas reais de teste, titular vencido, links públicos de anamnese, acesso e revogação de imagens, rotas de assinatura/pagamento e APIs com service role. Aplicar o SQL candidato apenas na cópia, revisar advisors e rollback.
2. Testar OCR de nota fictícia com o provedor configurado (sem pacientes), autenticação e limites, e a entrada por unidade/kit, concorrência com outra sessão. Testar também notificações reais em PWA iPhone instalado e permitido.
3. Confirmar regressões com a versão de produção e backup de schema/dados. Só depois considerar uma única publicação agrupada, nunca deploy de cada teste. Nenhuma migração/alteração no Supabase real, atualização de branch ou publicação Vercel integra este candidato.
