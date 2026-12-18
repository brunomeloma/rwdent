# RWDent — lembretes no iPhone e teste do próprio aparelho

## O que foi confirmado de forma isolada

- O iPhone precisa de iOS 16.4 ou posterior e abrir o RWDent pelo ícone da Tela de Início. Antes do toque em **Ativar**, o app prepara o service worker e busca a **chave pública** do backend. A inscrição é iniciada no próprio toque, antes de esperar rede. Se o aparelho ainda estava preparando, a tela pede um segundo toque. Não se pede autorização ou inscrição nova em segundo plano no login.
- O servidor confere que a chave VAPID pública da inscrição corresponde à privada usada pelo serviço e **não envia a chave privada**. Um erro de configuração não aparece como ativação bem-sucedida.
- **Enviar notificação de teste** usa somente a inscrição do aparelho, lida do navegador e comparada com registro da mesma conta/clínica no servidor. O destino e as chaves a usar saem do registro verificado, nunca de uma URL arbitrária do corpo. Máximo de um pedido por conta a cada 60 segundos em todas as instâncias. Sem nome, telefone, horário ou dados clínicos. **Desativar neste aparelho** limpa a preferência e tenta desvincular a inscrição; em falha informa que não pôde confirmar a desvinculação.
- O service worker usa títulos e textos fixos. Teste e lembrete de agenda têm tags diferentes. Toque no alerta abre o app; não pula sessão, login ou permissões. Não foi acrescentado cache.
- 4 testes locais novos, 12 de inatividade/opt-in e 6 de cron/assinatura passaram; reserva no PostgreSQL em memória também passou. Foi construído um envelope Web Push com chave VAPID sintética, verificada a assinatura e decifrado o corpo **localmente, sem rede**. Isso não prova entrega no iPhone físico nem resposta da Apple.

## Antes de liberar (somente ambiente isolado previamente validado)

1. Verificar o agendador HMAC e a migração de lembretes descritos em `docs/VALIDACAO-SERVICOS-EXTERNOS.md`; não aceitar segredo na URL.
2. Aplicar `supabase/push-teste-dispositivo-candidato.sql` somente na cópia isolada antes de disponibilizar o botão. Sem a reserva, a API recusa o teste antes de abrir rede. A migração não altera consultas, assinaturas ou lembretes existentes.
3. Usar VAPID próprio de teste e mesma dupla de chaves no backend de inscrição/envio. Não copiar endpoints, dados clínicos ou chaves privadas de produção. Testar somente um dispositivo dedicado/consentido. Uma aprovação do provedor significa **aceito para envio**, não entregue.
4. No merge, manter manifesto e ícones disponíveis em sessão/autenticação e o worker no caminho `/sw.js`, com HTTPS. Não fazer múltiplos deployments só para verificar.

## Checklist curto para Bruno, depois da publicação aprovada

1. No iPhone, abra o RWDent no Safari. Toque em **Compartilhar → Adicionar à Tela de Início** e abra pelo ícone instalado.
2. No app, faça login e abra **Configurações → Lembretes de consulta → Ativar**. Toque em **Permitir**. Se aparecer “Preparando”, espere e toque em Ativar novamente. Se o iPhone já tinha negado, confira **Ajustes → Notificações → RWDent**.
3. Quando aparecer “Ativado neste aparelho”, toque em **Enviar notificação de teste**. Volte à Tela de Início ou bloqueie o aparelho e confira o aviso “Teste de notificação deste aparelho.” Ao tocar, ele deve abrir o RWDent. Se não aparecer, verifique o modo Foco e a permissão antes de tentar de novo; aguarde 60 segundos.
4. Para checar o lembrete de agenda depois do teste, usar só uma consulta fictícia na conta isolada e só o iPhone de teste com opt-in. **Sair** ou **Desativar neste aparelho** deve interromper os lembretes nesse aparelho. Não usar agenda/dados de pacientes no teste.

## Reprodução local

- `node --test tests/push-ios-local.test.cjs tests/push-backend.test.cjs tests/push-inactivity.test.cjs` (rede fechada).
- `node tests/push-teste-dispositivo.test.mjs` com PGlite apenas na área descartável.
- `node tests/push-envelope.test.mjs` com `web-push` instalado localmente; não chama `sendNotification`.

Referências: [Web Push no iOS — WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) e [envio Web Push — Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers).
