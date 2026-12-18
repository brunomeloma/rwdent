-- Candidate only: deploy with guarded renewal endpoint after isolated testing.
-- Reservations are deliberately durable: an ambiguous provider result must
-- be reconciled, never expired automatically into another POST.
begin;
create table if not exists public.rwdent_renewal_attempts (
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  anterior_id text not null,
  criado_em timestamptz not null default now(),
  primary key (clinica_id, anterior_id)
);
alter table public.rwdent_renewal_attempts enable row level security;
revoke all on public.rwdent_renewal_attempts from public, anon, authenticated;
grant select, insert on public.rwdent_renewal_attempts to service_role;
commit;
