# RWDent: isolated test schema baseline

No managed production or test database was modified to make this snapshot. It was assembled using only catalog metadata from the authorized RWDent project (plus the names/types/access descriptors of two buckets), not `pg_dump --data-only`, `auth.users` rows, secrets, customer data or stored files. Do not treat this as a backup or a public preview deployment.

## Bootstrap on an empty, isolated stack

1. Prefer a fresh **local Supabase stack** so Supabase Auth, DB roles, API, and Storage are available. Bind locally/privately, keep its own sandbox URL and credentials and keep payment/email/push/webhooks disabled or sandboxed. Do not reuse any remote URL, real JWT/provider keys, telemetry callback, or production environment variables.
2. Apply `00-app-schema-only.sql` as the administrative local migration role. It requires Supabase roles, `auth.users`, and `auth.uid()`, refuses existing RWDent tables, and runs in one transaction. The 19 app tables, 12 sequences (including three identities at fresh defaults), 53 constraints, 33 standalone indexes, 12 functions, 2 triggers and public app policies reflect source metadata. App tables start empty. Bare Postgres/PGlite requires a **separate local test harness** for auth roles/schema and JWT semantics first; its tests do not verify Supabase Auth, API, Storage, Realtime or email behavior.
3. On a full Supabase stack only, apply `01-storage-only.sql` after 00. For environments where writing bucket catalog rows by SQL is disallowed, create the empty buckets via the Storage API/dashboard using the same names, MIME limits and visibility, then install only its policy statements. Never copy files or object rows. For local PGlite policy testing, use deliberate synthetic storage stubs or omit all Storage-dependent SQL from the simulated run and mark it unverified.
4. Create made-up identities via the local Auth service and put only the ID of the made-up administrator into `admin_users`. Auth creates a pending clinic. Use a **test administrator/backend** to approve toy clinics. Include two unrelated owners, an active secretary, a removed secretary, expired and pending clinics, and an admin with no clinic membership. Seed only invented patients, fictional invoice/stock entries, made-up prices, fake phone/email addresses and test-only branding. Keep one set of synthetic before/after stock, quote, fee, and calculated-material values for comparison.
5. Run baseline smoke checks, then apply candidates one at a time and compare roles/access functionally. Never point app JavaScript from any branch at this database until Supabase URL and public key are replaced with test configuration; static source can still contain production defaults.

## Candidate order and scope

- Use the three files under `security-review/` only after the baseline loads. `01-operational-access.review.sql` depends on the Storage policy engine/buckets for its gallery section. `02-single-use-anamnese.review.sql` is safe for test fixtures and intentionally stops public overwrite/read-back of saved records. The optional aligner feature RPC in `03-clinic-feature-metadata.review.sql` contains an existing real owner identifier from app source: replace it with an invented local test owner UUID **before** testing, or omit it. No production UUID exception is present in the baseline itself.
- `docs/painel-tv-staging.sql` (TV), `supabase/onboarding-cadastro-alertas.sql` (confirm-email trigger/outbox), and `supabase/renewal-attempts.sql` (renewal reservation) from the reviewed release head are add-on candidates, not baseline prerequisites. Test them on synthetic fixtures after core schema; only turn on related application routes after corresponding metadata and ACL checks pass. Payment tests require a separate provider sandbox. A DDL pass alone is not a payment or alert test.
- Do **not** re-run legacy setup/migration bundles, production security scripts, recovery/backup SQL or other seed scripts indiscriminately on top of this snapshot. Their signatures and conflicts were not audited for bootstrap. No production config, hosted auth email settings, credentials, users, cron jobs, backup schema or storage objects are included.

## Deliberate differences and verification

- Existing RLS logic is captured for regression, including known legacy weaknesses; this isolated baseline is not hardened nor intended to be publicly reachable. Real admin UUID exceptions were replaced with the existing `admin_users` lookup for both admin helper entry points.
- Client grants needed for normal Data API behavior are reproduced. Elevated table grants not needed by the app, such as TRUNCATE/MAINTAIN/REFERENCES/TRIGGER, are intentionally omitted to avoid accidental privilege expansion or incompatibility in local Postgres versions. Managed platform roles, ownership/catalog internals, Storage operations and Auth email/SMS transport are provisioned by the test stack, not this snapshot.
- Run metadata checks for table/constraint counts, RLS on all app tables, actual grants and no rows before seeding; then exercise real scoped Supabase JWTs, role/cross-clinic isolation, active and expired operations, concurrent intake, stock/report parity, gallery upload/access, admin alerts and test checkout. A successful PGlite run only verifies the SQL/test harness scope and must not be represented as managed Supabase validation.

## Reproducible native PostgreSQL tests (verified 18/12/2026)

This branch includes a disposable **native PostgreSQL 17.6** local replica: 19 application tables reconstructed from schema metadata, minimal synthetic Auth/Storage adapters, six staged SQL changes and tests. It is deliberately not a complete hosted Supabase project. No active project, production app data, or real credentials are used.

On a Linux x86_64 non-root test machine, from this directory:

```sh
npm ci --ignore-scripts
npm test
```

The launcher binds only 127.0.0.1, creates fresh disposable databases prefixed with rwdent_stage_test_ and rwdent_tv_test_, populates fictional data, runs the suite, then stops the server. The resulting temp directory contains only synthetic test data and logs. The test-only Auth adapter supplies role/UUID and the Storage adapter verifies RLS metadata, not real Auth tokens, uploads, downloads, email, or hosted API behavior.

Results from native 17.6: 41 passing checks including all six migrations, strict owner/team/admin isolation, expired access, unchanged synthetic financial rows, verified registration notices, atomic concurrent intake and subscription reservation deduplication. An additional actual PostgreSQL TV suite passed 12 concurrent FIFO calls, privacy, expiration, revocation and cross-clinic access. No real charge was created. Payment handler mocks are in branch staging/payment-tests-local (3e13ffd; 12 renewal scenarios and 22 webhook scenarios/branches verified). A hosted Supabase test project and Mercado Pago test account still need verification before enabling the held production backend changes. The managed free plan rejected creating a project at the two-project limit; nothing was paused, deleted, or upgraded.
