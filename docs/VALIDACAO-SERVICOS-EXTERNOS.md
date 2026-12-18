# Validação externa: cobrança, lembretes e ficha pública

**Apenas candidato isolado.** Nenhuma credencial real foi lida, alterada ou exibida; nenhuma chamada saiu para provedor de pagamento ou push. Nada foi enviado à conta de alguém ou instalado em projeto real.

## Mercado Pago

- Neste contexto não havia credencial identificada como sandbox/teste nem conector Mercado Pago que fornecesse ambiente explicitamente de teste. Não se consultou variável de produção para tentar descobrir.
- `node --test tests/assinatura-segura.test.cjs`: sete cenários com provedor fake e SQL/service mocks; checkout concorrente, ausência de confirmação, assinatura HMAC, valor inválido, associação à assinatura, cancelamento prévio e controle administrativo. `tests/assinatura-eventos.test.mjs` verifica o recebimento/idempotência no PostgreSQL em memória.
- **Ainda precisa:** executar com aplicação e conta vendedora de teste, URLs isoladas e notificações assinadas configuradas nos tópicos corretos. Não inserir cartão/PIX real. Validar especialmente autorização com/sem teste, renovação cancelada, pagamento recorrente, webhook repetido e falha transitória. Não liberar cobranças reais até que o resultado de ponta a ponta esteja claro.

## Push e agendamento

- `node --test tests/push-backend.test.cjs tests/push-inactivity.test.cjs`: backend e navegador simulado. Valida opt-in por sessão, vinculação a uma única clínica, revogação, endpoint morto, não mover endpoint entre contas, duas execuções concorrentes, atraso transitório e corpo genérico. Consulta cancelada, faltou, já compareceu ou remarcada não recebe aviso. Horário local São Paulo e virada de dia incluídos; feriados e outros fusos não são automaticamente inferidos.
- A API candidata não aceita mais `?secret=`. O contrato padrão é cabeçalho de timestamp + HMAC temporário, sem a chave no HTTP, validado em até 120 segundos. O agendador candidato usa Vault/pg_net e só recebe o destino escolhido do ambiente. **As linhas de schedule estão comentadas:** aplicar definição no projeto isolado não agenda nem dispara chamadas. O `x-cron-secret` antigo só é aceito com `RWDENT_CRON_ALLOW_LEGACY_HEADER=1` numa transição explícita; não habilitar permanentemente.
- **Corte bloqueado até validar isolado:** app e agendador candidatos juntos, destino que nunca aponta para produção, segredos de um ambiente não reutilizados, rotação após remover URL anterior dos jobs. Cópias restauradas devem ter os jobs antigos desligados **antes** de sair da rede isolada. Testar com dispositivo de teste consentido se houver; o SW usa mensagem genérica e não foi alterado. Mock não comprova o recebimento físico no iPhone.
- Limitação: o cron reserva por consulta, não por dispositivo. Se algum aparelho recebe e outro falha transitoriamente, não reenvia para evitar duplicar no bem-sucedido. Revogação é reavaliada a cada execução, não cancela notificação já entregue. Endpoint morto é removido só se identidade, endpoint e chaves ainda correspondem.

## Anamnese pública

- Nominalmente não é portal clínico: RPC v2 expõe só o nome da clínica. Não devolve IDs, nomes, fichas, respostas ou assinaturas do paciente no endpoint público.
- O token é aleatório, de uso único e com no máximo sete dias; consumido na mesma transação do envio. Vínculo clínica/paciente, cadastro ativo e revisão do documento são validados. Documento já assinado ou alterado desde a emissão do link é preservado; solicite link novo para uma anamnese elegível ou registre revisão na clínica. Na atualização autorizada, preserva campos não enviados e só aceita chaves de formulário conhecidas. O SQL candidato não modifica fichas nem tokens existentes à instalação.
- Requer `supabase/assinaturas-revisao-candidato.sql` e RLS isolado antes de `supabase/anamnese-publica-candidato.sql`. Valide autenticação da equipe, grants existentes, restrições FK/unique e tipos de colunas do projeto isolado. Subir `anamnese.html` e RPCs v2 no mesmo corte: o SQL revoga funções antigas de todos os clientes, o HTML não faz fallback inseguro. Links pendentes antigos continuam quando íntegros e sem outra revisão; formulários já preenchidos/assinados não são expostos.
- A página remove o token da URL logo na entrada e configura `no-referrer`/`no-store`. Aceita links antigos `?token=` e novos por fragmento `#token=`; **preferir o fragmento** ao gerar novos links para não encaminhar token no pedido inicial ao servidor. Nunca colocar token em logs.
- `node tests/anamnese-publica.test.mjs` (PGlite isolado) cobre dados mínimos, duplo envio, token vencido, paciente/clínica incorretos, assinatura preexistente, duas revisões, formato de resposta e revogação do RPC legado.

Fontes: [Webhook de assinaturas Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/subscription-notifications), [cron assinado e cópias no Supabase](https://supabase.com/kb/troubleshooting/how-to-stop-pg_cron-jobs-from-running-on-a-restored-project-or-branch), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
