# Painel de chamadas RWDent · componente candidato

- `painel-tv.html` funciona como demonstração fictícia, sem conta ou banco.
- A operação real exige Supabase **de homologação** e autorização para a migração em `docs/painel-tv-staging.sql`. A migração não foi aplicada; não aplicar no projeto de produção por engano. Testar as políticas com duas clínicas antes de aprovar.
- Em homologação, preencher `painel-tv-config.js` com URL/key pública do projeto de teste. Nunca usar senha de clínica ou chave service role/admin. O cliente da equipe deve apontar ao mesmo ambiente. A política CSP do host precisa permitir somente esse domínio de teste.
- Incluir `<script src="painel-tv-controle.js?v=1"></script>` antes de `app.js`; no app autenticado abrir com `window.rwdentPainelTV.open({client:_sb,clinicaId})`. Para abrir a partir de um atendimento existente, passar `primeiroNome` (na equipe, o botão só o usa após escolha explícita). Fechar no logout com `window.rwdentPainelTV?.close()`. Nenhum callback altera agendamento, prontuário ou estoque.
- Titular gera **uma chave por clínica**, válida por oito horas, que deve ser digitada ou colada na TV (nunca URL). Rotacionar revoga a anterior. TV consegue consultar exclusivamente a chamada mais recente daquela clínica; não recebe sessão do dentista, fila ou dados clínicos. Tela cheia e som dependem do navegador da TV; som exige toque inicial. Equipe vinculada pode operar a fila, mas não gerar/revogar chave.
- Usar só a senha por padrão. Primeiro nome é opcional, sem sobrenome, atendimento ou procedimento. A chamada sai da tela após 2 minutos, pode ser repetida ou limpa, e nomes não devem ser usados sem avaliar privacidade e a rotina da clínica. O estado não é um histórico de atendimentos. Validar retenção de fila/política de limpeza no ambiente de homologação antes de liberar nomes.
- Fila e chamada sincronizam via consulta a cada três segundos. A posição, números e chamadas não são sincronizados com atendimento realizado ou financeiro; são apenas uma fila operacional.
- Homologação manual: parear a TV, adicionar sem nome, chamar/repetir/limpar, confirmar sala vazia em outra clínica, revogar e verificar TV desconectada, simular rede offline, validar tela cheia e som no aparelho.

## Teste automatizado local (PostgreSQL real)

Crie previamente um banco local, descartável e vazio com nome começando por `rwdent_tv_test_`. Use somente uma instância sintética em `127.0.0.1`, sem credenciais ou túneis do Supabase gerenciado. O runner rejeita tabelas preexistentes. A conta local deve conseguir criar as roles fictícias e tabelas.

Com Node.js e `pg` 8.x disponível:
```sh
PGDATABASE=rwdent_tv_test_suite PGPORT=5432 PGUSER=postgres node tests/painel-tv-postgres.cjs
```

Com `psql` local, alternativa: `PGDATABASE=rwdent_tv_test_suite PGPORT=5432 PGUSER=postgres bash tests/painel-tv-postgres.sh`. Rode somente um runner por banco descartável; use outro banco vazio para repetir. A suíte valida isolamento, acesso direto negado, resposta sem campos clínicos, expiração/revogação, repetição, limpeza, FIFO e 12 chamadas concorrentes sem duplicar senhas.
