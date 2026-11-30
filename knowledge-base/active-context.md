## Current Status
**Last Updated**: 2026-11-30
**Last Agent Session**: 2026-11-30 — AMC Report (Excel) live (`48b8c1c`). Owner tried the stock reset: blocked (correctly) by 3 open sessions (9, 10 pending return; 15 in field, all darpan). Submit Return on 15 failed in production: "DELETE requires a WHERE clause" (ISSUE-027) → migration 020 written, not run yet.
**Test Suite Status**: Pass — `npm test` 209/209 and `npm run build` pass on 2026-11-30 (incl. new `tests/migrations-safeupdate.test.js`). Migration 020 loaded and `submit_return` run on PGlite (scratchpad).

## Next Steps (2026-11-30)
0. **Owner: run `migrations/020_submit_return_safeupdate.sql` in the Supabase SQL editor** (then its verify query → true). Until then no return can be submitted in production (ISSUE-027). Then: session 15 Submit Return → Approve Return; sessions 9 and 10 Approve Return; STEP 2 of the reset script all 0; STEP 3; STEP 4.
1. ~~Commit and push~~ — done 2026-11-30 (`48b8c1c`, live). Owner can check the AMC Report button on Parties as admin.
2. Owner: before the stock reset, finish / approve / reject all open Daily Operations sessions, active rentals and pending stock adjustments; then run `supabase-scripts/reset-all-stock-to-zero.sql` STEP 1 (save as CSV) → STEP 2 (all 0) → STEP 3 → STEP 4 (no rows). Then add the fresh stock through Purchases.
3. After the reset, Dashboard low-stock alerts will show every product until fresh stock is entered — expected.
4. Later, once the new counts are trusted: the backup table `stock_reset_backup_20261130` can be dropped (permanent — ask first).

## Next Steps (2026-11-19 feature)
1. Owner: run the three read-only verification queries at the bottom of migration 018 (expect 4 columns, one 11-arg `record_sale`, 0 holds).
2. Smoke test on production: admin issues "Any Dispenser Refill" to a staff member → field bill from that stock → return (how many came back, name the rest) → approve; check stock per product and that the hold disappears.
3. Tell staff: goods they carry must be billed with **Stock source: Field stock** (otherwise stock comes off twice).
4. Small UI notes from the Help agent (not fixed): "1 pcs" singular everywhere (`formatStock`); seller Low stock window shows "Insufficient stock for X" without numbers (red line in the form has them); kg line over stock shows a negative "after" value; locked field-bill quantity boxes are disabled but look normal.
5. Owner decisions waiting: ISSUE-026 (drop sellers' old UPDATE policies), ISSUE-024 (phone overflow, likely `.main-content { min-width: 0 }`).

## In Progress
- [x] Cloudflare Pages project `narmada-inventory` live at https://narmada-inventory.pages.dev (Git-connected, branch main). Login page renders, no console errors.
- [x] Deploy Edge Function `create-user` to project `jnfykpicpttvnihgsckt` — done 2026-10-20 via CLI (v2, ACTIVE, verify_jwt false). Verified: OPTIONS from localhost → 204 + ACAO; POST without auth → 401 "Unauthorized"; bogus token → 401 "Invalid token".
- [x] `ALLOWED_ORIGINS=https://narmada-inventory.pages.dev` set; preflight from that origin verified. Add a custom domain here too if one is attached later.
- [x] Smoke test 2026-10-20: admin login, Create User, and record → edit → delete sale all confirmed on production.

## Pending User Action
- ~~Run migration 017~~ — done by owner 2026-10-22, verified (`fixed = true`). Production is at migration 017.
- ~~Rotate the production admin password (ISSUE-010)~~ — done by owner 2026-10-20. Consider making the GitHub repo private.
- ~~Supabase GitHub integration "Deploy to production" OFF~~ — done by owner 2026-10-20.
- Review the pre-filled product fragrances on the Products page (guessed from names; typos carry over, machines/accessories have none).
- Decide whether to fix ISSUE-017 (base schema `CHECK (quantity > 0)` on inventory_transactions) — affects fresh databases only.
- ~~Sell Qty meaning (ISSUE-012)~~ — answered 2026-10-20: manual figures for free-install machines; correct as-is.
- ~~Run migration 015~~ — done 2026-10-20, verified (one record_sale + one update_sale). Production is now at migration 015.
- ~~Sales re-test~~ — done 2026-10-20 on production as admin: Bill #132 (walk-in, PLEASURE REFILL, pending ₹0) recorded ×1 → edited ×2 → deleted. Stock 24 → 23 → 22 → 24; sales totals back to ₹200 / 1; Inventory Log shows sale, sale_edit_restore, sale_edit, sale_delete rows. Pending/₹0 was used so no payment_followups correction rows were created.
- ~~Live-DB migration checks~~ — done 2026-10-20: 010–014 all applied in production (sale_type, sell_qty/installed_qty, 010 RPCs, amc_day 1–31, no followup amount check); duplicate record_sale/update_sale overloads found → migration 015. Queries kept for reference:
  ```sql
  select table_name, column_name from information_schema.columns where table_schema='public' and ((table_name='sales' and column_name='sale_type') or (table_name='products' and column_name in ('sell_qty','installed_qty')));
  select proname, pg_get_function_identity_arguments(oid) from pg_proc where pronamespace='public'::regnamespace and proname in ('record_sale','update_sale','record_payment_followup','set_product_stock','admin_issue_stock') order by 1,2;
  select conname, pg_get_constraintdef(oid) from pg_constraint where conname in ('payment_followups_nonnegative_amount','parties_amc_day_check') or (conrelid='public.payment_followups'::regclass and contype='c');
  ```
- ~~Supabase Auth Site URL → https://narmada-inventory.pages.dev~~ — done by owner 2026-10-20 (Redirect URLs left empty; the app only uses email/password sign-in).
- Optional: delete the Vercel project now that Cloudflare is live; tell staff the new URL.

## Next Steps
0. Help centre (2026-11-01): live in production (commit `c2ea460`, Cloudflare deploy verified: Help chunk and screenshots served). Owner decisions waiting: ISSUE-020 (inactive users can log in — High), ISSUE-021 (seller Add Party vs RLS — check live `pg_policies`), ISSUE-023 (how sellers should record field sales). When any screen changes, update its guide and re-shoot (`help-centre.md`).
1. Smoke test the reconciliation flows on production after deploy (purchase, issue → return with usage → mismatch approval, adjustment request → approve).
2. No open issues from the 2026-10-20 session.
3. Done 2026-10-20: Dashboard low-stock alerts use Current Stock via `availableStock()`.

## Do Not Touch
- Do not manually edit `products.current_stock` from browser code; use intent-specific RPCs.
- Do not re-enable direct authenticated writes to `sale_items`.
- Do not run sales cleanup scripts without previewing the rows first.
- Do not re-run anything in `migrations/` or move it under `supabase/migrations/` (ISSUE-011).
- Do not add a Free-to-Use price floor; below-price sales are allowed by client request (`sales-billing.md`).
- Never write credentials into the KB or code.

## House Style Reminders (for future agents)
- New save handlers: use `withSaving(e.currentTarget, async () => { ... })` from `helpers.js`.
- Currency math: round at DB-write boundaries via `roundCurrency()`. Display via `formatCurrency()`.
- Stock mutations: never `db.update('products', ..., { current_stock: ... })` directly. Use one of the higher-level RPCs documented in `stock-workflows.md`.
- Aggregations over high-volume tables: use `db.fetchAllPaged()` or a Postgres aggregate RPC when one exists.
- Magic thresholds: extend `CONFIG` in `helpers.js` rather than inlining.
- User-derived strings: always `esc()` in template HTML; toasts/modal titles use `textContent`.
- New business logic in demo mode parity: mirror production RPCs in `demoRpc` and add tests in `tests/demo-rpc.test.js`.
- Server-side code: Supabase Edge Functions under `supabase/functions/<name>/` with logic in a testable `handler.js`.
- Errors that should reach the operator: surface via `dbOp` or call `reportError` directly.
- Stable lookups (categories, profiles): `db.getAll(table)` is cached for 60s; mutating writes auto-invalidate.
- Deferred items: edit `knowledge-base/future-scope.md` rather than letting them drift.
- New page render: show `skeletonHTML(...)` while data loads.
- New keyboard shortcut: extend `js/keyboard-shortcuts.js`; avoid ad-hoc keydown listeners.
- Sales bill edits: use `db.rpc('update_sale', ...)`.
