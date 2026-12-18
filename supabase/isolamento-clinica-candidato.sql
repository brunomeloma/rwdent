-- CANDIDATO: aplique primeiro numa cópia descartável com o schema real.
-- Não atualiza linhas de clínica, pacientes, preços, vendas ou estoque.
-- Restritivas somam uma condição às regras EXISTENTES: nunca criam acesso.
begin;

create schema if not exists rwdent_guard;
revoke all on schema rwdent_guard from public;
grant usage on schema rwdent_guard to anon, authenticated;

alter table public.clinica_membros
  add column if not exists restringe_edicao_profissionais boolean not null default false;

-- Vínculos são administrados unicamente pela API autenticada do titular.
-- A equipe e o titular continuam lendo os vínculos permitidos pela RLS existente.
alter table public.clinica_membros enable row level security;
revoke insert, update, delete on public.clinica_membros from public, anon, authenticated;
drop policy if exists rw_guard_membros_gravacao_insert on public.clinica_membros;
create policy rw_guard_membros_gravacao_insert on public.clinica_membros as restrictive for insert to anon, authenticated with check (false);
drop policy if exists rw_guard_membros_gravacao_update on public.clinica_membros;
create policy rw_guard_membros_gravacao_update on public.clinica_membros as restrictive for update to anon, authenticated using (false) with check (false);
drop policy if exists rw_guard_membros_gravacao_delete on public.clinica_membros;
create policy rw_guard_membros_gravacao_delete on public.clinica_membros as restrictive for delete to anon, authenticated using (false);

-- Escopo atual validado no banco e não por JWT editável, URL ou clinica_id do
-- corpo. Resolve o mesmo contexto do app e falha fechada com múltiplos vínculos.
-- Usado apenas em políticas; schema não exposto no Data API.
create or replace function rwdent_guard.clinicas_ativas()
returns setof uuid
language sql stable security definer set search_path = '' as $$
  with membro as (
    select m.clinica_id, count(*) over () as n
    from public.clinica_membros m where m.user_id = (select auth.uid())
  ), dono as (
    select c.id, c.status, c.expira_em, count(*) over () as n
    from public.clinicas c where c.user_id = (select auth.uid())
  )
  select c.id from membro m join public.clinicas c on c.id=m.clinica_id
  where m.n=1 and c.status='aprovado'
    and (c.expira_em is null or c.expira_em > now())
  union all
  select d.id from dono d where d.n=1 and d.status='aprovado'
    and (d.expira_em is null or d.expira_em > now()) and not exists(select 1 from membro)
$$;
revoke all on function rwdent_guard.clinicas_ativas() from public;
grant execute on function rwdent_guard.clinicas_ativas() to anon, authenticated;

create or replace function rwdent_guard.pode_editar_profissional(
  p_clinica uuid, p_principal boolean, p_remover boolean
) returns boolean
language sql stable security definer set search_path = '' as $$
  select
    (not p_remover or not coalesce(p_principal, false))
    and (
      exists (
        select 1 from public.clinicas c
        where c.id=p_clinica and c.user_id=(select auth.uid())
      )
      or (
        not coalesce(p_principal,false)
        and exists (
          select 1 from public.clinica_membros m
          where m.clinica_id=p_clinica and m.user_id=(select auth.uid())
            and m.restringe_edicao_profissionais is false
        )
      )
    )
$$;
revoke all on function rwdent_guard.pode_editar_profissional(uuid, boolean, boolean) from public;
grant execute on function rwdent_guard.pode_editar_profissional(uuid, boolean, boolean) to anon, authenticated;

do $$
declare
  t text;
  check_expr text;
begin
  foreach t in array array[
    'pacientes','agendamentos','anamneses','atendimentos_odonto',
    'procedimentos_dentes','plano_tratamento','financeiro_config',
    'profissionais','log_atividades','lista_espera','anamnese_links',
    'despesas','push_subscriptions'
  ] loop
    if to_regclass('public.'||t) is null then
      if t in ('pacientes','agendamentos','financeiro_config','profissionais','procedimentos_dentes','plano_tratamento') then
        raise exception 'Schema obrigatório ausente: public.%', t;
      end if;
      continue;
    end if;
    if not exists (select 1 from information_schema.columns where table_schema='public'
                  and table_name=t and column_name='clinica_id' and udt_name='uuid') then
      raise exception 'Revise a coluna clinica_id em % antes da aplicação.', t;
    end if;
    execute format('alter table public.%I enable row level security', t);
    check_expr := 'clinica_id in (select rwdent_guard.clinicas_ativas())';
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='paciente_id') then
      check_expr := check_expr || format(
        ' and (paciente_id is null or exists (select 1 from public.pacientes p where p.id = %1$I.paciente_id and p.clinica_id = %1$I.clinica_id))', t);
    end if;
    execute format('drop policy if exists rw_guard_clinica on public.%I', t);
    execute format(
      'create policy rw_guard_clinica on public.%I as restrictive for all to anon, authenticated using (clinica_id in (select rwdent_guard.clinicas_ativas())) with check (%s)',
      t, check_expr);
  end loop;

  if to_regclass('public.prontuarios') is not null then
    alter table public.prontuarios enable row level security;
    drop policy if exists rw_guard_clinica on public.prontuarios;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='prontuarios' and column_name='clinica_id') then
      create policy rw_guard_clinica on public.prontuarios as restrictive for all to anon, authenticated
        using (clinica_id in (select rwdent_guard.clinicas_ativas())
          and exists (select 1 from public.pacientes p where p.id=prontuarios.paciente_id and p.clinica_id=prontuarios.clinica_id))
        with check (clinica_id in (select rwdent_guard.clinicas_ativas())
          and exists (select 1 from public.pacientes p where p.id=prontuarios.paciente_id and p.clinica_id=prontuarios.clinica_id));
    else
      create policy rw_guard_clinica on public.prontuarios as restrictive for all to anon, authenticated
        using (exists (select 1 from public.pacientes p where p.id=prontuarios.paciente_id and p.clinica_id in (select rwdent_guard.clinicas_ativas())))
        with check (exists (select 1 from public.pacientes p where p.id=prontuarios.paciente_id and p.clinica_id in (select rwdent_guard.clinicas_ativas())));
    end if;
  end if;
end $$;

drop policy if exists rw_guard_prof_insert on public.profissionais;
create policy rw_guard_prof_insert on public.profissionais as restrictive for insert to anon, authenticated
  with check (rwdent_guard.pode_editar_profissional(clinica_id, principal, false));
drop policy if exists rw_guard_prof_update on public.profissionais;
create policy rw_guard_prof_update on public.profissionais as restrictive for update to anon, authenticated
  using (rwdent_guard.pode_editar_profissional(clinica_id, principal, false))
  with check (rwdent_guard.pode_editar_profissional(clinica_id, principal, false));
drop policy if exists rw_guard_prof_delete on public.profissionais;
create policy rw_guard_prof_delete on public.profissionais as restrictive for delete to anon, authenticated
  using (rwdent_guard.pode_editar_profissional(clinica_id, principal, true));

-- Observações clínicas ficam privadas; marcas públicas continuam servidas
-- pelo endpoint público de arquivo, sem listagem dos arquivos de outras clínicas.
update storage.buckets set public=false where id='galeria';
drop policy if exists rw_guard_storage_clinica on storage.objects;
create policy rw_guard_storage_clinica on storage.objects as restrictive for all to anon, authenticated
using (
  case when bucket_id='galeria' then (storage.foldername(name))[1] in
    (select id::text from rwdent_guard.clinicas_ativas() as escopo(id))
  when bucket_id='branding' then exists (
    select 1 from public.clinicas c
    where c.user_id=(select auth.uid()) and c.id::text=(storage.foldername(name))[1]
      and c.id in (select rwdent_guard.clinicas_ativas())
  ) else true end
)
with check (
  case when bucket_id='galeria' then (storage.foldername(name))[1] in
    (select id::text from rwdent_guard.clinicas_ativas() as escopo(id))
  when bucket_id='branding' then exists (
    select 1 from public.clinicas c
    where c.user_id=(select auth.uid()) and c.id::text=(storage.foldername(name))[1]
      and c.id in (select rwdent_guard.clinicas_ativas())
  ) else true end
);

commit;
