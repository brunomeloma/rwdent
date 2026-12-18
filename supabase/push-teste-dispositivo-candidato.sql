-- CANDIDATO: somente validação em ambiente isolado; não dispara notificações.
-- Reserva atômica por conta (janela móvel de 60s), mesmo em instâncias distintas.
begin;
create table if not exists public.rwdent_teste_push (
 usuario uuid primary key references auth.users(id) on delete cascade,
 reservado_em timestamptz not null
);
alter table public.rwdent_teste_push enable row level security;
revoke all on public.rwdent_teste_push from public, anon, authenticated;
grant select,insert,update on public.rwdent_teste_push to service_role;

create or replace function public.rwdent_reservar_teste_push(p_usuario uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n int; instante timestamptz:=clock_timestamp();
begin
 if p_usuario is null then return false; end if;
 insert into public.rwdent_teste_push as x(usuario,reservado_em) values(p_usuario,instante)
   on conflict(usuario) do update set reservado_em=excluded.reservado_em
   where x.reservado_em <= instante - interval '60 seconds';
 get diagnostics n=row_count;
 return n=1;
end $$;
revoke all on function public.rwdent_reservar_teste_push(uuid) from public,anon,authenticated;
grant execute on function public.rwdent_reservar_teste_push(uuid) to service_role;
commit;
