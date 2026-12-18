# Assistente RWDent: candidata isolada

Base: produção 7bcb139dfdb2032643a9099102914cf3eb1dc360. Não promover automaticamente. A UI nova usa consultas de leitura e abre telas nativas apenas após validação explícita. Não executa operações de escrita do modelo, não altera preços, receitas, estoque, venda, agendamento ou cadastro. Orçamento é simulação; nunca grava automaticamente.

## Verificação
- node --test tests/ai-*.test.*: 23 testes (12 segurança/escopo, 4 cálculos e 7 fallback).
- Na branch de demonstração: tests/ai-demo-ui.test.py, execução isolada em Chromium desktop e três tamanhos móveis, orçamento por dentes 16/26 com taxa, leitura de estoque e preço, busca de paciente, aniversariantes, navegação confirmada/cancelada. Fixture não chama o provedor nem banco; dados financeiros iguais antes/depois.
- Validação de horário é leitura dos horários registrados, não promessa de vaga. Retornos atrasados precisam da tela de Resgate. Ditado é disponibilizado apenas quando reconhecimento local comprovado no navegador, com ativação voluntária; nenhum envio automático.

## Pré-requisitos para futura publicação
- Preview de API requer RWDENT_AI_TEST_SUPABASE_URL distinto da produção e igual a SUPABASE_URL. Nunca conectar preview ao banco da clínica real. A prévia de demonstração usa apenas dados fictícios.
- RWDENT_AI_PROPOSAL_SECRET aleatório, apenas servidor, mínimo 32 bytes; propostas expiram e são vinculadas à conta/clínica. A ação autorizada é somente navegação, não escrita. Não incluir segredo em arquivos, frontend ou logs.
- Verificar em projeto Supabase gerenciado isolado com titular e equipe ativa/inativa, incluindo rwdent_minha_clinica_v2. Confirmar permissões, limites, processamento de erros, privacidade de dados e política do provedor opcional. RWDENT_AI_GENERIC_GUIDES é opcional e desativado por padrão; não enviar registros, históricos/nomes ou texto livre de clínica aos provedores.
- A conta atual atingiu limite de projetos gratuitos. A cópia PostgreSQL local existe e os testes sintéticos passaram, mas não substituem homologação online. Não ligar backend real sem essa validação e autorização.
