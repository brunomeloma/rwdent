-- Candidate only; apply first on a dedicated test project.
begin;
create table public.rw_patient_portal_shares(
 clinic_id uuid not null references public.clinicas(id) on delete cascade,
 patient_id bigint not null, created_by uuid not null,
 code_hash text not null unique check(code_hash ~ '^[0-9a-f]{64}$'),
 session_hash text unique check(session_hash ~ '^[0-9a-f]{64}$'),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=320000),
 created_at timestamptz not null,
 expires_at timestamptz not null check(expires_at>created_at and expires_at<=created_at+interval '24 hours'),
 redeemed_at timestamptz, session_expires_at timestamptz,
 primary key(clinic_id,patient_id),
 check((session_hash is null)=(session_expires_at is null)),
 check(redeemed_at is null or (redeemed_at>=created_at and redeemed_at<expires_at)),
 check(session_hash is null or (redeemed_at is not null and session_expires_at>redeemed_at and session_expires_at<=redeemed_at+interval '15 minutes'))
);
create index rw_patient_portal_expiry_idx on public.rw_patient_portal_shares(expires_at);
alter table public.rw_patient_portal_shares enable row level security;
alter table public.rw_patient_portal_shares force row level security;
revoke all on public.rw_patient_portal_shares from public,anon,authenticated;
grant select,insert,update,delete on public.rw_patient_portal_shares to service_role;
commit;
