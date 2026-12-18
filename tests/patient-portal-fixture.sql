\set ON_ERROR_STOP on
-- Only run on a newly-created synthetic database.
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.clinicas(id uuid primary key);
\ir ../supabase/portal-paciente-candidato.sql
insert into public.clinicas values ('cccccccc-cccc-4ccc-accc-cccccccccccc');
do $$ begin
 if has_table_privilege('anon','public.rw_patient_portal_shares','select')
 or has_table_privilege('authenticated','public.rw_patient_portal_shares','select,update') then raise exception 'ACL'; end if;
 if not (select relrowsecurity and relforcerowsecurity from pg_class where oid='public.rw_patient_portal_shares'::regclass) then raise exception 'RLS'; end if;
end $$;
set role service_role;
insert into public.rw_patient_portal_shares(clinic_id,patient_id,created_by,code_hash,snapshot,created_at,expires_at)
values('cccccccc-cccc-4ccc-accc-cccccccccccc',1,'bbbbbbbb-bbbb-4bbb-abbb-bbbbbbbbbbbb',repeat('a',64),'{}',now(),now()+interval '24h');
do $$ declare one int; two int; begin
 update public.rw_patient_portal_shares set redeemed_at=now(),session_hash=repeat('b',64),session_expires_at=now()+interval '15 min'
 where code_hash=repeat('a',64) and redeemed_at is null and expires_at>now();
 get diagnostics one=row_count;
 update public.rw_patient_portal_shares set redeemed_at=now(),session_hash=repeat('c',64),session_expires_at=now()+interval '15 min'
 where code_hash=repeat('a',64) and redeemed_at is null and expires_at>now();
 get diagnostics two=row_count;
 if one<>1 or two<>0 then raise exception 'Replay'; end if;
 if exists(select from public.rw_patient_portal_shares where session_hash=repeat('b',64) and session_expires_at>now()+interval '15 min') then raise exception 'Expiry'; end if;
 delete from public.rw_patient_portal_shares where clinic_id='cccccccc-cccc-4ccc-accc-cccccccccccc' and patient_id=1;
 if exists(select from public.rw_patient_portal_shares) then raise exception 'Revocation'; end if;
end $$;
reset role;
