# Testing

## Test Frameworks in Use
- Unit / business-logic contract tests: Vitest 3.2.4
- DOM/localStorage environment: happy-dom 20.9.0
- Build verification: Vite production build via `npm run build`

## How to Run Tests
| Command | What it runs |
|---------|--------------|
| `npm test` | Full Vitest suite in run mode |
| `npm run test:watch` | Vitest watch mode |
| `npm run build` | Production bundle build check |
| `npm test -- tests/demo-rpc.test.js` | Existing demo RPC contract tests only |

## Test File Conventions
- Tests live under `tests/`.
- Test filenames use `*.test.js`.
- Current tests import the public app APIs (`db`, `auth`) instead of private helpers where possible.
- `beforeEach` clears `localStorage` and calls `auth.getSession()` to initialize the demo dataset.

## What Must Be Tested
- Any new stock-mutating RPC must have matching coverage in `tests/demo-rpc.test.js` or a new focused test file.
- Production RPC call shapes must be mirrored by demo-mode `db.rpc(name, params)` tests so demo and Supabase paths keep the same interface.
- Any change to sale, issue approval, return approval, sale deletion, stock adjustment, or inventory audit logging needs a regression test.
- If a new helper changes form save behavior, error handling, currency rounding, or caching behavior, add a focused unit test before relying on manual QA.

## Mocks, Fakes, and Fixtures
- The localStorage demo store in `js/supabase.js` is the current fake database.
- Tests use the seeded demo dataset created by `initStore()` through `auth.getSession()`.
- External services are not called during the test suite.
- Sentry remains inactive unless `VITE_SENTRY_DSN` is configured, so normal tests do not need a Sentry mock.
- Edge Function code is tested through a runtime-agnostic `createHandler({ env, createClient })`; keep Deno-only APIs in `index.ts` so Vitest can import the handler.

## Current Coverage
- `tests/demo-rpc.test.js` covers:
  - `record_sale` happy path, insufficient stock path, multi-item sale stock deduction, empty item rejection, negative quantity rejection, and overpayment rejection
  - `update_sale` edited bill replacement, stock rebalancing, audit rows, and insufficient-stock rollback
  - `adjust_stock` positive delta and negative-stock guard
  - `approve_issue` happy path and insufficient stock path
  - `approve_return`
  - `delete_sale` stock restore, sale item cascade, followup detachment, and audit transaction logging
  - `record_payment_followup` atomic followup insert + sale payment update, invalid collection rejection, and linked-sale party mismatch rejection
  - `record_stock_intake`, `record_damage_loss`, `create_rental`, `return_rental`, `admin_issue_stock`, and `set_product_stock` demo RPC parity

- `tests/app-shell.test.js` (default happy-dom env) imports `js/main.js` with a demo session whose `full_name` contains HTML and asserts the sidebar renders it as text.
- `tests/dashboard-low-stock.test.js` covers `availableStock()` and that Dashboard low-stock alerts use Current Stock (Total − Sell − Installed), rendering `renderDashboard` against the demo store as admin.
- `tests/stock-reconciliation.test.js` — demo contract for migration 016: record_purchase, submit_return (match, shortage, excess, liquid tolerance, settings tolerance, permissions, machine installation, blank quantity), approve_return (classification required, legacy return), reject_return, stock adjustments, demo store upgrade.
- `tests/purchases-page.test.js`, `tests/daily-ops-return.test.js`, `tests/products-adjustments.test.js`, `tests/reports-ledger.test.js`, `tests/dashboard-reconciliation.test.js` — page tests rendering into happy-dom against the demo store and driving the DOM.
- Production SQL for 016 was verified with PGlite (143 checks) using a throwaway script in the session scratchpad; it is not part of `npm test`.
- `tests/demo-week.test.js` runs the `?demo=week` simulation for a pinned Thursday and checks dates, logins, per-product stock conservation (stock = opening + Σ inventory_transactions), feature coverage and the pending state left for "today".
- `tests/category-issue.test.js` — migration 018 contract in demo mode: Any lines (hold, issue rules, exact accounting on return, child rows, approval stock moves, send back), bills from field stock (no stock move, capacity, edit/delete locks), Sold allocation. `tests/daily-ops-issue.test.js` (new Issue window), `tests/sales-field-stock.test.js` (Record Sale field source, Edit Bill locks), `tests/any-lines-reporting.test.js` (ledger / seller report / Products / Dashboard never double count Any lines). Production SQL for 018 is checked separately on PGlite (see `category-issue.md`).
- `tests/migrations-safeupdate.test.js` — static check of `migrations/*.sql`: the latest definition of every function has no DELETE/UPDATE without WHERE (Supabase pg_safeupdate rejects them; PGlite does not, ISSUE-027).
- `tests/amc-report.test.js` — `.xlsx` writer (CRC-32, Excel date serials, escaping, typed cells, frozen header, filters, sheet names; zip parsed back with CRCs checked by Node zlib), AMC report rows / statuses / totals, Parties button (hidden from sellers; admin download is a valid workbook).
- `tests/help-page.test.js` — Help centre: content integrity (sections, anchor ids, unique ids, roles, page ids, every `[[link]]`/`related` resolves, every screenshot file exists, no raw HTML), search ranking for common questions, sellers never see admin-only guides, rendering (search → article, context card, topic view, empty search). Uses `resetHelpState()` because Help keeps its state in module memory.
- `tests/create-user-function.test.js` (`// @vitest-environment node`) tests `supabase/functions/create-user/handler.js` with an injected fake `createClient` and env getter: CORS, method, auth, admin role, validation, Supabase error passthrough, success, rate limit.

## Known Flaky Tests
None - keep it that way.

## Related KB Files
- `architecture.md` - data model, stock flow, RPC contract
- `decisions.md` - why stock mutations moved to Postgres RPCs and why Vitest is used
- `known-issues.md` - active caveats that tests should eventually lock down
