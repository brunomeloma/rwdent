-- Release candidate only: apply and verify in an isolated Supabase project first.
-- New, confirmed owner signups produce one durable notice; no backfill.
begin;

create table if not exists public.rwdent_cadastro_alertas (
  clinica_id uuid primary key references public.clinicas(id) on delete cascade,
  criado_em timestamptz not null default now(),
  lido_em timestamptz
);
alter table public.rwdent_cadastro_alertas enable row level security;
revoke all on public.rwdent_cadastro_alertas from public, anon, authenticated;
grant select, update (lido_em) on public.rwdent_cadastro_alertas to authenticated;

drop policy if exists rwdent_cadastro_alertas_read on public.rwdent_cadastro_alertas;
create policy rwdent_cadastro_alertas_read on public.rwdent_cadastro_alertas
  for select to authenticated using ((select public.rwdent_is_admin()));
drop policy if exists rwdent_cadastro_alertas_ack on public.rwdent_cadastro_alertas;
create policy rwdent_cadastro_alertas_ack on public.rwdent_cadastro_alertas
  for update to authenticated using ((select public.rwdent_is_admin()) and lido_em is null)
  with check ((select public.rwdent_is_admin()) and lido_em is not null);

create index if not exists rwdent_cadastro_alertas_unread
  on public.rwdent_cadastro_alertas (criado_em desc) where lido_em is null;

create or replace function public.rwdent_new_clinic_notice()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  titular uuid;
begin
  -- The marker only classifies the flow; actual identity/linkage is from auth
  -- and clinic/member rows. Either trigger is enough; the PK deduplicates.
  if tg_table_schema = 'auth' then titular := new.id;
  else titular := new.user_id;
  end if;
  insert into public.rwdent_cadastro_alertas (clinica_id)
  select c.id from public.clinicas c
  join auth.users u on u.id = c.user_id
  where u.id = titular
    and u.email_confirmed_at is not null
    and u.raw_user_meta_data ->> 'rwdent_signup_kind' = 'titular'
    and nullif(pg_catalog.btrim(c.nome_cli), '') is not null
    and nullif(pg_catalog.btrim(c.nome_resp), '') is not null
    and nullif(pg_catalog.btrim(u.email), '') is not null
    and not exists (select 1 from public.clinica_membros m where m.user_id = u.id)
  on conflict (clinica_id) do nothing;
  return new;
end;
$$;
revoke all on function public.rwdent_new_clinic_notice() from public, anon, authenticated;

drop trigger if exists rwdent_new_clinic_notice on public.clinicas;
create trigger rwdent_new_clinic_notice after insert on public.clinicas
  for each row execute function public.rwdent_new_clinic_notice();
drop trigger if exists rwdent_notice_on_email_confirmation on auth.users;
create trigger rwdent_notice_on_email_confirmation after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.rwdent_new_clinic_notice();
commit;
