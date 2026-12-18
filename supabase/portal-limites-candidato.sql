-- Candidato aditivo. Requer portal-paciente-candidato.sql. Somente cópia isolada.
begin;
create schema if not exists rwdent_portal_guard;
revoke all on schema rwdent_portal_guard from public,anon,authenticated,service_role;
create table if not exists rwdent_portal_guard.rate(
 k text not null check(k ~ '^[0-9a-f]{64}$'), bucket bigint not null,
 n integer not null check(n>0), primary key(k,bucket));
create index if not exists rw_portal_rate_bucket on rwdent_portal_guard.rate(bucket);
alter table rwdent_portal_guard.rate enable row level security;
revoke all on rwdent_portal_guard.rate from public,anon,authenticated,service_role;
create or replace function rwdent_portal_guard.cap(k0 text, bucket0 bigint, ceiling integer)
returns boolean language plpgsql set search_path='' as $$
declare count0 integer;
begin
 insert into rwdent_portal_guard.rate as r values(k0,bucket0,1)
 on conflict(k,bucket) do update set n=r.n+1 where r.n<ceiling returning n into count0;
 return count0 is not null;
end $$;
revoke all on function rwdent_portal_guard.cap(text,bigint,integer) from public,anon,authenticated,service_role;
create or replace function public.rwdent_portal_rate_v1(p_global text,p_network text)
returns boolean language plpgsql security definer set search_path='' as $$
declare b bigint:=floor(extract(epoch from clock_timestamp())/60);
begin
 if p_global is null or p_network is null or p_global=p_network
 or p_global !~ '^[0-9a-f]{64}$' or p_network !~ '^[0-9a-f]{64}$' then return false; end if;
 -- Retire stale buckets and snapshots in bounded batches; no routine reads
 -- or updates to patient, stock, schedule, prices or sale records.
 delete from rwdent_portal_guard.rate t where (t.k,t.bucket) in
 (select x.k,x.bucket from rwdent_portal_guard.rate x where x.bucket<b-15 order by x.bucket limit 100 for update skip locked);
 delete from public.rw_patient_portal_shares t where (t.clinic_id,t.patient_id) in
 (select x.clinic_id,x.patient_id from public.rw_patient_portal_shares x
 where x.expires_at<=clock_timestamp() or (x.redeemed_at is not null and (x.session_expires_at is null or x.session_expires_at<=clock_timestamp()))
 order by x.expires_at limit 100 for update skip locked);
 -- Same order in every invocation prevents counter row-lock deadlocks.
 if not rwdent_portal_guard.cap(p_global,b,300) then return false; end if;
 return rwdent_portal_guard.cap(p_network,b,30);
end $$;
revoke all on function public.rwdent_portal_rate_v1(text,text) from public,anon,authenticated,service_role;
grant execute on function public.rwdent_portal_rate_v1(text,text) to service_role;
commit;
