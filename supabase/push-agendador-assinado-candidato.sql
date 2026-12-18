-- CANDIDATO — não executar em produção sem validação isolada.
-- Pré-requisitos: pg_net, pg_cron, pgcrypto em extensions e Supabase Vault;
-- criar no Vault valores próprios para cada ambiente: rwdent_lembretes_url
-- (URL HTTPS exata do endpoint de teste, sem query), e rwdent_lembretes_chave
-- (valor aleatório isolado, igual à variável LEMBRETES_SECRET da API de teste).
-- O texto do cron e a fila pg_net não recebem a chave, somente o HMAC transitório.
-- Caso seja uma base restaurada, desativar as tarefas antigas ANTES de qualquer
-- chamada e validar o destino. Nunca copiar credenciais da clínica real.
begin;
create schema if not exists rwdent_guard;
revoke all on schema rwdent_guard from public;
create or replace function rwdent_guard.agendar_lembretes()
returns bigint language plpgsql security invoker set search_path='' as $$
declare v_url text; v_key text; v_ts text;
begin
  select decrypted_secret into strict v_url from vault.decrypted_secrets where name='rwdent_lembretes_url';
  select decrypted_secret into strict v_key from vault.decrypted_secrets where name='rwdent_lembretes_chave';
  if v_url !~ '^https://[A-Za-z0-9.-]+/api/enviar-lembretes$' or length(v_key)<24 then
    raise exception 'Configuração de lembretes inválida';
  end if;
  v_ts:=floor(extract(epoch from now()))::bigint::text;
  return net.http_post(url:=v_url,body:='{}'::jsonb,headers:=jsonb_build_object(
    'Content-Type','application/json',
    'x-rwdent-cron-ts',v_ts,
    'x-rwdent-cron-signature',encode(extensions.hmac('rwdent:enviar-lembretes:v1:'||v_ts,v_key,'sha256'),'hex')
  ),timeout_milliseconds:=18000);
end $$;
revoke all on function rwdent_guard.agendar_lembretes() from public, anon, authenticated;
commit;

-- Somente após confirmar ambos os lados no ambiente isolado, na janela de corte:
-- SELECT cron.unschedule('rwdent-lembretes')
-- WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname='rwdent-lembretes');
-- SELECT cron.schedule('rwdent-lembretes','* * * * *','SELECT rwdent_guard.agendar_lembretes()');
