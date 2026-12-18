-- CANDIDATO: somente cópia descartável antes de promover com o webhook.
begin;
-- Desativação de exclusão direta para clientes, inclusive painel legado.
revoke delete on public.clinicas from public, anon, authenticated;
drop policy if exists rw_guard_sem_exclusao_cliente on public.clinicas;
create policy rw_guard_sem_exclusao_cliente on public.clinicas as restrictive for delete to anon, authenticated using (false);
create table if not exists public.rwdent_eventos_assinatura (
  tipo text not null check (tipo in ('trial','payment')),
  evento text not null,
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  assinatura text not null,
  confirmado_em timestamptz not null,
  primary key(tipo,evento)
);
alter table public.rwdent_eventos_assinatura enable row level security;
revoke all on public.rwdent_eventos_assinatura from public, anon, authenticated;
grant select,insert on public.rwdent_eventos_assinatura to service_role;
create or replace function public.rwdent_aplicar_evento_assinatura(
  p_clinica uuid,p_assinatura text,p_tipo text,p_evento text,p_inicio timestamptz
) returns text language plpgsql security invoker set search_path = '' as $$
declare c record; d timestamptz; n int; v_status text; v_expira timestamptz;
begin
  if p_inicio is null or p_inicio>now()+interval '5 minutes' or p_tipo not in ('payment','trial')
     or p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,100}$' then
    return 'fora_escopo';
  end if;
  select id,status,expira_em,mp_subscription_id,mp_trial_dias into c
  from public.clinicas where id=p_clinica for update;
  if not found or c.status is null or c.status not in ('pendente','aprovado')
     or p_assinatura is null or c.mp_subscription_id is distinct from p_assinatura then
    return 'fora_escopo';
  end if;
  -- Um titular já aprovado sem vencimento tem acesso permanente. Não
  -- transforme seu registro legado em uma assinatura com vencimento.
  if c.status='aprovado' and c.expira_em is null then return 'fora_escopo'; end if;
  if p_tipo='trial' and (c.mp_trial_dias is distinct from 3 or p_evento is distinct from p_assinatura) then
    return 'nao_trial';
  end if;
  d:=p_inicio+case when p_tipo='trial' then interval '3 days' else interval '31 days' end;
  if d <= now() then return 'fora_escopo'; end if;
  insert into public.rwdent_eventos_assinatura(tipo,evento,clinica_id,assinatura,confirmado_em)
    values(p_tipo,p_evento,p_clinica,p_assinatura,p_inicio) on conflict do nothing;
  get diagnostics n = row_count;
  if n=0 then return 'duplicado'; end if;
  update public.clinicas
    set status='aprovado',
        expira_em=greatest(expira_em,d),
        mp_trial_dias=case when p_tipo='payment' then null else mp_trial_dias end
    where id=p_clinica
    returning status,expira_em into v_status,v_expira;
  if v_status is distinct from 'aprovado' or v_expira is distinct from greatest(c.expira_em,d) then
    raise exception 'Não foi possível confirmar o acesso da clínica'; -- desfaz inclusive o recibo
  end if;
  return 'aplicado';
end $$;
revoke all on function public.rwdent_aplicar_evento_assinatura(uuid,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rwdent_aplicar_evento_assinatura(uuid,text,text,text,timestamptz) to service_role;
commit;
