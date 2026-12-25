# Database upgrade rehearsal, 018 to 027

Run 2026-12-25 on scratch databases of the staging cluster (127.0.0.1:55432, rehearsal_* names, all dropped after). Old program: commit 41a6e00. New program: HEAD 4653b0e. Servers ran with the staging environment on ports 18090 and 18091, no SMS, payment or push. Nothing live was touched.

## Result
- The upgrade works on rehearsal data that follows the live shapes: 019 to 027 applied, exit 0, 1.1 s for 20,015 orders. A second run did nothing.
- Totals match before and after: order, payment and wallet sums are identical.
- The old program keeps working on the 027 schema, except push subscribe (500).
- Rolling back the schema is not needed. The down files work, but they throw away data written since the upgrade.

## Times (from schema_migrations.applied_at)
| Migration | Seconds | Main cost |
| --- | --- | --- |
| 019 hardening | 0.53 | wallet unique index, push dedupe, backfills |
| 020 payment check | 0.02 | |
| 021 admin lists | 0.17 | five plain index builds (block writes) |
| 022 to 026 | 0.14 total | small |
| 027 dispatch | 0.26 | new tables, index on orders |

## Data changed by the upgrade (before and after diff)
- 32 refund tickets became support tickets (019).
- 1 push subscription removed: two users shared one endpoint, the older row went (019).
- One duplicated wallet reference (a retry) was kept and left out of the new unique index. The migrate tool does not print the warning; psql does.

## Lock test for 027
- With an open UPDATE on an order in a second session, 027 gave up after 5.1 s: "canceling statement due to lock timeout" (55P03), exit 1.
- Nothing was left behind: no tables, columns, index or migration record.
- Rerun after the lock was released: success in 0.25 s.
- A SELECT ... FOR UPDATE row lock does not block 027. Only writes do.

## Old program (41a6e00) on the 027 schema
- Works (200): health, sign-in for customer, courier, admin; order list; wallet; courier available orders; accept, picked up, in transit, delivered; admin orders; KYC list; admin approve courier; the old order INSERT (run in a rolled-back transaction).
- Fails: POST /api/push/subscribe returns 500. Log: `ON CONFLICT (user_id)` has no matching constraint (42P10). Migration 019 changed the key to endpoint.
- Not tested: creating an order through the app. Its route lookup calls Neshan, which has no key here, so it returns 502 "route calculation failed" with no log line.

## New program (HEAD) on the 027 schema
- The same list passes. The accept 409 was expected: the old run had already delivered order 1.
- Delivering an unpaid online order returns 409 payment_required. This is new program logic, not a schema fault.

## New program with the migration forgotten (018 copy)
- It starts, and the admin order list works, but most calls fail: order list and create (500, missing client_request_id), courier profile (treated as missing, 403), courier orders, KYC and couriers lists, approve (500).
- Background jobs log missing tables and columns every few seconds (dispatch_config, unknown_since).

## Rollback
- Ran the down files 027 to 019 on a copy: the old program passes every check there too, push subscribe included.
- The down files keep the guardian_consent enum value and the widened otp code column.
- They drop dispatch data and the new order and courier columns with their values. The refund-to-support change and the removed push row are not restored.
- Safe rollback: restart the old binary on the 027 schema. Do not run down files on live data.

## What to watch on the day
- The migrate tool stops at the first failure and keeps earlier steps. Rerun it after a lock timeout.
- Confirm schema_migrations lists 027 and that psql shows the duplicate-wallet-reference warning.
- Expect push subscribe to fail until the new binary is running.
- Start the new binary only after the migration. It does not check the schema first.
- Index builds in 019, 021, 023 and 027 are not concurrent. They block writes while they run.

## Not checked
- Live size and traffic. The test had 20,015 orders of synthetic data. Times and lock waits at live scale are unknown.
- Old program create-order (Neshan), payments, SMS, push send, web.
- Only the order INSERT and the main list queries were checked for new-column reads.
