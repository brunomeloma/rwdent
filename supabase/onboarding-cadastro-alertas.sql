-- Release candidate only: apply and verify in an isolated Supabase project first.
-- New clinic records produce one durable notice; historical records are not backfilled.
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
begin
  if nullif(pg_catalog.btrim(new.nome_cli), '') is not null then
    insert into public.rwdent_cadastro_alertas (clinica_id) values (new.id)
    on conflict (clinica_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.rwdent_new_clinic_notice() from public, anon, authenticated;

drop trigger if exists rwdent_new_clinic_notice on public.clinicas;
create trigger rwdent_new_clinic_notice after insert on public.clinicas
  for each row execute function public.rwdent_new_clinic_notice();
commit;
