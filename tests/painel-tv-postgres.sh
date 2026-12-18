#!/usr/bin/env bash
# Real PostgreSQL contract tests for docs/painel-tv-staging.sql.
set -euo pipefail
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS
: "${PGDATABASE:?Create a disposable local database named rwdent_tv_test_* first}"
[[ "$PGDATABASE" =~ ^rwdent_tv_test_[a-zA-Z0-9_]+$ ]] || { echo 'Refusing a non-test database.' >&2; exit 2; }
[[ "${PGPORT:-5432}" =~ ^[0-9]+$ ]] || { echo 'Invalid PostgreSQL port.' >&2; exit 2; }
export PGHOST=127.0.0.1 PGSSLMODE=disable
root="$(cd "$(dirname "$0")/.." && pwd)"
p=(psql -X -v ON_ERROR_STOP=1 -q -d "$PGDATABASE")
healthy="$("${p[@]}" -Atc "select inet_server_addr()='127.0.0.1'::inet and current_database() like 'rwdent_tv_test_%' and not exists(select 1 from pg_tables where schemaname in ('public','auth')) and not exists(select 1 from pg_namespace where nspname='auth')")"
[[ "$healthy" == t ]] || { echo 'Refusing to write to a database that is not fresh, disposable, and local.' >&2; exit 2; }

"${p[@]}" <<'SQL'
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.clinicas(id integer primary key, user_id uuid not null, status text, expira_em timestamptz);
create table public.clinica_membros(clinica_id integer, user_id uuid);
insert into public.clinicas values
 (1,'00000000-0000-0000-0000-000000000001','aprovado',now()+interval '1 day'),
 (2,'00000000-0000-0000-0000-000000000002','aprovado',now()+interval '1 day');
insert into public.clinica_membros values (1,'00000000-0000-0000-0000-000000000003');
SQL
"${p[@]}" -f "$root/docs/painel-tv-staging.sql"

"${p[@]}" <<'SQL'
set role anon;
do $$ begin
 if public.rw_painel_tv_exibir(repeat('x',64)) is not null then raise exception 'unknown token accepted'; end if;
 begin
   perform public.rw_painel_tv_operar('1','adicionar');
   raise exception 'anon operated panel';
 exception when insufficient_privilege then null; end;
 begin
   perform * from public.rw_painel_tv_state;
   raise exception 'anon read raw state';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ declare o jsonb; begin
 o:=public.rw_painel_tv_operar('1','parear',null,repeat('a',64));
 if o->>'pareada' is distinct from 'true' then raise exception 'pair failed'; end if;
 if (public.rw_painel_tv_operar('1','adicionar')->'fila'->0->>'primeiro_nome') is not null then raise exception 'default not anonymous'; end if;
 perform public.rw_painel_tv_operar('1','adicionar','Bia');
 begin
  perform public.rw_painel_tv_operar('1','adicionar','Paciente001');
  raise exception 'unsafe name accepted';
 exception when invalid_parameter_value then null; end;
 if public.rw_painel_tv_operar('1','chamar')->'atual'->>'numero' is distinct from '1' then raise exception 'FIFO 1'; end if;
 if public.rw_painel_tv_operar('1','chamar')->'atual'->>'numero' is distinct from '2' then raise exception 'FIFO 2'; end if;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$ begin
 begin
   perform public.rw_painel_tv_operar('1','listar');
   raise exception 'cross-clinic read succeeded';
 exception when insufficient_privilege then null; end;
 begin
   perform public.rw_painel_tv_operar('1','chamar');
   raise exception 'cross-clinic operation succeeded';
 exception when insufficient_privilege then null; end;
 perform public.rw_painel_tv_operar('2','parear',null,repeat('b',64));
 perform public.rw_painel_tv_operar('2','adicionar','Lia');
 perform public.rw_painel_tv_operar('2','chamar');
end $$;
reset role;

set role anon;
do $$ declare x jsonb; begin
 x:=public.rw_painel_tv_exibir(repeat('a',64));
 if x->>'numero' is distinct from '2' or x->>'primeiro_nome' is distinct from 'Bia'
    or (select array_agg(k order by k) from jsonb_object_keys(x) k) is distinct from array['chamado_em','numero','primeiro_nome']::text[]
 then raise exception 'missing display data or extra patient fields: %',x; end if;
 if public.rw_painel_tv_exibir(repeat('b',64))->>'primeiro_nome' is distinct from 'Lia' then raise exception 'credential scopes wrong clinic'; end if;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin
 perform public.rw_painel_tv_operar('1','repetir');
 begin
   perform public.rw_painel_tv_operar('1','parear',null,repeat('c',64));
   raise exception 'member paired TV';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Force time states locally; no waiting and no production rows.
update public.rw_painel_tv_state set atual=jsonb_set(atual,'{chamado_em}',to_jsonb(clock_timestamp()-interval '3 minutes')) where clinic_key='1';
do $$ begin
 if public.rw_painel_tv_exibir(repeat('a',64))->>'numero' is not null then raise exception 'old call still visible'; end if;
end $$;
update public.rw_painel_tv_state set token_vence=now()-interval '1 second' where clinic_key='2';
do $$ begin if public.rw_painel_tv_exibir(repeat('b',64)) is not null then raise exception 'expired key accepted'; end if; end $$;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ begin
 perform public.rw_painel_tv_operar('1','parear',null,repeat('d',64));
 if public.rw_painel_tv_exibir(repeat('a',64)) is not null then raise exception 'rotation did not invalidate old key'; end if;
 perform public.rw_painel_tv_operar('1','repetir');
 if public.rw_painel_tv_exibir(repeat('d',64))->>'numero' is distinct from '2' then raise exception 'repeat did not refresh call'; end if;
 perform public.rw_painel_tv_operar('1','limpar');
 if public.rw_painel_tv_exibir(repeat('d',64))->>'numero' is not null then raise exception 'clear did not remove call'; end if;
 perform public.rw_painel_tv_operar('1','revogar');
 if public.rw_painel_tv_exibir(repeat('d',64)) is not null then raise exception 'revoked key accepted'; end if;
end $$;

-- Preload FIFO order, then test concurrent operators in separate connections.
do $$ begin
 for k in 1..12 loop perform public.rw_painel_tv_operar('1','adicionar'); end loop;
end $$;
reset role;
SQL

tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
pids=()
for i in {1..12}; do
  ("${p[@]}" -Atc "set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000003'; select public.rw_painel_tv_operar('1','chamar')->'atual'->>'numero';") >"$tmp/$i" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
seq 3 14 >"$tmp/expected"
cat "$tmp"/[0-9]* | sort -n >"$tmp/actual"
diff -u "$tmp/expected" "$tmp/actual"
"${p[@]}" -c "do \$\$ begin if (select jsonb_array_length(fila) from public.rw_painel_tv_state where clinic_key='1')<>0 then raise exception 'queue not drained'; end if; end \$\$;"
echo 'PASS: pairing, authorization, strict display shape, FIFO, parallel calls, clear, expiry, and revocation.'
