-- Candidate only. Preserve clinic records; independent of payment integration.
begin;
revoke delete on public.clinicas from public, anon, authenticated;
drop policy if exists rw_guard_sem_exclusao_cliente on public.clinicas;
create policy rw_guard_sem_exclusao_cliente on public.clinicas as restrictive for delete to anon, authenticated using (false);
commit;
