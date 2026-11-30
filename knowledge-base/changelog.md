# Changelog

## 2026-11-30 — Stock Reset Backup Table Dropped
**What**: The owner dropped `stock_reset_backup_20261130` in the Supabase SQL editor ("don't need it").
**Why**: Owner request after the reset was confirmed (0 products non-zero).
**Impact**: The stock reset can no longer be undone; the UNDO block in `supabase-scripts/reset-all-stock-to-zero.sql` would fail. Old per-product values remain in the 88 "Stock reset to zero (was …)" Inventory Log notes. No code change.
**Files Changed**: `knowledge-base/changelog.md`, `active-context.md`, `stock-workflows.md`
**Tests**: None — production data change made by the owner; no code changed.
**Commit**: see git log

## 2026-11-30 — Fix: Submit Return Failed With "DELETE requires a WHERE clause" (Migration 020)
**What**: New migration `migrations/020_submit_return_safeupdate.sql` re-creates `submit_return` with one line changed: `DELETE FROM _sold_left;` → `DELETE FROM _sold_left WHERE true;`.
**Why**: Found while the owner closed open sessions before the stock reset: every **Submit Return** in production failed with "Failed to submit return: DELETE requires a WHERE clause" (ISSUE-027). Supabase runs API requests with `pg_safeupdate`, which refuses a DELETE/UPDATE without WHERE even inside SECURITY DEFINER functions; migrations 018/019 cleared the temp table with a bare DELETE. PGlite (used to verify 018/019) does not load pg_safeupdate, so it passed there.
**Impact**: Until the owner runs migration 020 in the SQL editor, no return can be submitted in production (has been so since migration 018 on 2026-11-19). No client change; same signature, grants kept.
**Files Changed**: `migrations/020_submit_return_safeupdate.sql` (NEW), `tests/migrations-safeupdate.test.js` (NEW), `knowledge-base/known-issues.md`, `README.md`, `testing.md`, `category-issue.md`, `active-context.md`
**Tests**: NEW `tests/migrations-safeupdate.test.js` (2 tests): takes the latest definition of every function across `migrations/` and fails on any DELETE/UPDATE without WHERE — failed before the fix (pointed only at 019 `submit_return`), passes after. `npm test` 209/209, `npm run build` passes. PGlite (scratchpad, not in repo): base schema + 004–007, 009–020 load; 020 verify query true; `submit_return` as admin succeeds twice in a row (→ pending_approval). Not reproducible locally: pg_safeupdate itself (no local Supabase).
**Commit**: `e3ff522` (pushed to main 2026-11-30; migration 020 run on production by the owner the same day, verify query returned true)


## 2026-11-30 — AMC Report (Excel) And One-Off Stock Reset Script
**What**: (1) New admin button **AMC Report (Excel)** on Parties downloads a real `.xlsx` with three sheets: AMC Customers (rate, refill day, this month's refill status, last refill, bills / received / balance), Refill History, AMC Bills. (2) New script `supabase-scripts/reset-all-stock-to-zero.sql` sets Total Stock, Sell Qty and Installed Qty to 0 for every product so fresh stock can be added through Purchases.
**Why**: Client requests 2026-11-30: "Excel report format download of AMC data" and "make inventory count zero, we will add new fresh stock for tracking from now on". Owner chose "everything to 0" (Sell Qty and Installed Qty too).
**Impact**: Report: read-only, no schema change; Parties header for admins now has two buttons. Reset: production data change, **run on production 2026-11-30 by the owner: 0 products left non-zero, 106 products in `stock_reset_backup_20261130`, 88 "Stock reset to zero" Inventory Log lines** (first blocked, as designed, by 3 open sessions; closing them exposed ISSUE-027). The owner runs it in the Supabase SQL editor (steps in the file). It refuses to run while any Daily Operations session is requested / out / waiting for return approval, a rental is active, or a stock adjustment is pending; it writes one `adjustment` Inventory Log line per product whose Total Stock was not 0 (performed_by NULL → shows "System"), keeps a backup table `stock_reset_backup_20261130` (RLS on, no policies) and has an UNDO block.
**Files Changed**: `js/utils/xlsx.js` (NEW), `js/utils/amc-report.js` (NEW), `js/pages/parties.js`, `js/help/sections/customers.js` (new guide `parties-amc-report`), `public/help/parties-amc-report-button.webp` (NEW), `public/help/parties-add-party-button.webp` (re-shot), `scripts/help-screenshots/specs/customers.mjs`, `supabase-scripts/reset-all-stock-to-zero.sql` (NEW), `tests/amc-report.test.js` (NEW), `knowledge-base/amc.md` (NEW), `README.md`, `decisions.md`, `stock-workflows.md`, `testing.md`, `active-context.md`
**Tests**: `npm test` 207/207 (+13 in `tests/amc-report.test.js`: CRC-32, Excel date serials, escaping / typed cells / frozen header / filters, sheet-name rules, report rows and statuses, demo created_at fallback, Parties button hidden from sellers, admin download parsed back with CRCs checked by Node zlib). `npm run build` passes. Workbook opened with openpyxl (values, number formats, frozen pane, filter, bold header). Browser (demo `?demo=week`, admin): button downloads `amc_report_2026-11-30.xlsx` with Fern Spa (Done) and Hotel Rivera (Due today, 1 bill ₹2,500, Fixed AMC Rate Yes). Reset script: PGlite harness in the session scratchpad (not in repo), 24/24 — blocked by each open state with nothing changed, legacy `flagged` sessions do not block, all products incl. inactive zeroed, log lines equal the change, backup + RLS, second run refused, UNDO restores.
**Commit**: `48b8c1c` (pushed to main, live on Cloudflare 2026-11-30: Parties bundle has `btn-amc-report`, help screenshot served; reset run 2026-11-30 by the owner: 0 products left non-zero, 106 products in `stock_reset_backup_20261130`, 88 "Stock reset to zero" Inventory Log lines)

## 2026-11-19 — Any Return: Say How Many Came Back, Name Only The Rest
**What**: The return form for an "Any <category>" line is now two plain steps: **1. How many came back?** (one number, no types) and **2. only for pieces that did not come back**: which product and what happened (used for a customer / installation / other work, or lost). One counter: "X came back + Y named = Z of N" with plain messages; Submit locked until "✓ All accounted for". Approve Return / Session Details show "N came back · any type" and the named pieces under it.
**Why**: Owner tested the first version on production and found it confusing (one row read "Black Touch: 8 returned, 2 lost" with no way to say which 2 were missing, and the counter said "All named" with no product picked). Owner rule: pieces that came back don't need a type.
**Impact**: Migration 019 (run by the owner in production 2026-11-19) replaces only `submit_return`: an Any line accepts a line-level `returned_quantity` (unnamed) and `breakdown` becomes optional. Returned pieces move no stock (Any lines never took them off a product); named pieces work as before. `reportableItems()` now keeps unnamed returned pieces as one "Any <Category>" row, so reports never lose or double count them. Old deployed UI keeps working on 019; the new form needs 019 (on 018 it is refused as "not accounted for" — no data damage).
**Files Changed**: `migrations/019_any_unnamed_returns.sql` (NEW), `js/supabase.js` (demo `submit_return`), `js/utils/field-stock.js` (`reportableItems`, new `unnamedReturned`), `js/pages/daily-operations.js` (return form, session tables, wording), `js/utils/stock-picker.js`, `js/pages/dashboard.js`, `js/pages/products.js` (wording), `css/styles.css`, `js/demo/demo-week.js`, `js/help/sections/*.js` + re-shot screenshots, `scripts/help-screenshots/specs/*.mjs`, tests below, `knowledge-base/category-issue.md`, `decisions.md`, `README.md`, `active-context.md`
**Tests**: `npm test` 194/194, `npm run build` passes. New/rewritten: `tests/category-issue.test.js` (+3: all came back unnamed; 8 back + 2 lost; bill + used + unnamed rest; missing breakdown now refused by the count, not the shape — deliberate change), `tests/daily-ops-return.test.js` (Any section rewritten for the two-step form: auto empty row, pick-which / what-happened messages, payload shape, came-back > issued, approve/view display), `tests/any-lines-reporting.test.js` (+1 ledger keeps unnamed returned as one Any row), `tests/demo-week.test.js`. PGlite harness 170/170 with 019 applied (all-returned, 8+2 lost, fractional / negative / short counts). Browser (demo): Neha's Any 6 return (3 came back, Black Touch sold on a bill, Rose lost, Lavender used) submitted and approved through the UI — each named product −1, unnamed returned no change, hold released.
**Commit**: `4a59391` (pushed to main, live on Cloudflare 2026-11-19; migration 019 run first)

## 2026-11-19 — "Any <Category>" Issues, Bills From Field Stock, New Issue Window
**What**: Staff can take stock out as **Any <category>** (e.g. any 10 refills) and name the type of every piece on the return (returned / used / sold / lost — must add up exactly). Bills can be recorded **From field stock**, so goods sold from the bag are not taken off stock twice (ISSUE-023). New Issue / Request Stock window: search, category chips, stock badges, out-of-stock greyed out, steppers, kg hint, live over-stock checks, summary.
**Why**: Client request: issue by category without naming products, while keeping per-product inventory correct; owner decided every piece must be named on return (no "unknown"), any category is allowed, sellers can request Any lines, field sales get a Sold option linked to a bill.
**Impact**: Migration 018 (run by the owner 2026-11-19): new columns `checkout_items.category_id` / `parent_item_id`, `checkout_usage.sale_id` + reason `sold`, `sales.checkout_session_id`; `record_sale` gains an 11th parameter (old overload dropped); new `get_category_holds()`; seller INSERT policy on `checkout_items` tightened to own `pending_issue` sessions and no child rows. Any lines don't change product stock until the return is approved (held against the category). Every reader of `checkout_items` must skip split Any lines (`reportableItems`). Field bills write no inventory transaction. Old deployed UI keeps working on 018.
**Files Changed**: `migrations/018_category_issue_and_field_sales.sql` (NEW), `js/supabase.js` (demo RPCs), `js/utils/field-stock.js` (NEW), `js/utils/stock-picker.js` (NEW), `js/utils/helpers.js`, `js/pages/daily-operations.js`, `js/pages/sales.js`, `js/pages/reports.js`, `js/pages/products.js`, `js/pages/dashboard.js`, `css/styles.css`, `js/demo/demo-week.js`, `js/help/sections/*.js`, `public/help/*.webp` (15 new, 49 re-shot), `scripts/help-screenshots/specs/*.mjs`, tests (below), `knowledge-base/category-issue.md` (NEW), `README.md`, `decisions.md`, `known-issues.md`, `sales-billing.md`, `stock-workflows.md`, `testing.md`, `help-centre.md`, `active-context.md`
**Tests**: `npm test` 189/189 (was 126): NEW `tests/category-issue.test.js` (23), `tests/daily-ops-issue.test.js`, `tests/sales-field-stock.test.js` (10), `tests/any-lines-reporting.test.js` (8); extended `daily-ops-return`, `demo-week`, `help-page`. `npm run build` passes. Migration 018 verified on PGlite: 156/156 checks (contract, RLS as `authenticated`, stock = opening + transactions). Browser (demo build, `?demo=week`): issued Any 10 refills + 1 Rose via the new window (Rose 24 → 23, refills held); Neha's Any return with an auto-filled Sold line submitted and approved through the UI (Black Touch 27 → 26, Pleasure unchanged); dashboard held line shown.
**Commit**: `5dd7b76` (pushed to main and live on Cloudflare Pages 2026-11-19)

- Work split: contract (SQL + demo + helper) first, then four parallel agents with fixed file ownership (Daily Ops UI, Sales, Reports/Products/Dashboard, PGlite verification), then a Help agent.
- Verification found and fixed (SQL + demo): Sold allocation followed request order instead of item id order; a seller request row with a misleading `category_id` could bypass the hold; a machine installed from an Any line could be refused at approval (installation now counted back first).
- Demo week now includes Imran's Any-8-refills day (2 Rose sold on a field bill, 1 Green Apple lost and classified) and Neha out today with Any 6 refills and a field bill.
- Logged ISSUE-026 (sellers' old UPDATE policies on checkout rows) and the ISSUE-024 root cause (`.main-content` min-width).

## 2026-11-01 - In-App Help Centre: 161 Searchable Guides With Screenshots
**What**: New **Help** page (last menu item for admins and sellers): 7 topics, 161 step-by-step guides and common-questions articles, 166 screenshots, live search, "Guides for the page you were on", screenshot zoom, `g h` shortcut. Also fixed the sidebar menu buttons rendering with browser-default borders.
**Why**: Owner asked for a tutorial for every action with screenshots, searchable, inside the system for everyone, so anyone asking "how do I…?" finds the answer.
**Impact**: New lazy-loaded page and ~4.8 MB of WebP images in `public/help/` (loaded per image). `navigateTo` now passes the previous page to Help. Nav CSS fix changes how every menu item looks (was: grey bordered boxes; now: flat items as designed). No data or RPC changes.
**Files Changed**: `js/pages/help.js` (NEW), `js/help/index.js` (NEW), `js/help/sections/*.js` (NEW, 7 files), `public/help/*.webp` (NEW, 166), `scripts/help-screenshots/` (NEW: harness + 7 specs), `js/main.js`, `js/keyboard-shortcuts.js`, `css/styles.css`, `tests/help-page.test.js` (NEW), `knowledge-base/help-centre.md` (NEW), `README.md`, `decisions.md`, `known-issues.md`, `testing.md`, `active-context.md`
**Tests**: `npm test` 126/126 (+25 in `tests/help-page.test.js`: content integrity, search ranking for common questions, seller filtering, rendering). `npm run build` passes; main bundle 488 kB, Help chunk 269 kB. Browser (demo build): admin and seller start page, search → article, topic view, zoom, phone layout checked via headless screenshots; 0 page errors after fixing a crash in the topic list found during that check.
**Commit**: `c2ea460` (pushed to main and deployed to Cloudflare Pages 2026-11-01)

- Six writer agents drafted one topic each against a shared style guide; every screenshot was generated by `scripts/help-screenshots/shoot.mjs` from `?demo=week` data and looked at.
- Search ranks title > keywords > summary > body, matches word forms, ignores "how do I…" words, and boosts titles that read like the query.
- Writers' bug findings logged as ISSUE-020 – ISSUE-025 (inactive users can log in; seller Add Party vs RLS; Total vs Current stock in Daily Ops/Sales; possible double deduction for field sales; phone overflow; smaller issues).

## 2026-10-22 - Staff Daily Ledger Fixes Found In The Demo Week
**What**: (1) Staff Daily Ledger crashed (blank report) when a staff member had a numeric id; (2) the ledger counted **rejected** stock requests as issued stock.
**Why**: Found while showing the `?demo=week` ledger. (1) demo `insert` replaced caller-supplied ids with its counter, so demo accounts created via Settings or the demo week got numeric ids and `a.staffId.localeCompare` threw; (2) rejected requests also have status `flagged`, and the ledger included every flagged session (Imran's rejected 60-piece request showed as "68 pcs issued").
**Impact**: (1) demo mode only — demo `insert` now keeps a caller-supplied text id (like Supabase auth UUIDs), so demo accounts behave like real ones. (2) also production: ledger now counts a flagged session only if a return was submitted (`checkin_time` set); rejected requests no longer inflate Issued.
**Files Changed**: `js/supabase.js`, `js/demo/demo-week.js`, `js/pages/reports.js`, `tests/demo-week.test.js`
**Tests**: `npm test` 101/101 (+2: ledger builds for the week with a staff filter on a new account and Imran's day-1 Green Apple = 8 issued; accounts keep text ids). Both fail without their fix. `npm run build` passes. Browser: ledger renders for all 5 staff with 0 console errors.
**Commit**: see git log

## 2026-10-22 - Demo Week Simulation (?demo=week) + Keep Return Notes History
**What**: Demo build can load a realistic working week: open the demo with `?demo=week`. Five new accounts (Priya Mehta — admin/manager; Kunal Desai, Neha Joshi, Imran Shaikh, Sonal Trivedi — staff; demo passwords admin123 / seller123) plus the existing demo users run the last 5 working days (Sundays skipped) through the app's own db/RPC functions with the clock set to each day. Also fixes return notes being overwritten on resubmit (ISSUE-019, migration 017).
**Why**: Owner wants a lived-in system to show the client, using every feature; the simulation surfaced ISSUE-019.
**Impact**: Demo mode only for the simulation (separate lazy-loaded chunk, refuses to run against Supabase). `submit_return` now appends notes — production needs migration 017.
**Files Changed**: `js/demo/demo-week.js` (NEW), `js/main.js` (loader), `js/supabase.js` (demo submit_return notes), `migrations/017_keep_return_notes.sql` (NEW), `tests/demo-week.test.js` (NEW), `tests/stock-reconciliation.test.js`, `knowledge-base/*`
**Tests**: `npm test` 99/99 (9 new demo-week tests: dates, logins, stock = opening + logged movements for every product, every feature used, pending work for today); `npm run build` passes (demo-week is its own 13.5 kB chunk); migration 017 verified with PGlite (143 pass; the 1 remaining failure is a harness artifact that also fails without 017). Browser: loaded `?demo=week`, logged in through the UI as Priya, Kunal, Sonal and Imran and checked each view; 0 console errors.
**Commit**: see git log

- Features exercised: accounts, parties (AMC, Free-to-Use, purchased), new product + fragrance edit, purchases (9, 3 suppliers), staff requests, approvals, a rejected request, direct issues, returns with all three usage reasons, 4 machine installations, shortage / wastage / excess classifications, send back + resubmit, sales (GST, cash, AMC fixed-rate, staff-recorded, partial), bill edit, bill delete, collections (partial → paid, promised), rental out/return, damage (damaged, lost, expired), stock adjustments (approved, rejected, pending), AMC refill done.
- Today is left with live alerts: Kunal's pending request, Raj's return with a shortage awaiting approval, Sonal's stock out since yesterday, a pending stock correction, Hotel Rivera's AMC refill due.

## 2026-10-21 - Client Demo Dry Run: Demo Oil Data in kg, Daily Ops Opens on the Right Tab
**What**: Full dry run of the client demo script (purchase → request → approve issue → return with usage → matching + mismatch approval → send back validation → stock adjustment → ledger/performance → stock rules → dashboard) on the demo build. Fixed what didn't flow.
**Why**: Owner is demonstrating the system to the client live.
**Impact**: Demo mode only for the seed fix; Daily Operations tab selection also applies in production.
**Files Changed**: `js/supabase.js` (demo seed), `js/pages/daily-operations.js`, `tests/purchases-page.test.js`, `tests/daily-ops-return.test.js`, `.claude/launch.json` (NEW: `demo` dev server for the browser pane)
**Tests**: `npm test` 90/90 (+3 tab tests); `npm run build` passes. Dry run: every step behaved as designed, 0 console errors, final asset value reconciled.
**Commit**: see git log

- Demo seed oils were still in grams-era values (5000 "kg" at ₹8/kg) — converted like migration 002 (qty and thresholds ÷1000, price ×1000), e.g. Cool Water 5.000 kg at ₹8,000/kg.
- Daily Operations now opens on the tab needing attention (admin: Pending Issue → Pending Return → In Field; staff: In Field → their pending), and after a request / issue / return submit it lands on the tab where that session now is.
- Noted, not changed: product edit button is icon-only (no accessible label); approve modal shows "Matches" twice (difference + status columns); auto title-case turns "3N" into "3n".

## 2026-10-20 - Stock Reconciliation: Purchases, Usage Entry, Cross-Check, Approvals
**What**: Client feature request (10 points): purchase entry with rates; daily issue/return with usage entry; automatic Issued − Returned − Used cross-check with tolerance; mismatch alerts; admin approval of discrepancies and stock adjustments; staff-wise daily ledger; product- and fragrance-wise records; full history.
**Why**: Client needs to see daily per-staff stock differences and control adjustments. Decisions confirmed by the owner are in `stock-reconciliation.md` and `decisions.md`.
**Impact**: Production schema change (migration 016, run and verified by the owner on 2026-10-20). Editing a product's stock now creates an approval request instead of changing stock. Returns with a difference cannot be approved without a classification + note. Pending-return Flag replaced by Send back (ISSUE-016). Settings → Stock Intake replaced by the Purchases page and Settings → Stock Rules.
**Files Changed**: `migrations/016_stock_reconciliation.sql` (NEW), `supabase-schema.sql`, `js/supabase.js` (demo RPCs + store upgrade), `js/utils/helpers.js` (USAGE_REASONS, DISCREPANCY_TYPES, isMachineCategory, localDay; removed unused CONFIG.DEFAULT_DAILY_CONSUMPTION), `js/pages/purchases.js` (NEW), `js/pages/daily-operations.js`, `js/pages/products.js`, `js/pages/reports.js`, `js/pages/dashboard.js`, `js/pages/inventory-log.js`, `js/pages/settings.js`, `js/main.js`, `js/keyboard-shortcuts.js` (`g u` → Purchases), 6 new test files, `knowledge-base/*` (new `stock-reconciliation.md`)
**Tests**: `npm test` 87/87 (49 new across `stock-reconciliation`, `purchases-page`, `daily-ops-return`, `products-adjustments`, `reports-ledger`, `dashboard-reconciliation`); `npm run build` passes; migration 016 verified with PGlite (143 checks) and in production with the footer queries.
**Commit**: see git log

- Built in parallel by five agents with strict file ownership against a contract written first (`stock-reconciliation.md` + demo RPCs + contract tests); integrated and re-verified in the main session.
- Demo store auto-upgrades old localStorage data (new tables, tolerances, fragrance pre-fill); `demo.insert/update` no longer crash on a missing table (adding an Installation in demo mode used to throw).
- Fragrances pre-filled from product names in production (79 products); owner to review on the Products page.
- Post-deploy smoke test on production (read-only): all 7 affected pages render, 56 Supabase requests with 0 failures, 0 JS errors, Stock Rules shows 0.01 / 0. Found "Green  Apple" (double space from a product name) duplicating a fragrance filter option → fragrance whitespace is now collapsed on save and in the demo pre-fill (regression test in `stock-reconciliation.test.js`); existing row fixed with `update products set fragrance = regexp_replace(fragrance, '\s+', ' ', 'g') where fragrance ~ '\s{2,}';`.

## 2026-10-20 - Dashboard Low-Stock Alerts Use Current Stock
**What**: Dashboard "Low Stock Alerts" now compare Current Stock (Total − Sell Qty − Installed Qty) against the threshold instead of Total Stock, and show that figure.
**Why**: Owner request. Free-install machines never go through Sales and installs don't reduce Total Stock, so the Dashboard was counting machines at client sites as warehouse stock and could miss real shortages. The Products page already used Current Stock.
**Impact**: Only products with non-zero Sell/Installed Qty can change alert status (today AUTOMATIC DISPENCER 329 vs threshold 150 and BIG DIFFUSER 129 — neither alerts). Refills/oils are unaffected (both fields 0).
**Files Changed**: `js/utils/helpers.js` (new `availableStock()`), `js/pages/dashboard.js`, `js/pages/products.js` (4 inline copies of the formula replaced by the helper), `tests/dashboard-low-stock.test.js` (NEW), `knowledge-base/*`
**Tests**: 4 new tests; the alert test fails against the old `dashboard.js` and passes with the fix. `npm test` 38/38, `npm run build` passes.
**Commit**: see git log

## 2026-10-20 - Migration 015: Drop Old Sale RPC Overloads; Cloudflare Go-Live
**What**: Added `migrations/015_drop_old_sale_overloads.sql`; production confirmed live on Cloudflare Pages.
**Why**: A live-DB check showed migrations 002–014 are applied, but `record_sale`/`update_sale` each exist twice (010 version + 011/012 version with `p_sale_type`), and the new versions were never revoked from PUBLIC/anon (ISSUE-015).
**Impact**: None for the app (it always sends `p_sale_type`). After 015 runs, only the current functions exist, callable by `authenticated` only.
**Files Changed**: `migrations/015_drop_old_sale_overloads.sql` (NEW), `.gitignore`, `knowledge-base/*`
**Tests**: No automated test added because the change is SQL-only and the suite runs against demo mode; the migration ends with a verification query. `npm test` 34/34 unchanged.
**Commit**: see git log

- Cloudflare Pages project `narmada-inventory` live at https://narmada-inventory.pages.dev; owner confirmed admin login and Create User.
- Owner rotated the admin password, turned Supabase GitHub "Deploy to production" off, and set the Auth Site URL.

## 2026-10-20 - Move Off Vercel: Supabase Edge Function + Cloudflare Pages; KB Refresh; Sidebar Escaping
**What**: Replaced the Vercel serverless function with a Supabase Edge Function, prepared the app for Cloudflare Pages, escaped the sidebar user name, and brought the knowledge base up to date.
**Why**: Production has been down since 2026-07-23 (Vercel Hobby team paused, ISSUE-009); the KB was stale since 2026-06-10; the sidebar rendered `full_name` unescaped (ISSUE-014).
**Impact**: Settings → Create User now calls the `create-user` Edge Function and fails until it is deployed and `ALLOWED_ORIGINS` includes the site origin. `api/create-user.js` is gone (moved to the Recycle Bin locally; recoverable from git).
**Files Changed**: `supabase/functions/create-user/handler.js` (NEW), `supabase/functions/create-user/index.ts` (NEW), `supabase/config.toml` (NEW), `api/create-user.js` (REMOVED), `js/pages/settings.js`, `js/main.js`, `js/error-tracking.js`, `tests/create-user-function.test.js` (NEW), `tests/app-shell.test.js` (NEW), `knowledge-base/*` (README, architecture, future-scope, changelog, decisions, known-issues, testing, sales-billing, active-context, deployment NEW)
**Tests**: `npm test` 34/34 pass (22 existing + 11 create-user handler + 1 app shell); `npm run build` passes. The app-shell test was confirmed to fail against the unfixed `main.js`.
**Commit**: see git log

- Edge Function logic is runtime-agnostic (`createHandler({ env, createClient })`) and keeps the old behavior: admin JWT + role check, validation, best-effort 5 req/IP/min, CORS allow-list (now from the `ALLOWED_ORIGINS` secret).
- `settings.js` uses `supabase.functions.invoke('create-user')` and reads the error body from `error.context`.
- Removed a plain-text production admin password from the 2026-04-24 entry (ISSUE-010); the password still needs rotating.
- KB: README directory map/setup/migration order/quick facts, architecture tables and RPC signatures, future-scope CSV + runbook, real commit hashes for "Pending" entries, new `deployment.md`, hosting ADR, ISSUE-009…014.
- Investigated and withdrew a suspected bug: below-price sales to Free-to-Use parties are intentional (documented in `sales-billing.md`); no server-side price floor added.

## 2026-07-23 - Increased AMC Day Limit to 31
**What**: Increased the AMC Day selection limit from 28 to 31.
**Why**: Client requested to be able to select dates up to the 31st for AMC refill reminders.
**Files Changed**: `js/pages/parties.js`, `js/pages/collections.js`, `supabase-schema.sql`, `migrations/014_amc_day_limit_31.sql` (NEW)
**Commit**: `2248559`

- Changed the dropdown loop in `parties.js` to iterate up to 31.
- Updated the sort dropdown label from '1st → 28th' to '1st → 31st'.
- Updated placeholder texts in `collections.js` from '28th' to '31st'.
- Updated `amc_day` CHECK constraint in `supabase-schema.sql` to allow up to 31.
- Created `014_amc_day_limit_31.sql` migration file to apply the constraint change.

## 2026-07-15 - Added Sell Qty & Installed Qty to Products
**What**: Added two new fields (`sell_qty`, `installed_qty`) to the products table, modal forms (Add/Edit), table view, and CSV export.
**Why**: Client needs to track sell quantity and installed quantity per product alongside existing stock fields.
**Files Changed**: `supabase-schema.sql`, `migrations/013_product_qty_fields.sql` (NEW), `js/supabase.js`, `js/pages/products.js`, `tests/demo-rpc.test.js`, `knowledge-base/architecture.md`
**Tests**: `npm test` passed 22/22.
**Commits**: `a0119d4` (fields), `7ff1978` (Total/Current Stock relabel)

- Added `sell_qty DECIMAL(12,3)` and `installed_qty DECIMAL(12,3)` columns to `products` table (schema + migration 013).
- Updated demo store seed data with `sell_qty: 0, installed_qty: 0` for all 22 products.
- Added input fields to Add/Edit Product modal with validation (≥0) and dynamic unit labels (pieces/kg).
- Added columns in table view between "Warehouse Stock" and "Deployed".
- Added to CSV export headers and row data.
- Added test case verifying insert/update persistence of these fields.
- Follow-up commit `7ff1978`: relabelled `current_stock` as "Total Stock" in the Products UI and added a display-only "Current Stock" = Total Stock − Sell Qty − Installed Qty (grid, table, modal live calc, CSV). Not stored; see `architecture.md` → products.

---

## 2026-07-14 - Added Counts to Sale Filters
**What**: Added count numbers next to the filter labels on the Sales page (e.g., "Free to Use (14)").
**Why**: Client requested to see the number of items that fall under each filter category directly on the buttons.
**Files Changed**: `js/pages/sales.js`
**Commit**: `8bc6801`

- Computed counts for 'All', 'GST', 'Cash', 'Free to Use', and 'Purchased' based on the active `sales` array.
- Injected these counts into the inner HTML of their respective filter buttons.

---

## 2026-07-13 - Added Free to Use and Purchased Filters
**What**: Added "Free to Use" and "Purchased" filters to the Sales page.
**Why**: Client requested to filter sales by party's machine type, specifically separating "Free to Use" sales from all other sales ("Purchased").
**Files Changed**: `js/pages/sales.js`
**Commit**: `d6df7ab`

- Added `data-machine-type` attribute to sale rows in the UI to facilitate filtering.
- Added two new filter buttons to the Sales page: "Free to Use" and "Purchased".
- "Free to Use" filter displays sales where the party's `machine_type` is `free_to_use`.
- "Purchased" filter displays all sales where the party's `machine_type` is NOT `free_to_use` (including actual purchased, walk-in, or no machine).
- Updated the CSV export logic to respect the new filters appropriately.

---

## 2026-07-10 - Sale Type (GST / Cash) Feature
**What**: Added a Sale Type field to categorize sales as GST Sale or Cash (Kaccha) Sale, with one-click filtering on the Sales page.
**Why**: Client needs to quickly separate GST-billed sales from cash/kaccha sales for accounting and tax reporting purposes.
**Files Changed**: `js/pages/sales.js`, `js/supabase.js`, `supabase-schema.sql`, `migrations/011_sale_type.sql` (NEW)
**Tests**: `npm test` passed 21/21; `npm run build` passed.
**Commits**: `70cffd1` (sale type), `a76e5cf` (amount reset on pending), `c118ba6` (migration 012 followup sync), `5702545` (Sales CSV export)

- Added `sale_type` column (`TEXT NOT NULL DEFAULT 'gst'`, CHECK `IN ('gst', 'cash')`) to the `sales` table.
- Updated `record_sale` and `update_sale` Postgres RPCs to accept and persist `p_sale_type`.
- Updated demo-mode RPC handlers in `supabase.js` with identical `p_sale_type` support + validation.
- Record Sale modal: new Sale Type dropdown (GST Sale / Cash Kaccha Sale) alongside payment fields.
- Edit Bill modal: pre-selects the existing sale type, allows changing it.
- Sales table: new "Type" column with color-coded badges (blue = GST, amber = Cash).
- Filter bar: pill-shaped buttons — All Sales, GST Sales, Cash (Kaccha) — for instant client-side row filtering.
- Existing sales default to 'gst' for backwards compatibility.
- Fixed `amount_received` reset to 0 in UI when switching payment status to pending.
- **Migration 012**: Dropped non-negative constraint on `payment_followups.amount_collected`.
- **Migration 012**: `update_sale` now automatically creates a correction row in `payment_followups` if `amount_received` changes, keeping the Collections page Total Collected perfectly in sync with Admin edits.
- **CSV Export Feature**: Added "Export CSV" button to the Sales page. It dynamically respects the active filter (All, GST, or Cash) and exports the exact subset of rows displayed to a timestamped CSV file, preserving all formatting and characters.

---

## 2026-07-06 - Fix Reports Stock Valuation Bug
**What**: Fixed an `activeInstalls is not defined` reference error on the Reports Stock Valuation tab.
**Why**: A previous migration changed how deployed machines are tracked (now using `parties.machine_counts` instead of an `installations` array in this specific context), which caused a crash when rendering the 'Deployed (Free-to-Use)' stat card.
**Files Changed**: `js/pages/reports.js`
**Commit**: `7af0c6c`

- Replaced the missing `activeInstalls` variable with dynamic calculation of `totalDeployedMachines` and `ftuParties` directly from the active `parties` data.
- The 'Deployed (Free-to-Use)' stat card now correctly shows the total number of machines and locations.

---

## 2026-07-06 - Export Products to CSV
**What**: Added a CSV export button on the Products page.
**Why**: Allows the user to download a comprehensive list of all active products, including stock levels, categories, unit prices, and deployed Free-to-Use machine counts, directly into a spreadsheet for external reporting or auditing.
**Files Changed**: `js/pages/products.js`
**Commit**: `84c4acd`

- Added an "Export" button to the Products page header toolbar.
- Implemented client-side CSV generation that formats raw product and stock data (Warehouse vs. Deployed) into an easily consumable format.
- Uses native `Blob` and URL creation to instantly trigger the download without requiring a backend endpoint.

---

## 2026-06-11 - Enforce AMC Fixed Price in Edit Bill
**What**: Added AMC fixed price toggle and total capping to the Edit Bill modal.
**Why**: Client requested that when editing a bill for a party with an active AMC, the total bill amount should not exceed the fixed AMC price, matching the behavior of the Record Sale modal.
**Files Changed**: `js/pages/sales.js`
**Commit**: `00f0d82`

- Added `isAmcSale` toggle to `openEditSaleModal` that automatically checks if the original sale total matched the party's AMC rate.
- Capped the `totalAmount()` to the AMC rate when `isAmcSale` is active.
- Added logic to automatically prorate line items when submitting the edited bill with an active AMC, ensuring atomic database consistency.

---

## 2026-06-11 - Allow Discount for Free to Use Machines
**What**: Modified sales validation to allow selling items below stock value to parties with 'Free to Use' machines.
**Why**: Client requested to allow the discount anyway, bypassing the strict unit price enforcement.
**Files Changed**: `js/pages/sales.js`
**Commit**: `89be5a1`

- Changed the blocking error to a non-blocking warning toast when price is below unit price for a 'Free to Use' machine in `Record Sale` and `Edit Bill` flows.

---

## 2026-06-10 — Products Page + Reports: Deployed Column Always Visible
**What**: Products page (grid + table) now shows Free-to-Use deployed count per product. Reports Stock Details table always shows Deployed/Location columns (no longer conditional).
**Why**: Client wants clear visibility on every product card and table row of what's in the warehouse vs deployed at customer sites.
**Impact**: Products page now fetches installations + parties data (parallel). No schema change.
**Files Changed**: `js/pages/products.js`, `js/pages/reports.js`
**Tests**: UI-only. Build passes, 21/21 tests pass.
**Commit**: `e48b88e`

- Products grid cards: teal badge "🚛 X deployed" with hover tooltip showing party names
- Products table view: "Stock" → "Warehouse Stock", new "Deployed" column with teal badges or "—"
- Reports Stock Details: Deployed + Location columns always shown (not conditionally hidden)
- Legend (🟠 Warehouse · 🟢 Deployed) always visible in Reports header

---

## 2026-06-10 — Stock Valuation: Warehouse vs Deployed Breakdown
**What**: Reports → Stock Valuation tab now shows full warehouse vs Free-to-Use deployed breakdown in both the doughnut chart and stock details table.
**Why**: Client needs clear visibility into how much stock is in the warehouse vs deployed at Free-to-Use customer sites.
**Impact**: No migrations. Adaptive UI — extra columns/chart slices/stat card only appear when there are active FTU installations.
**Files Changed**: `js/pages/reports.js`.
**Tests**: No new automated test — UI presentation change. Build passes, 21/21 tests pass.
**Commit**: `57d9460`

- Chart: renamed to "Asset Value by Category", adds a teal "Deployed (Free-to-Use)" slice when FTU value > 0, tooltips show % breakdown
- Table: "Stock" column renamed to "Warehouse"; "Deployed" column with teal badge + "Location" column showing party names appear conditionally
- New stat card: "Deployed (Free-to-Use)" with teal icon showing installation/location counts
- Table header: color-coded legend (🟠 Warehouse / 🟢 Deployed) when deployed data exists

---

## 2026-06-10 — Asset Valuation: Free-to-Use Machines Included
**What**: Dashboard and Reports "Total Stock Value" renamed to "Total Asset Value" and now includes Free-to-Use deployed machines in the valuation. Purchased machines remain excluded.
**Why**: Client needs stock/asset valuation to reflect actual ownership — Free-to-Use machines are still company assets even though they're deployed at customer locations.
**Impact**: No migrations. The asset value stat card now shows a breakdown: `Warehouse: ₹X · Deployed: ₹Y`.
**Files Changed**: `js/pages/dashboard.js`, `js/pages/reports.js`.
**Tests**: No new automated test — UI presentation change. Build passes, 21/21 tests pass. Manually verified: value correctly sums warehouse stock + active FTU installations.
**Commit**: `e3fb68d`

- Dashboard: added `installations` to the `Promise.all` fetch batch, computes `ftuDeployedValue` from active installations where party `machine_type === 'free_to_use'`
- Reports stock tab: same logic added to `renderStockReport`
- Both display a subtitle showing warehouse vs deployed breakdown

---

## 2026-06-10 - Free to Use Machine Pricing Validation
**What**: Added validation to prevent selling items below stock value to parties with 'Free to Use' machines.
**Why**: Client requested that if a machine is free to use, the sale price of refills/items cannot be deducted from (be less than) the Total Stock Value (unit price) to ensure costs are recovered.
**Files Changed**: `js/pages/sales.js`
**Commit**: `005322d`

- Added validation in `Record Sale` modal when adding items.
- Added validation in `Edit Bill` modal when adding new items and when updating prices of existing items inline.
- Shows error toast and prevents saving if price is below product unit price for 'Free to Use' machines.

---

## 2026-05-29 - Data Consistency Hardening
**What**: Hardened bill edit/delete, sales validation, payment collections, stock workflows, RLS, schema constraints, demo parity, and tests.
**Why**: The detailed review found remaining ways for stock, sales, sale_items, payment followups, and audit rows to diverge under bad input, partial failures, or concurrent admin actions.
**Impact**: Requires running `migrations/010_data_consistency_hardening.sql` in live Supabase before relying on the deployed UI. Migration 010 supersedes 009 for consistency hardening but is safe to run after 009.
**Files Changed**: `migrations/010_data_consistency_hardening.sql`, `supabase-schema.sql`, `js/supabase.js`, `js/pages/sales.js`, `js/pages/collections.js`, `js/pages/daily-operations.js`, `js/pages/products.js`, `js/pages/settings.js`, `js/pages/damage-loss.js`, `js/pages/rentals.js`, `js/pages/dashboard.js`, `tests/demo-rpc.test.js`, `knowledge-base/*`
**Tests**: `npm test` passed 21/21; `npm run build` passed.
**Commit**: `65c89b0`

- Added hardened production RPCs for sales, bill edits/deletes, payment followups, stock intake, damage/loss, rentals, admin immediate checkout, and product stock adjustment.
- Locked direct `sale_items` writes behind RPCs, detached `payment_followups` during sale deletion, and added non-negative/positive-value database guard constraints.
- Moved remaining browser stock writes and non-atomic collection updates to transactional RPC calls.
- Expanded demo RPC parity and Vitest coverage for invalid sale shapes, collection validation, linked-sale party mismatch rejection, stock intake, damage/loss, rentals, admin issue, stock adjustment, and followup-safe delete.
- Documented the new stock workflow subsystem and updated architecture/decision notes.

---

## 2026-05-29 - Data Consistency Code Review
**What**: Reviewed sales billing, stock mutation, cleanup, RLS/schema, collection, and admin-save consistency risks.
**Why**: User requested a detailed review with emphasis on data consistency after Edit Bill/Delete Bill and sales cleanup work.
**Impact**: No source code behavior changed; KB now records open risks that should be fixed before treating all stock/payment flows as fully atomic.
**Files Changed**: `knowledge-base/known-issues.md`, `knowledge-base/active-context.md`, `knowledge-base/architecture.md`, `knowledge-base/sales-billing.md`, `knowledge-base/changelog.md`
**Tests**: `npm test` passed 11/11; `npm run build` passed.
**Commit**: `2817874`

- Logged ISSUE-004 through ISSUE-008 covering delete-with-followups, direct stock writes, production `record_sale` validation, collection atomicity, and ignored Supabase error objects.
- Marked architecture atomicity documentation as partially aspirational until all legacy direct stock flows move to RPCs.

---

## 2026-05-29 - Edit Bill, Delete Bill Fix, and 18000 Sales Cleanup Script
**What**: Added admin Edit Bill UI, bill delete actions, atomic `update_sale` RPC support, delete-sale schema fix, and one-off SQL cleanup scripts for sales-data reset.
**Why**: Client requested editing bills after creation, deleting bills without errors, and clearing previous 18000 sales entries without changing stock/party data.
**Impact**: Requires running `migrations/009_edit_bill_and_delete_fix.sql` in the live Supabase project before deploying the UI. The one-off cleanup scripts are destructive and should be run manually only after previewing the matching rows.
**Files Changed**: `js/pages/sales.js`, `js/pages/inventory-log.js`, `js/supabase.js`, `tests/demo-rpc.test.js`, `migrations/009_edit_bill_and_delete_fix.sql`, `supabase-scripts/clear-18000-sales-data.sql`, `supabase-scripts/clear-all-sales-data-preserve-stock.sql`, `supabase-schema.sql`, `knowledge-base/*`
**Tests**: `npm test` passed (11 tests). `npm run build` passed. Browser smoke tested local Sales record/edit flow on `http://127.0.0.1:5173`.
**Commits**: `5e3b7bc` (Edit Bill + delete fix + 18000 cleanup script), `b9bc269` (all-sales cleanup script)

- Sales table now shows explicit `Edit Bill` and delete buttons for admins.
- Edit Bill can change party, sale date, line items, quantities, prices, payment status, amount received, due date, and notes.
- `update_sale` restores old item stock, replaces line items, deducts edited items, updates the sale header, and writes `sale_edit_restore` / `sale_edit` audit rows atomically.
- Delete fix allows `sale_delete` audit rows and keeps delete stock restoration transactional.
- Added manual Supabase cleanup scripts for deleting exact-18000 sales or all current sales without touching product stock.

---

## 2026-05-29 - Knowledge Base Testing Documentation
**What**: Added the missing testing guide and updated KB navigation/status for the current test setup.
**Why**: Tests already exist, so the required `knowledge-base/testing.md` file and test-framework decision needed to be documented for future sessions.
**Impact**: Documentation-only. Future agents now have explicit commands, coverage expectations, and a recorded demo-mode caveat.
**Files Changed**: `knowledge-base/testing.md`, `knowledge-base/README.md`, `knowledge-base/decisions.md`, `knowledge-base/known-issues.md`, `knowledge-base/changelog.md`, `knowledge-base/active-context.md`
**Tests**: `npm test` passed (9 tests). `npm run build` passed.
**Commit**: `5e3b7bc` (committed together with Edit Bill)

- Documented Vitest + happy-dom test conventions and current demo RPC coverage.
- Added `testing.md` to the README reading order and Quick Facts.
- Logged the existing demo-mode `record_sale` rollback caveat as ISSUE-002.

---

## 2026-05-22 — Sidebar Logo + Category Stock Summary
**What**: Replaced sidebar emoji+text branding with company logo PNG. Added stock summary bar to Products page.
**Why**: Client requested total stock visibility per category without manual row-summing. Logo swap for proper branding.
**Impact**: No migrations needed. Products page now shows aggregate unit stock (pcs) and liquid stock (kg) above the grid/table. Updates dynamically when category filter changes.
**Files Changed**: `js/main.js`, `js/pages/products.js`, `css/styles.css`, `public/logo.png` (NEW), `public/logo.svg` (DELETED).
**Tests**: No automated test added — UI-only change with no new business logic. Manually verified summary totals match individual product stocks.
**Commits**: `d1df94b`, `5351598`, `8da72b3`, `7ea27e9`

- Sidebar brand: replaced `🌿` emoji + "Narmada Essence" / "Inventory Manager" text with `<img src="/logo.png">`. Logo served from `public/` (Vite static asset).
- Products page: `stockSummaryHtml()` computes unit vs liquid totals from filtered list, renders pill-shaped chips in a summary bar above grid/table views.
- CSS: `.stock-summary-bar` + `.stock-summary-chip` styles — card-bg container with rounded pill chips.

---

## 2026-05-14 — Future-Scope Sweep: UX/A11y, Tech Debt, Security
**What**: Worked through the future-scope.md backlog in three categories, three commits.
**Why**: Closing the long tail of items that don't individually justify a session but collectively shape the project's polish and operational readiness.
**Impact**: Two new migrations (007, 008) — user must run both. No behavior changes for existing data. Dashboard is faster (single Promise.all). Save buttons + modals + shortcuts give the app a more polished feel. Session expiry no longer leaves users staring at silent errors.
**Files Changed**: `api/create-user.js`, `css/styles.css`, `js/main.js`, `js/supabase.js`, `js/utils/helpers.js`, `js/keyboard-shortcuts.js` (NEW), `js/error-tracking.js`, `js/pages/dashboard.js`, `js/pages/products.js`, `migrations/007_decimal_precision.sql` (NEW), `migrations/008_storage_bucket_policy.sql` (NEW), `supabase-schema.sql`.

### UX / Accessibility (commit `338e8b9`)
- `helpers.js`: `skeletonHTML(variant, count)` returns shimmer placeholders for card / table / list shapes.
- `styles.css`: skeleton + shimmer animation (respects `prefers-reduced-motion`), `.skip-to-content` link, `.sr-only` utility, `.shortcuts-list` grid.
- `main.js`: "Skip to main content" link as first focusable element. Sidebar nav uses real `<button>` elements with `aria-current="page"` on the active item. Brand icon / logout get appropriate `aria-hidden` / `aria-label`.
- `keyboard-shortcuts.js` (NEW): `?` help, `n` new, `/` focus search, `g d/p/s/c/r/i/l` page navigation. Doesn't intercept while typing in inputs or while a modal is open.
- Deferred: i18n / Hindi-Gujarati translation (multi-day).

### Tech Debt (commit `bba30aa`, requires migration 007)
- **Migration 007** (NEW): widens quantity columns from `DECIMAL(12,2)` to `DECIMAL(12,3)` on products, checkout_items, stock_intakes, inventory_transactions, damage_reports. Liquid stock now keeps gram precision instead of silently rounding 4.567 kg → 4.57 kg.
- `helpers.js generateId()`: uses `crypto.randomUUID()` when available; `.slice` fallback replaces deprecated `.substr`. Same fix for image filename in `products.js`.
- `dashboard.js`: 9 sequential round-trips → single `Promise.all` of 9 parallel fetches; removed duplicate parties / products / completions fetches. ~3-4× faster on typical RTT.
- `supabase.js saveStore()`: catches `QuotaExceededError`, surfaces a one-time toast + console error. Previously silent.
- `supabase.js getAll()`: module-level cache (60s TTL) for plain `getAll('categories')` + `getAll('profiles')`. Auto-invalidated on insert/update/delete to those tables.
- Deferred: TypeScript migration (multi-day, low payoff at current scale).

### Security (this commit, requires migration 008)
- `helpers.js dbOp()`: detects expired-session errors (`PGRST301`, status 401, JWT-related messages) and triggers a single "Session expired" toast + page reload. Idempotent so a flurry of 401s doesn't stack toasts.
- `api/create-user.js`: in-memory rate limit (5 requests/IP/minute), returns 429 with `Retry-After` header. Best-effort across warm Vercel instances; defense-in-depth alongside the existing admin JWT check.
- **Migration 008** (NEW): tightens `product-images` storage bucket — 5 MB file_size_limit + allowed_mime_types restricted to image/png/jpeg/jpg/webp/gif. Was client-side-only validation; now enforced at the Supabase Storage layer.
- Deferred: Content Security Policy (needs `window.navigateTo` event-delegation refactor first; documented in future-scope).

---

## 2026-05-14 — Operational Hardening: Tests, Error Monitoring, Cleanup
**What**: Set up the missing operational scaffolding identified in the project review — automated tests for the business-logic RPC layer, env-gated Sentry error monitoring, dead-code cleanup, and a structured future-scope document.
**Why**: Stock-mutation logic was correct but untested; production errors went unnoticed unless reported by users; deferred items were drifting into TODO comments instead of being captured.
**Impact**: No behavioral changes to the running app. New `npm test` + `npm run test:watch` scripts. Sentry activates only when `VITE_SENTRY_DSN` is set (zero bundle cost otherwise via dynamic import).
**Files Changed**: `package.json`, `package-lock.json`, `vitest.config.js` (NEW), `tests/demo-rpc.test.js` (NEW), `js/error-tracking.js` (NEW), `js/main.js`, `js/utils/helpers.js`, `knowledge-base/future-scope.md` (NEW), `knowledge-base/active-context.md`. Deleted: `src/` (unused Vite starter scaffolding).

### Testing
- **Vitest 3.2 + happy-dom 20.9** installed (happy-dom upgraded past `<= 20.8.8` RCE advisory)
- `tests/demo-rpc.test.js` — 9 passing tests covering record_sale (happy path + insufficient-stock + multi-item), adjust_stock (positive + negative-guard), approve_issue (happy + insufficient), approve_return, delete_sale (cascade + stock restore + audit log). Runs in ~11ms.
- These tests exercise the same `db.rpc('name', { params })` shape that production uses, so they validate both demo-mode behavior AND the interface contract that the production Postgres functions must satisfy.

### Error Monitoring
- New module `js/error-tracking.js`: `initErrorTracking()`, `setErrorUser()`, `reportError()`, `reportMessage()`. All no-ops if `VITE_SENTRY_DSN` is unset.
- Sentry SDK is dynamically imported only when DSN is configured — no bundle cost for default deployments.
- Wired into:
  - `main.js` boot — global `error` and `unhandledrejection` listeners
  - `main.js` post-login — `setErrorUser({id, role})`
  - `helpers.js:dbOp` — every DB-error or thrown promise reports to Sentry alongside the existing toast/console path
- Activation: sign up at sentry.io (free tier = 5K events/month), create a Browser-JavaScript project, set `VITE_SENTRY_DSN` in Vercel env vars (Production scope).

### Cleanup
- `src/main.js`, `src/counter.js`, `src/style.css`, `src/assets/*` — deleted. Real entry is `js/main.js`; the leftover Vite starter scaffolding had been confusing the directory structure.

### Knowledge Base
- New file: **`knowledge-base/future-scope.md`** — single source of truth for deferred work. Items grouped into Operations, Functional, Security, Tech Debt, UX, and Reporting. Each has rationale + trigger condition.
- `active-context.md` updated with this batch's completion + a House Style Reminders section extended for tests / error tracking.

---

## 2026-05-14 — Review Round 2 Polish: CONFIG, currency rounding, withSaving, focus-trap
**What**: Closed the four near-term follow-ups left in `active-context.md` after the main review batch.
**Why**: Consistency, double-click protection, accessibility, and removing magic numbers from business logic.
**Impact**: No DB changes. No behavioral changes for existing data. Save buttons now disabled while a request is in flight (no more duplicate sales from double-clicks). Modal keyboard navigation now works.
**Files Changed**: `js/utils/helpers.js`, `js/supabase.js`, `js/pages/{dashboard,collections,daily-operations,sales,settings,damage-loss,installations,parties,rentals,products}.js`

### CONFIG object
- `helpers.js` exports `CONFIG` with 5 named thresholds:
  - `EXPIRY_WARN_DAYS` (60), `UPCOMING_REFILL_DAYS` (7),
  - `PAYMENT_DUE_SOON_DAYS` (7), `PAYMENT_URGENT_DAYS` (3),
  - `DEFAULT_DAILY_CONSUMPTION` (30)
- 7 magic-number sites replaced in dashboard, collections, daily-operations

### Currency rounding (`roundCurrency`)
- New helper: `Math.round(n * 100) / 100` — matches DB `DECIMAL(12,2)`
- Applied at DB-write boundaries: sale-save (grandTotal + amtRcvd), edit-sale-save (totalAmount + amountReceived), visit-save (newReceived), fu-save (newReceived)
- `demoRpc.record_sale` rounds the computed total inline so demo + production stay byte-equal

### Save-button consistency (`withSaving`)
- New helper: disables button + shows spinner for the duration of an async save, then restores. `btn.isConnected` check in `finally` handles the modal-close case cleanly.
- Applied to **all 13 save handlers** across 8 page files (sales ×2, collections ×2, settings ×4, damage-loss, installations, parties, rentals, products)
- Removes the double-click → duplicate sale class of bugs entirely
- Stripped manual `saveBtn.disabled = true` / `saveBtn.innerHTML = ...` reassignment from 4 places that were managing this themselves

### Modal accessibility (focus-trap in `createModal`)
- Captures previously-focused element on open; restores it on close
- Autofocuses first text input after a one-tick layout delay
- Traps Tab / Shift+Tab inside the modal
- Closes on Escape (document-level listener cleaned up on close)
- Adds `role="dialog"`, `aria-modal="true"`, `tabindex="-1"` to the modal element

---

## 2026-05-14 — Code Review Round 2: Atomicity, Pagination, Security
**What**: Actioned a thorough code review pass. Closed five critical issues spanning security, correctness under concurrency, and silent data truncation.
**Why**: Pre-scaling hardening — before adding more concurrent users or growing past the Supabase 1000-row REST default.
**Impact**: Required running `migrations/005_refill_completions_rls.sql` and `migrations/006_atomic_operations.sql` in Supabase (both applied). Stock writes are now race-safe; multi-step sale/approval/return operations commit as a single transaction.
**Files Changed**: `api/create-user.js`, `js/main.js`, `js/supabase.js`, `js/utils/helpers.js`, `js/pages/{dashboard,sales,collections,inventory-log,reports,daily-operations}.js`, `supabase-schema.sql`, `migrations/005_refill_completions_rls.sql` (NEW), `migrations/006_atomic_operations.sql` (NEW)

### Security
- **CORS pinned** on `/api/create-user` (was `*`) — allowlist for Vercel prod URL + localhost variants
- **Hard-fail in production builds** if `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` missing — prevents silent fallback to demo mode with the public README credentials
- **Toast/modal XSS hardened**: `showToast` and `createModal` now use `textContent` for user-derived strings; `content`/`footer` remain HTML by design (caller responsibility — must `esc()` user data inside)
- **`refill_completions` RLS scoped** (migration 005): `WITH CHECK (true)` replaced with `completed_by = auth.uid()::text`; delete restricted to admin or row owner

### Atomicity (migration 006)
- Five Postgres functions added: `adjust_stock`, `record_sale`, `approve_issue`, `approve_return`, `delete_sale`
- Each runs in a single transaction — partial-write recovery is no longer needed
- `adjust_stock` enforces non-negative result atomically: TOCTOU races on `current_stock` are eliminated
- Client now calls `db.rpc(name, params)` which dispatches to `supabase.rpc()` in production or to local `demoRpc` handlers in demo mode (same call sites work in both)
- Refactored sites: `sales.js` record-sale (was 2N+1 round trips → 1), `sales.js` delete-sale, `daily-operations.js` approve-issue, `daily-operations.js` approve-return

### Reliability / Pagination
- Added `db.fetchAllPaged(table, options)` — chunked 1000-row fetch for aggregations that span a full table
- Applied to high-volume reads in `dashboard`, `sales`, `collections`, `inventory-log`, `reports`, `daily-operations`
- Dashboard recent-activity uses `limit:20` for display (no aggregation involved)
- `db.getAll` extended with `options.eq` for server-side equality filtering
- **Inventory Log** rewritten with server-side pagination: 50 rows/page, Prev/Next buttons, type filter via `.eq()`. Works correctly at 100k+ entries.

### Schema
- `supabase-schema.sql` synced with cumulative state: `image_url` on products, `sales` without dropped legacy `product_id`/`quantity`/`unit_price` columns, `sale_items` + `refill_completions` tables added with indexes, `installations` added to RLS ENABLE block + policy
- New deployments now succeed by running `supabase-schema.sql` followed by migrations 002→003→004→005→006 in order

---

## 2026-05-13 — Refill Completion Tracking (refill_completions table)
**What**: Refill reminders now persist until manually marked "Done". Overdue refills show in a red card above today's list.
**Why**: Client reported missed refills when sellers are outstation — reminders vanished when the date passed with no way to track.
**Impact**: Requires running `migrations/004_refill_completions.sql` in Supabase. Dashboard now shows 3 buckets: Overdue (red), Today (green), Upcoming (blue).
**Files Changed**: `dashboard.js` (both admin + seller views), `supabase.js` (demo store), `migrations/004_refill_completions.sql` (NEW)

- **refill_completions table**: `party_id + month + year` unique — one completion per party per month
- **Overdue bucket**: Parties where `amc_day < today` and no completion this month — shows "X days overdue" in red
- **Done button**: Both admin and seller get ✅ Done button on each refill. Inserts completion record and refreshes dashboard
- **Auto-clear on month rollover**: New month = no completions yet = all reminders reappear naturally
- **Seller view**: Call + Done buttons side by side on each refill item

---

## 2026-05-12 — Multi-Item Sales System (sale_items table)
**What**: Migrated from single-product-per-sale to multi-item bill/invoice architecture with new `sale_items` table.
**Why**: Client needs sellers to record full orders (multiple products per bill) on the spot, with same-product quantity merging.
**Impact**: Requires running `migrations/003_multi_item_sales.sql` in Supabase before deploying. `sales` table loses `product_id`, `quantity`, `unit_price` columns — data migrated to `sale_items`. Sellers now have Sales page access (add-only).
**Files Changed**: `sales.js` (major rewrite), `collections.js` (5 refs updated), `reports.js` (3 refs updated), `main.js` (+1 nav item), `supabase.js` (demo store), `migrations/003_multi_item_sales.sql` (NEW)

- **sale_items table**: `id, sale_id (FK→sales), product_id (FK→products), quantity, unit_price, line_total, created_at`
- **Sales modal**: Multi-item add flow with party info card (contact, machine, custom rates), running item list, grand total
- **Same product merging**: Adding same product at same price increments quantity (×2, ×3...) instead of duplicate rows
- **Party info card**: Shows phone, address, machine type, custom category rates when party selected
- **Seller access**: Sellers see Sales in nav, can add sales, see only their own sales, no edit/delete
- **Collections**: Updated 5 `product_id` references to use `sale_items` lookup with `saleProductName()` helper
- **Reports**: Revenue-by-product and fast/slow movers now iterate `sale_items` instead of `sales.product_id`
- **Stock deduction**: Consolidated per-product across all line items before deducting, with inventory_transactions per product
- **Edit modal**: Shows read-only items list, allows payment/date/total edits. Delete restores stock for all items

## 2026-05-10 — Seller Experience: Dashboard, Parties, Refills
**What**: Redesigned seller account with dedicated Dashboard (upcoming refills), Parties access (add-only), and kept Collections.
**Why**: Sellers need to see their daily refill schedule and add new parties on the field without admin involvement.
**Impact**: Seller sidebar now shows 4 items instead of 3. No DB changes required.
**Files Changed**: `main.js`, `dashboard.js`, `parties.js`

- **Dashboard**: Sellers see today's refills + next 7 days schedule with Call buttons (no checkout history)
- **Parties**: Sellers can view full party list + add new parties (simplified form: name, phone, address, notes)
- **Parties (admin)**: Edit button hidden for sellers. Admin-only fields (AMC, pricing, machine config) only shown to admins
- **Nav**: Seller sidebar: Dashboard → Daily Operations → Collections → Parties

## 2026-05-09 — Migrate Liquid Stock from Grams to KG (Direct Storage)
**What**: Switched all liquid product data from internal grams storage to direct KG storage. Removed all UI conversion logic.
**Why**: Conversion-at-boundary approach was error-prone (25+ conversion calls across 6 files). Direct KG storage is simpler — what you see = what's stored.
**Impact**: Requires running `migrations/002_grams_to_kg.sql` ONCE in Supabase before deploying. After migration, all liquid values in DB are in KG and ₹/kg.
**Files Changed**: `helpers.js`, `products.js`, `sales.js`, `daily-operations.js`, `parties.js`, `settings.js`, `migrations/002_grams_to_kg.sql` (NEW)

- Removed `kgToGrams()` and `gramsToKg()` helper functions entirely
- `formatWeight(kg)` now takes KG directly (no division)
- `formatPricePerUnit(price)` now takes ₹/kg directly (no multiplication)
- All form inputs/outputs pass values through without conversion
- Migration SQL handles: products, sales, checkout_items, stock_intakes, inventory_transactions, party custom_category_rates

## 2026-05-07 — Installations Page + Per-Category Machine Quantities
**What**: Added dedicated Installations page for tracking machines deployed at party locations. Also added per-category Qty inputs on party form.
**Why**: Client needs to track which machines are installed where, when they were installed, and how many — without price info.
**Files Changed**: `installations.js` (NEW), `main.js`, `parties.js`, `supabase-schema.sql`

### Features Added
- **Installations page**: New sidebar item under Operations. Shows: Party, Machine, Model Number, Qty, Installation Date, Status (Active/Removed/Replaced)
- **Add/Edit/Remove** installations with full CRUD
- **Stats cards**: Active Locations count + Total Machines Deployed
- **Per-category Qty on parties**: Every category row now has a Qty input (not just machines)

### DB Migration (run in Supabase SQL Editor)
```sql
CREATE TABLE installations (
  id SERIAL PRIMARY KEY,
  party_id INTEGER REFERENCES parties(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  installation_date DATE NOT NULL,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'removed', 'replaced')),
  removed_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE installations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all for authenticated" ON installations FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE parties ADD COLUMN IF NOT EXISTS machine_counts JSONB;
ALTER TABLE parties DROP COLUMN IF EXISTS machine_count;
```

## 2026-04-28 — Machine Type, Sale Editing, Stock Validation & UI Fixes
**What**: Added machine type tracking (purchased/free-to-use) on parties, editable sale records, stock validation on issue approval, searchable party combobox, category management UI, and multiple bug fixes.
**Why**: Client requested machine deployment tracking, admin needed to edit sales, and stock approval had no checks allowing 0-stock approvals.
**Files Changed**: `parties.js`, `sales.js`, `daily-operations.js`, `products.js`, `rentals.js`, `supabase-schema.sql`

### Features Added
- **Machine Type on Parties**: Three options — No Machine, Purchased (green badge), Free to Use (blue badge = monthly visits required)
- **Editable Sale Records**: Click any sale row to edit qty, price, payment status, notes. Stock auto-adjusts on qty change. Delete restores stock.
- **Category Management UI**: "Categories" button on Products page opens modal to add/rename/delete categories
- **Searchable Party Combobox**: Sale modal party field is now typeable with autocomplete dropdown (supports walk-in customers)
- **Dynamic Stock Labels**: Product form shows "grams" or "pieces" based on selected category type

### Bug Fixes
- **Stock validation on issue approval**: Approve button is disabled + greyed out when insufficient stock. Shows shortfall per item. Re-checks at click time to prevent race conditions.
- **Admin direct issue blocked** when stock is 0 or insufficient
- **Seller request warns** if requesting more than available (can still submit for admin review)
- **Rental dropdown empty**: Was using hardcoded category_id 1/2 — now filters by category name pattern
- **Party dropdown z-index**: Dropdown was rendering behind form fields — fixed with z-index + solid white background

### DB Migration (run in Supabase SQL Editor)
```sql
ALTER TABLE parties ADD COLUMN IF NOT EXISTS machine_type TEXT DEFAULT 'none' CHECK (machine_type IN ('none', 'purchased', 'free_to_use'));
```

### Design Decision: Liquid Units
- All liquid products measured in **grams** everywhere (stock, checkout, sales, price)
- Price is ₹/gram (e.g., ₹0.80/g instead of ₹800/litre)
- Reason: sellers weigh on scales daily — grams is the natural unit, avoids gram↔litre conversion errors

## 2026-04-24 — Issue → Return → Admin Approval System
**What**: Complete rewrite of Daily Operations into a 4-step approval workflow
**Why**: Stock should only be deducted/restored with admin confirmation. Sellers need to track their own field stock.
**Files Changed**: `daily-operations.js`, `dashboard.js`, `main.js`, `supabase-schema.sql`

### Flow
1. **Seller requests stock** → status = `pending_issue` → stock NOT deducted
2. **Admin approves issue** → stock deducted → status = `checked_out`
3. **Seller submits return** (with weights) → status = `pending_approval` → stock NOT restored
4. **Admin approves return** → stock restored → status = `checked_in`

### Key Changes
- Sellers can now access Daily Operations page (see own sessions, request stock, submit returns)
- Admin-created issues are auto-approved (immediate stock deduction)
- New `pending_issue` and `pending_approval` statuses in `checkout_sessions`
- New `approved_by` UUID and `approved_at` TIMESTAMPTZ audit columns
- Dashboard shows "Pending Approvals" card with counts + Review buttons
- Flagging available at both issue and return stages

### DB Migration (run in Supabase SQL Editor)
```sql
ALTER TABLE checkout_sessions DROP CONSTRAINT IF EXISTS checkout_sessions_status_check;
ALTER TABLE checkout_sessions ADD CONSTRAINT checkout_sessions_status_check 
  CHECK (status IN ('pending_issue', 'checked_out', 'pending_approval', 'checked_in', 'flagged'));
ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES profiles(id);
ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
```

---

## 2026-04-24 — Code Review Fixes: Error Handling + Schema Sync + DRY Cleanup
**What**: Added error handling to ALL DB write operations, centralized `esc()` into helpers.js, synced SQL schema with live database
**Why**: Code review found silent failures on DB errors, duplicate code in 10 files, and schema file was missing 8+ columns & 1 table
**Files Changed**: ALL 12 page files, `helpers.js`, `supabase-schema.sql`

### Error Handling
- Created `dbOp()` wrapper in helpers.js — catches errors, shows toast notification, logs to console
- Wrapped every `db.insert()`, `db.update()`, `db.delete()` call across all pages
- Save buttons re-enable on failure so users can retry

### DRY Cleanup
- Removed 10 duplicate `esc()` / `escapeHtml()` function definitions
- Now exported from `helpers.js` as `esc` and `escapeHtml` (alias)

### Schema Sync (supabase-schema.sql)
- Added `parties.amc_active`, `parties.amc_day`, `parties.amc_rate`, `parties.custom_category_rates`
- Added `sales.payment_method`, `sales.amount_received`, `sales.expected_payment_date`
- Added `payment_followups` table (12 columns)
- Added seller read access RLS for `parties`, `sales`, `payment_followups`
- Added seller insert policy for `payment_followups`

---

## 2026-04-24 — Category-Based Pricing (Replaces Per-Product Pricing)
**What**: Pricing is now set per-category, not per-product. Set "Diffuser Oil = ₹1500" and ALL oil fragrances auto-use ₹1500.
**Why**: Clients change fragrances monthly but the rate stays the same for the category
**Files Changed**: `parties.js`, `sales.js`

### How It Works
- Party modal: checkboxes for each category with rate input
- Sales modal: looks up product's `category_id` against party's `custom_category_rates` JSONB
- `custom_category_rates` format: `{"4": 1500, "3": 350}` (category_id → price)

---

## 2026-04-24 — Per-Party Custom Product Pricing
**What**: Each party can have custom AMC rate + custom product prices. Admin picks which products a party uses and sets individual rates.
**Why**: Different clients get different rates — not all parties use all products
**Files Changed**: `js/pages/parties.js`, `js/pages/sales.js`, `js/pages/collections.js`

### Features
- Party modal: AMC rate field + dynamic "Add Product" picker with per-product price input
- Only selected products get custom rates (others = not applicable)
- Sales page: auto-fills custom price when party+product selected (gold highlight = custom rate)
- Collections: auto-fills AMC rate when seller selects party in Log Visit
- Admin role: monitor-only in Collections (no Log Visit button)

### Database Changes
```sql
ALTER TABLE parties ADD COLUMN IF NOT EXISTS amc_rate NUMERIC DEFAULT 0;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS custom_product_rates JSONB;
```

---

## 2026-04-24 — RLS Policy Fix for Seller Access
**What**: Fixed Row-Level Security policies so sellers can read parties, sales, and write payment_followups
**Why**: Sellers couldn't see party dropdown or log visits because RLS was admin-only
**Files Changed**: Supabase SQL policies (no code changes)

### RLS Changes
- `parties`: Sellers can now READ (needed for Collections dropdowns), admin-only for write
- `sales`: All authenticated users can READ/INSERT/UPDATE (sellers log sales and update payments)
- `payment_followups`: All authenticated users can READ/INSERT
- `inventory_transactions`: All authenticated users can READ/INSERT

---

## 2026-04-24 — AMC Monthly Refill Scheduling
**What**: Added AMC mode to parties with monthly recurring refill reminders on dashboard
**Why**: Parties have fixed refill dates (e.g. A on 12th, B on 15th) — need automatic monthly reminders
**Files Changed**: `js/pages/parties.js`, `js/pages/dashboard.js`, `js/main.js`

### Features
- Party modal: AMC toggle + refill day selector (1st–28th)
- Parties table: Shows AMC day, highlights today's visits in green ("📍 TODAY")
- Dashboard: "Today's AMC Refill Worklist" card at top with party details
- Dashboard: "Upcoming Refills (7 Days)" card showing next week's schedule
- Seller nav: Added Collections to sidebar

### Database Changes
```sql
ALTER TABLE parties ADD COLUMN IF NOT EXISTS amc_active BOOLEAN DEFAULT false;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS amc_day INTEGER;
```

---

## 2026-04-24 — Payment Collections & Follow-up System
**What**: Full payment tracking module with visit-based follow-ups and dashboard reminders
**Why**: Sellers visit customers and need to log payment status (pending/received/promised) with due dates
**Files Changed**: `js/pages/collections.js` (NEW), `js/pages/sales.js`, `js/pages/dashboard.js`, `js/main.js`

### New: Collections Page (`collections.js`)
- 4 stat cards: Total Pending, Due Soon (3 days), Overdue, Collected Today
- 3 tabs: Pending Payments, Overdue, Follow-up History
- **Update Payment modal**: status (pending/partial/paid/promised), payment method (cash/UPI/bank/cheque), amount collected, expected date, visit notes
- Auto-calculates balance, prevents over-collection

### Updated: Sales Page
- Added fields: payment method, amount received, expected payment date
- Pending/partial fields auto-show/hide based on payment status selection
- New "Pending Amount" stat card
- Due date + overdue indicator in sales table

### Updated: Dashboard
- New "Payment Reminders" card between expiry alerts and recent activity
- Shows overdue (red), due soon (amber), and no-date-set payments
- "Collect" button links to Collections page

### Database Changes (run in Supabase SQL Editor)
```sql
ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS amount_received NUMERIC DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS expected_payment_date DATE;
CREATE TABLE payment_followups (...);
```

---

## 2026-04-24 — Product Image Upload
**What**: Added image upload to product create/edit via Supabase Storage
**Why**: Admin wants to see product photos in the catalog
**Files Changed**: `js/pages/products.js`

### Features
- Drag-and-drop or click-to-upload (max 5MB)
- Live preview before saving
- Stored in `product-images` Supabase bucket (public)
- Grid view shows product image instead of generic icon
- Table view shows 36x36 thumbnail
- Graceful fallback to flask/box icon if no image or load error

### Database Changes
```sql
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
INSERT INTO storage.buckets (id, name, public) VALUES ('product-images', 'product-images', true);
-- + RLS policies for public read, authenticated write
```

---

## 2026-04-24 — Production Deployment + Secure Seller Creation API
**What**: Deployed to Vercel + connected live Supabase database
**Why**: Move from demo localStorage to real persistent database
**Files Changed**: `api/create-user.js`, `js/pages/login.js`, `js/pages/settings.js`, `js/supabase.js`, `supabase-schema.sql`

### Deployment Details
- **Vercel URL**: `https://inventory-management-pi-opal.vercel.app/`
- **Supabase Project ID**: `jnfykpicpttvnihgsckt`
- **Region**: Mumbai (ap-south-1)
- **Admin login**: `admin@narmadaessence.com` (password removed 2026-10-20 — it was committed here in plain text and must be rotated)

### Supabase Setup Notes
- Creating users via raw SQL INSERT into `auth.users` does NOT work — missing `auth.identities` record causes 500 errors
- Always create users through **Supabase Dashboard → Authentication → Add User** or via the **admin API** (`auth.admin.createUser`)
- The `handle_new_user` trigger auto-creates a `profiles` row with default role `seller` — must manually UPDATE to `admin` if needed
- Trigger uses `ON CONFLICT DO NOTHING` and `SET search_path = public` to avoid schema errors

### Features Added
- **Serverless API** (`api/create-user.js`): Secure endpoint using `SUPABASE_SERVICE_ROLE_KEY` for admin-only seller account creation
- **Login page**: Removed demo credentials, replaced with "Contact your administrator" message
- **Settings → Users**: "Add Seller" button now calls the serverless API in production mode, falls back to localStorage in demo mode
- **Exported `supabase` client** from `supabase.js` so other modules can access auth session tokens

### Environment Variables (Vercel)
| Key | Purpose |
|-----|---------|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Public anon key (client-side) |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret admin key (server-side only, for `api/create-user.js`) |

### Seeded Data
- 5 unit products (Decor, Black Touch, Lavender, Green Apple refills + White Automatic Dispenser)
- 3 liquid products (Cool Water, Royal Oud, Cherry Blossom diffuser oils)
- 5 categories (Automatic Dispenser, Smart Diffuser, Dispenser Refill, Diffuser Oil, Room Cream)

---

## 2026-04-24 — Initial Platform Build
**What**: Complete inventory management platform built from scratch
**Why**: Client (Narmada Essence, Surat) needed warehouse management for daily seller operations
**Files Changed**: All files created from scratch

### Features Implemented
- **Login** — Email/password auth with demo mode (localStorage)
- **Dashboard** — Stat cards, low stock alerts (configurable threshold per product), expiry tracking, recent activity feed
- **Products** — Full CRUD with grid/table view, search, category filter, soft delete
- **Daily Operations** — Seller checkout/checkin workflow with consumption flagging (>threshold alerts)
- **Sales** — Record sales with automatic stock deduction, payment status tracking (paid/partial/pending)
- **Parties** — Customer directory with total revenue per party
- **Rentals** — Machine rental tracking with overdue detection, return processing
- **Damage & Loss** — Report damaged/lost/expired inventory with stock deduction
- **Inventory Log** — Full audit trail of all stock movements, filterable by type
- **Reports** — Custom date range, 4 tabs: Sales Report (bar chart), Stock Valuation (doughnut), Seller Performance, Fast/Slow Movers
- **Settings** — User management (CRUD + activate/deactivate), category management, stock intake

### Architecture Decisions
- SPA router (vanilla JS) — no framework overhead for a simple app
- Demo mode with localStorage — allows full testing without Supabase setup
- Every stock mutation creates an `inventory_transactions` record for audit trail
- XSS prevention via `escapeHtml()` / `esc()` on all user-rendered data
- Role-based access: admin sees all pages, seller sees only their checkouts

### Theme Change
- Started with dark theme, switched to light mode per client preference
- Clean white backgrounds, amber/gold brand accents, subtle shadows
- Mobile responsive with sidebar toggle at 768px breakpoint

## 2026-04-24 — Cleanup
**What**: Removed old transcription scripts (transcribe.py, translate.py, transcript files)
**Why**: No longer needed — were used for initial client meeting transcription
**Files Changed**: Deleted transcribe.py, translate.py, transcript_*.txt
