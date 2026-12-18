#!/usr/bin/env bash
# Never connects to a managed service. Runs native PostgreSQL 17.6, local only.
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(id -u)" = 0 ]]; then echo "Run as a non-root test user." >&2; exit 1; fi
case "$(uname -s)/$(uname -m)" in Linux/x86_64) ;; *) echo "Use Linux x86_64 or a manually provisioned isolated local PostgreSQL test database." >&2; exit 1;; esac
pkg="$PWD/node_modules/@embedded-postgres/linux-x64"
[[ -x "$pkg/native/bin/postgres" ]] || { echo "Run npm ci --ignore-scripts first." >&2; exit 1; }
(cd "$pkg" && node scripts/hydrate-symlinks.js)
bin="$pkg/native/bin"
work="$(mktemp -d "${TMPDIR:-/tmp}/rwdent-local-test-XXXXXXXX")"
port="$(node -e 'const net=require("net");const s=net.createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
export PGHOST=127.0.0.1 PGPORT="$port" PGUSER=rwdent_test
unset PGPASSWORD PGDATABASE PGURL DATABASE_URL SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY MERCADOPAGO_ACCESS_TOKEN
"$bin/initdb" -D "$work/db" -U "$PGUSER" --auth-local=trust --auth-host=trust --no-locale --encoding=UTF8 >"$work/init.log"
"$bin/pg_ctl" -D "$work/db" -l "$work/postgres.log" -o "-h 127.0.0.1 -c unix_socket_directories='' -p $port" -w start
cleanup(){ "$bin/pg_ctl" -D "$work/db" -m fast -w stop >/dev/null 2>&1 || true; echo "Synthetic local test data/logs: $work"; }
trap cleanup EXIT
node - <<'NODE'
const {Client}=require('pg');
(async()=>{const c=new Client({host:'127.0.0.1',port:Number(process.env.PGPORT),user:process.env.PGUSER,database:'postgres'});await c.connect();await c.query('create database rwdent_stage_test_full');await c.query('create database rwdent_tv_test_parallel');await c.end()})().catch(e=>{console.error(e);process.exit(1)});
NODE
PGDATABASE=rwdent_stage_test_full node tests/verify-local.cjs
PGDATABASE=rwdent_tv_test_parallel node tests/painel-tv-postgres.cjs
