# Known Issues

## ISSUE-001: Demo Mode sale_items Cascade Delete
**Status**: ✅ Resolved (2026-05-14)
**Severity**: Low
**Discovered**: 2026-05-12
**Resolved**: 2026-05-14 via `demoRpc.delete_sale` in `js/supabase.js`
**Symptom**: In demo mode (localStorage), deleting a sale did not automatically cascade-delete its `sale_items` entries because localStorage has no FK constraints.
**Root Cause**: localStorage `db.delete()` only deleted from the specified table, not related tables.
**Resolution**: Replaced the manual two-step delete with `db.rpc('delete_sale', { p_sale_id, p_performer_id })`. The demo handler explicitly cascades `sale_items` in localStorage before deleting the sale row, mirroring the Postgres `ON DELETE CASCADE` behavior used in production.

---

## ISSUE-002: Demo Mode record_sale Does Not Fully Roll Back Mid-Loop Failures
**Status**: Resolved
**Severity**: Low
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: In demo mode, a multi-item `record_sale` failure after the sale row is inserted can leave a sale header without matching line items. Production Postgres RPCs run in a transaction and roll back the full operation.
**Root Cause**: The localStorage `demoRpc.record_sale` implementation is not truly transactional; it inserts the sale header before all stock checks and item writes have completed.
**Workaround**: None needed after fix.
**Fix**: Demo mode now validates all line items and stock availability before inserting the sale header or sale_items.
**Regression Test**: `tests/demo-rpc.test.js`

---

## ISSUE-003: Bill Delete Fails Before Sale Delete Audit Type Migration
**Status**: Resolved
**Severity**: High
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: Admin attempts to delete a bill and receives a database error instead of the bill being removed.
**Root Cause**: `delete_sale` writes `inventory_transactions.type = 'sale_delete'`, but production schema before migration 009 may only allow checkout/checkin/sale/rental/damage/stock/adjustment values.
**Workaround**: Run `migrations/010_data_consistency_hardening.sql` before using Delete Bill in production.
**Fix**: Migration 010 widens the transaction type check constraint, recreates `delete_sale`, and supersedes migration 009 for this path.
**Regression Test**: `tests/demo-rpc.test.js`

---

## ISSUE-004: Bill Delete Still Fails When Payment Followups Reference The Sale
**Status**: Resolved
**Severity**: High
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: Admin Delete Bill can still fail for bills that have collection/payment follow-up rows.
**Root Cause**: `payment_followups.sale_id` references `sales(id)` without `ON DELETE CASCADE` or `ON DELETE SET NULL`, while `delete_sale` deletes the sale row without first deleting or detaching followups.
**Workaround**: Run migration 010 in production before relying on app Delete Bill for bills with followups.
**Fix**: Migration 010 changes `payment_followups.sale_id` to `ON DELETE SET NULL` and updates `delete_sale` to detach followups before deleting the sale.
**Regression Test**: `tests/demo-rpc.test.js`

---

## ISSUE-005: Non-Sales Stock Flows Still Use Direct Client-Side Stock Updates
**Status**: Resolved
**Severity**: High
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: Stock can become inconsistent under concurrent admin actions or partial network/database failures outside the Sales RPC path.
**Root Cause**: Daily admin checkout, damage/loss, rentals, returns, product edit stock changes, and stock intake still update `products.current_stock` directly from the browser and then separately insert audit rows.
**Workaround**: Run migration 010 before using the updated deployed UI.
**Fix**: Added transactional RPCs for stock intake, damage/loss, rental out/return, admin immediate checkout, and product stock adjustment; updated UI call sites to use them.
**Regression Test**: `tests/demo-rpc.test.js`

---

## ISSUE-006: Production `record_sale` RPC Lacks Server-Side Input Validation
**Status**: Resolved
**Severity**: High
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: A direct RPC call can create zero-item sales, negative-quantity sales that increase stock, or sales where `amount_received` exceeds the computed total.
**Root Cause**: `migrations/006_atomic_operations.sql` trusts the client for `p_items`, quantities, prices, and `p_amount_received`; the demo RPC has stricter validation than the production SQL.
**Workaround**: Run migration 010 before relying on production validation.
**Fix**: Migration 010 recreates `record_sale` with server-side validation for authentication, payment status, non-empty items, positive quantities, non-negative prices, existing products, and amount-received bounds.
**Regression Test**: `tests/demo-rpc.test.js`

---

## ISSUE-007: Collection Payment Updates Are Not Atomic With Followup Inserts
**Status**: Resolved
**Severity**: Medium
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: Concurrent collection entries, or a failure between followup insert and sale update, can leave `payment_followups` and `sales.amount_received` out of sync.
**Root Cause**: Collections inserts `payment_followups` and then updates `sales.amount_received` in separate browser-side operations using a stale sale value.
**Workaround**: Run migration 010 before relying on the deployed Collections flow.
**Fix**: Added `record_payment_followup` RPC and updated Collections to use it for followup insert + locked sale payment update in one call.
**Regression Test**: `tests/demo-rpc.test.js`

---

## ISSUE-008: Some Admin Save Handlers Ignore Supabase Error Objects
**Status**: Resolved
**Severity**: Medium
**Discovered**: 2026-05-29
**Resolved**: 2026-05-29
**Symptom**: The UI can show success even when Supabase returned `{ error }`, especially in settings/product/refill handlers that do not use `dbOp`.
**Root Cause**: Several handlers await `db.insert` / `db.update` directly; Supabase client failures return an error object instead of throwing, so local `try/catch` does not catch them.
**Workaround**: None needed after deploying this code.
**Fix**: Updated dashboard refill completions, settings users/categories/stock intake, product save/delete, and stock-related flows to use `dbOp` or RPC results before showing success.
**Regression Test**: `npm run build`; behavior also covered indirectly by demo RPC tests for the new RPC-backed flows.

---

## ISSUE-009: Production Site Down — Vercel Hobby Team Paused
**Status**: Resolved
**Resolved**: 2026-10-20 — live at https://narmada-inventory.pages.dev; admin confirmed login and Settings → Create User work in production
**Severity**: Critical
**Discovered**: 2026-10-20
**Symptom**: `inventory-management-pi-opal.vercel.app` and `/api/create-user` return `402 Payment Required` (`X-Vercel-Error: DEPLOYMENT_DISABLED`) since 2026-07-23.
**Root Cause**: The Vercel Hobby team exceeded Fluid Provisioned Memory fair use (most likely another project in the team, "broadcast", since deleted — not confirmed). Paused Hobby teams do not auto-resume.
**Workaround**: None on Vercel without upgrading to Pro.
**Fix**: Code moved to Cloudflare Pages + Supabase Edge Function on 2026-10-20 (see `deployment.md`). Mark resolved once the Cloudflare site is live and Create User is smoke-tested.
**Regression Test**: `tests/create-user-function.test.js` (function logic); deploy smoke test is manual.

---

## ISSUE-010: Production Admin Password Committed To A Public Repo
**Status**: Resolved
**Resolved**: 2026-10-20 — owner rotated the admin password; the old value remains in public git history but no longer works
**Severity**: Critical
**Discovered**: 2026-10-20
**Symptom**: `knowledge-base/changelog.md` (2026-04-24 entry) contained the live admin email and password in plain text. The GitHub repo is public (clones without auth).
**Root Cause**: Deployment notes were written into the KB with credentials.
**Workaround**: None — anyone can read git history.
**Fix**: Password removed from the current file on 2026-10-20. Still required: change the admin password in Supabase (Authentication → Users), and consider making the repo private. Rewriting git history is optional and does not help once a secret has been public.
**Regression Test**: None (process rule: never write credentials into the KB or code).

---

## ISSUE-011: SQL Migrations Are Not Re-Runnable And There Is No Migration History
**Status**: Accepted Risk
**Severity**: High
**Discovered**: 2026-10-20
**Symptom**: Re-running files in `migrations/` against production damages data or security: 002 divides liquid stock by 1000 again, 006 and 009 replace the hardened RPCs from 010–012 with unvalidated versions (006 also re-grants `adjust_stock`), 010 re-adds the non-negative followup constraint that 012 removed, 003/004 fail. A fresh database cannot be built by running `supabase-schema.sql` then 002–014 (002/003 reference dropped `sales` columns).
**Root Cause**: Migrations were written as one-shot SQL-editor scripts; `supabase-schema.sql` was edited in place; no `supabase_migrations` history.
**Workaround**: Apply only new migrations, once, by hand. Keep Supabase GitHub integration "Deploy to production" OFF and never place these files under `supabase/migrations/`.
**Fix**: Baseline with `supabase db pull` before adopting CLI/integration-managed migrations (see `deployment.md`).
**Regression Test**: None.

---

## ISSUE-012: "Current Stock" On Products Page May Double-Count Sales
**Status**: Resolved — by design (owner confirmed 2026-10-20)
**Severity**: Medium
**Discovered**: 2026-10-20
**Symptom**: Products page shows "Total Stock" = `current_stock` and "Current Stock" = `current_stock − sell_qty − installed_qty`. `current_stock` is already reduced automatically by every sale, so if staff also type sold quantities into Sell Qty they are subtracted twice. The Products page low-stock styling uses the derived figure while the Dashboard low-stock alert and sale stock checks use `current_stock`, so they can disagree.
**Root Cause**: `sell_qty`/`installed_qty` (migration 013) are manual numbers with no link to sales or installations; their intended meaning was not specified.
**Workaround**: Treat Sell Qty / Installed Qty as notes only; rely on Dashboard alerts.
**Fix**: No code change. Owner confirmed (2026-10-20): machines (dispensers/diffusers) are installed free at clients and never billed on the Sales page, and installs do not reduce Total Stock, so Current Stock = Total − Sell Qty − Installed Qty is correct for them. Only AUTOMATIC DISPENCER (389/10/50) and BIG DIFFUSER (259/0/130) use these fields; all refills/oils are 0. Rule: never enter Sell Qty for products that are billed through the Sales page. Dashboard low-stock alerts switched to Current Stock on 2026-10-20 (shared `availableStock()` helper), so they now match the Products page.
**Regression Test**: None yet.

---

## ISSUE-013: Migration 012 May Not Remove The Base Schema's Followup Amount Check
**Status**: Accepted Risk — not present in production (verified 2026-10-20: `payment_followups` has no CHECK constraints; `parties_amc_day_check` is 1–31, so 014 is applied). Still affects a database rebuilt from `supabase-schema.sql`.
**Severity**: Medium
**Discovered**: 2026-10-20
**Symptom**: Editing a paid bill back to a lower amount could fail when `update_sale` inserts a negative correction row into `payment_followups`.
**Root Cause**: 012 drops `payment_followups_nonnegative_amount`, but `supabase-schema.sql` declares an inline `CHECK (amount_collected >= 0)` with an auto-generated name, which 012 does not drop. Only databases built from the base schema are affected; production may differ.
**Workaround**: Check live constraints with `select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.payment_followups'::regclass and contype = 'c';`
**Fix**: If an auto-named non-negative check exists in prod, drop it in a new migration.
**Regression Test**: None (demo mode has no constraints).

---

## ISSUE-014: Signed-In User Name Rendered Unescaped In Sidebar
**Status**: Resolved
**Severity**: Low
**Discovered**: 2026-10-20
**Resolved**: 2026-10-20
**Symptom**: A profile `full_name` containing HTML was injected into the sidebar.
**Root Cause**: `renderShell()` in `js/main.js` interpolated `user.full_name`, initials and role without `esc()`.
**Fix**: Wrapped all three in `esc()`.
**Regression Test**: `tests/app-shell.test.js`
---

## ISSUE-015: Duplicate record_sale / update_sale Overloads And Missing anon Revoke
**Status**: Resolved
**Resolved**: 2026-10-20 — owner ran migration 015 in production; verification query returned one row each for record_sale and update_sale
**Severity**: Low
**Discovered**: 2026-10-20
**Symptom**: Production has two versions of each function: the migration 010 ones (no `p_sale_type`) and the 011/012 ones (with `p_sale_type`). Any RPC call that omits `p_sale_type` is ambiguous; the old `update_sale` lacks the 012 followup-correction sync. The new versions are executable by `PUBLIC`/`anon`.
**Root Cause**: 011/012 changed the argument list with `CREATE OR REPLACE`, which creates a new overload instead of replacing; they also skipped 010's REVOKE/GRANT block.
**Workaround**: None needed for the app — `sales.js` always sends `p_sale_type`, and both new functions raise for unauthenticated callers (`Authentication required` / `Only admins can edit sales`).
**Fix**: Migration 015 drops the two old overloads and restores REVOKE from PUBLIC/anon + GRANT to authenticated. Lesson: when adding a parameter to an RPC, `DROP FUNCTION` the old signature in the same migration and repeat the grant block.
**Regression Test**: None automated (SQL-only); verification query at the bottom of migration 015.
---

## ISSUE-016: Flagging A Pending Return Silently Dropped The Returned Stock
**Status**: Resolved (in code; production after migration 016 + deploy)
**Severity**: High
**Discovered**: 2026-10-20
**Resolved**: 2026-10-20
**Symptom**: On Daily Operations, pressing Flag on a "Pending Return" set the session to `flagged` and the returned quantities were never added back to stock — they vanished from inventory with no audit row.
**Root Cause**: `flagSession()` only changed the session status; only `approve_return` restores stock.
**Fix**: Pending returns now have **Send back** (`reject_return`), which returns the session to In Field for the staff member to correct. Discrepancies are handled by classification at approval instead of flagging.
**Regression Test**: `tests/stock-reconciliation.test.js` (reject_return), `tests/daily-ops-return.test.js`
---

## ISSUE-017: Base Schema Rejects Negative Inventory Transactions (Fresh Databases Only)
**Status**: Open
**Severity**: Medium (does not affect production)
**Discovered**: 2026-10-20
**Symptom**: A database built from `supabase-schema.sql` rejects every issue, sale, damage and negative adjustment, because those write negative `inventory_transactions.quantity`.
**Root Cause**: `supabase-schema.sql` still declares `CHECK (quantity > 0)` on `inventory_transactions`; production evidently does not have it (sales and issues work there).
**Workaround**: When building a fresh database, drop that check after running the base schema.
**Fix**: Remove the check from `supabase-schema.sql` after confirming on production with `select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.inventory_transactions'::regclass;`.
**Regression Test**: None (found by the PGlite verification of migration 016).

---

## ISSUE-018: Machine Rule Treats Any Non-Refill/Oil Unit Category As A Machine
**Status**: Accepted Risk
**Severity**: Low
**Discovered**: 2026-10-20
**Symptom**: Products in unit categories whose names don't contain "refill"/"oil" (e.g. Room Cream, accessories such as "battery") count as machines: they got no fragrance pre-fill, and an "installation" usage of them needs a customer and whole numbers and is booked to Installed Qty / Installations on approval.
**Root Cause**: Shared rule (`isMachineCategory`, `is_machine_product`, and the older `isMachineCat` in dashboard/products) is name-based.
**Workaround**: Set fragrance manually on such products; record their usage as "Other work" rather than "Installation".
**Fix**: If it matters, add an explicit `is_machine` flag on categories.
**Regression Test**: `tests/stock-reconciliation.test.js` (machine vs consumable installation)
---

## ISSUE-019: Resubmitting A Sent-Back Return Erased The Send-Back Reason
**Status**: Resolved (migration 017 applied in production 2026-10-22; verified `fixed = true`)
**Severity**: Medium
**Discovered**: 2026-10-22 (5-day demo simulation)
**Resolved**: 2026-10-22
**Symptom**: After an admin used Send back ("Return sent back: <reason>") and the staff member resubmitted, the session notes showed only the new note — the send-back reason was gone from the history.
**Root Cause**: `submit_return` (migration 016 and demo) set `notes` to the submitted note instead of appending.
**Fix**: Demo `submit_return` and migration 017 append the new note after the existing notes (`concat_ws(E'\n', …)`). Verified with PGlite (143 checks incl. full history across submit → send back → resubmit).
**Regression Test**: `tests/stock-reconciliation.test.js` (reject_return resubmit), `tests/demo-week.test.js`
---

## ISSUE-020: Inactive Users Can Still Log In
**Status**: Open
**Severity**: High
**Discovered**: 2026-11-01 (writing the Help guides)
**Symptom**: Settings → Users → Deactivate marks a user Inactive, but they can still sign in and use the app. Inactive only hides them from the seller list when issuing stock and from Collections.
**Root Cause**: `auth.login` in `js/supabase.js` (production branch) signs in with Supabase Auth and loads the profile without checking `profiles.is_active`; the demo branch doesn't check it either. RLS policies don't check it.
**Workaround**: To block someone today, change their password or remove them in the Supabase dashboard (Authentication → Users). The Help guide `settings-deactivate-user` warns about this.
**Fix**:
**Regression Test**:
---

## ISSUE-021: Sellers See "Add Party" But The Base Schema Only Lets Admins Insert Parties
**Status**: Open — needs a check on the live database
**Severity**: Medium
**Discovered**: 2026-11-01
**Symptom**: Expected in production: a seller fills in Add Party and gets "Failed to add party". Works in demo mode.
**Root Cause**: `supabase-schema.sql` has only `"Admins manage parties" FOR ALL USING (is_admin())` and `"Sellers read parties" FOR SELECT`; no migration adds a seller insert policy. `js/pages/parties.js` shows **Add Party** to every role.
**Workaround**: Admin adds the party. The Help guide `parties-add-party` tells sellers to ask an admin if they see the error.
**Fix**: Decide: either hide the button for sellers or add a seller INSERT policy. Verify the live policies first: `select policyname, cmd from pg_policies where tablename = 'parties';`
**Regression Test**:
---

## ISSUE-022: Daily Operations And Sales Check Total Stock, Not Current Stock
**Status**: Open
**Severity**: Medium
**Discovered**: 2026-11-01
**Symptom**: Machines counted in Sell Qty or installed at customers (Installed Qty) can still be requested, issued and billed. The Products page and low-stock alerts use Current Stock (Total − Sell − Installed); Daily Operations and Sales use `products.current_stock` (= Total Stock).
**Root Cause**: `js/pages/daily-operations.js` (stock checks around lines 269–383) and the sale form/RPCs compare against `current_stock`, not `availableStock()`.
**Workaround**: Admins check the Products page before approving machine requests. Explained to users in Help `products-faq-different-stock`.
**Fix**:
**Regression Test**:
---

## ISSUE-023: Possible Double Stock Deduction When A Seller Bills Stock Issued To Them
**Status**: Resolved (for bills recorded as "From field stock")
**Severity**: Medium
**Discovered**: 2026-11-01
**Resolved**: 2026-11-19
**Symptom**: `record_sale` always deducted warehouse stock. If a seller took stock out (the issue already deducted it), sold it, and recorded the bill on Record Sale, the same pieces left stock twice.
**Root Cause**: The issue/return flow and the sale flow both moved stock and were not linked.
**Workaround**: —
**Fix**: Owner decided (2026-11-19) that field sales are billed on Record Sale with **From field stock**: the bill is linked to the staff member's open session (`sales.checkout_session_id`), moves no warehouse stock, and the return books it as Sold (migration 018, `category-issue.md`). A bill recorded with the default **Warehouse** source still deducts stock — staff must pick the field source for goods they carry.
**Regression Test**: `tests/category-issue.test.js` (field bill moves no stock and appears as Sold)
---

## ISSUE-024: Several Pages Overflow Sideways On Phones
**Status**: Open
**Severity**: Medium
**Discovered**: 2026-11-01
**Symptom**: At 390 px width, Daily Operations (~579 px wide), Parties (~918 px), Sales, Collections, Products and Reports are wider than the screen; header buttons such as **Request Stock**, **Record Sale**, **Log Visit**, **Add Party** sit off-screen to the right and windows open off-centre. The phone menu also can't be closed without choosing a page (no backdrop; the open menu covers the menu button).
**Root Cause**: Wide tables without a scroll container that limits page width; page headers don't wrap. Found 2026-11-19: `.main-content` is a flex item with the default `min-width: auto`, so a wide table (or the 5-tab row on Daily Operations) widens the whole page to ~478–629 px and every fixed window (e.g. Issue Stock) becomes wider than the screen. The new Issue window itself fits in 350 px once the page doesn't overflow. Likely fix: `.main-content { min-width: 0 }` plus wrapping/scrolling the tab rows — needs a check of every page.
**Workaround**: Help guides tell sellers to scroll right, and to tap the current page to close the menu.
**Fix**:
**Regression Test**:
---

## ISSUE-025: Smaller Issues Found While Writing The Help Guides
**Status**: Open
**Severity**: Low (each)
**Discovered**: 2026-11-01. Reported by the guide writers from source reading and screenshots; not each re-verified.
**Symptom / Root Cause** (one line each):
- Unpaid **walk-in** bills can't be collected: Collections fails with "Party is required for a followup"; only an admin's Edit Bill can settle them.
- A party name typed but not picked from the list saves the bill as **Walk-in**.
- An admin-edited "amount received" creates a correction line that ignores money taken at billing time (e.g. ₹2,000 → ₹1,500 logged +₹1,500).
- AMC refill day 29–31 never shows as due in shorter months; overdue refills drop off on the 1st; the 7-day upcoming list doesn't cross into next month.
- No password reset anywhere in the app (no "forgot password", no password field in Edit User).
- Products → Categories window says **Liquid (g)** (stock is kg) and blocks duplicates; Settings → Categories says kg and allows duplicates. Changing a category's tracking type switches each product's unit on its next save.
- Edit Product shows float noise for liquids (e.g. `1.7000000000000002`).
- Product **Delete** says "cannot be undone" but only deactivates; nothing in the app reactivates it.
- Rejecting a stock request has no reason box; a rejected request stays in Flagged and keeps adding to the Alerts count.
- The return form pre-fills Returned = Issued; a seller who forgets to change it reports zero usage.
- Seller Performance "Sessions" counts pending/rejected requests (the Staff Daily Ledger doesn't). Stock Details "Deployed" repeats the category count on every product row.
- New Rental's machine list includes refill/oil products whose category name contains "dispenser"/"diffuser"; rentals can't be edited.
- The Keyboard Shortcuts window omits `g i` and `g l` (both work). Badges say "1 items" / "1 visits". The "Free to Use" below-price warning shows as a green success message.
- Access Denied pages keep the previous page's title in the header.
- `architecture.md` / `stock-workflows.md` still say editing Total Stock changes it directly; the app now sends it for approval.
**Workaround**: Documented in the relevant Help guides where users would hit them.
**Fix**:
**Regression Test**:

## ISSUE-026: Sellers Can Still Update Their Own Checkout Rows Directly
**Status**: Open — needs owner decision
**Severity**: Medium
**Discovered**: 2026-11-19 (designing migration 018)
**Symptom**: Not observed. Through the API (not the app UI) a seller could change their own `checkout_sessions.status` (e.g. mark a pending request as issued without approval) or edit `checkout_items` quantities after submitting a return, before an admin approves it.
**Root Cause**: Base-schema RLS policies "Sellers update own sessions" and "Sellers update own items" (`supabase-schema.sql` ~line 314 / 322) are still in place; the UI stopped using them when returns moved to `submit_return`. Migration 018 only tightened the seller INSERT policy (own `pending_issue` session, no child rows).
**Workaround**: Admins review returns before approving (the approval screen shows Issued / Returned / Used).
**Fix**: Drop both UPDATE policies after confirming no seller flow writes those tables directly (`grep` shows none in `js/` as of 2026-11-19).
**Regression Test**:
---

## ISSUE-027: Submit Return Fails With "DELETE requires a WHERE clause"
**Status**: Resolved
**Resolved**: 2026-11-30 — migration 020 run on production (verify query true); the owner then submitted and approved returns for sessions 9, 10 and 15 (open sessions went to 0)
**Severity**: Critical
**Discovered**: 2026-11-30 (owner, Submit Return on session 15 while closing sessions before the stock reset)
**Symptom**: Daily Operations → Submit Return shows the toast "Failed to submit return: DELETE requires a WHERE clause"; the session stays In Field. Affects every return in production since migration 018 (2026-11-19).
**Root Cause**: `submit_return` (migrations 018 and 019) clears its temp table with `DELETE FROM _sold_left;`. Supabase runs API requests with the `pg_safeupdate` extension, which rejects any DELETE/UPDATE without WHERE, also inside SECURITY DEFINER functions. Plain Postgres / PGlite allow it, so the PGlite checks of 018/019 passed.
**Workaround**: None in the app. Run migration 020.
**Fix**: `migrations/020_submit_return_safeupdate.sql` — same function, that line becomes `DELETE FROM _sold_left WHERE true;`. Rule for all future SQL functions: every DELETE/UPDATE needs a WHERE (use `WHERE true` to clear a temp table).
**Regression Test**: `tests/migrations-safeupdate.test.js`
