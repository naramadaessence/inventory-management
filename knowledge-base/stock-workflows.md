# Stock Workflows

## What This Subsystem Does
Stock workflows keep `products.current_stock` correct while preserving an audit trail in `inventory_transactions`. The subsystem covers sales, bill edits/deletes, daily checkout approvals, admin immediate checkout, stock intake, product stock adjustment, damage/loss, rentals, and rental returns.

## How It Is Structured
- `products.current_stock` is the source of current warehouse quantity.
- `inventory_transactions` is the append-only audit trail for stock movement.
- Production stock changes run through Supabase RPCs in `migrations/006_atomic_operations.sql`, `migrations/009_edit_bill_and_delete_fix.sql`, and `migrations/010_data_consistency_hardening.sql`.
- Demo mode mirrors those RPCs in `js/supabase.js` so the same `db.rpc(name, params)` call sites work in localStorage and Supabase.
- UI call sites live mainly in `js/pages/sales.js`, `daily-operations.js`, `products.js`, `settings.js`, `damage-loss.js`, and `rentals.js`.

## Conventions And Rules
- Never update `products.current_stock` directly from browser code.
- Prefer intent-specific RPCs over low-level primitives:
  - Sales: `record_sale`, `update_sale`, `delete_sale`
  - Daily operations: `approve_issue`, `admin_issue_stock`, `submit_return`, `approve_return` (with discrepancy resolutions), `reject_return`
  - Purchases: `record_purchase` (`record_stock_intake` kept for compatibility)
  - Products: `request_stock_adjustment` → `review_stock_adjustment` (approval); `set_product_stock` only for a new product's opening stock
  - See `stock-reconciliation.md` for the cross-check rules
  - "Any <category>" issue lines (held, no product stock change at issue; types named on return) and bills from field stock (no stock change): `category-issue.md`, migration 018. Helper `get_category_holds()` for held quantities
  - Damage/loss: `record_damage_loss`
  - Rentals: `create_rental`, `return_rental`
- `adjust_stock` is an internal database primitive. Migration 010 revokes direct browser access and keeps stock checks inside business RPCs.
- Business RPCs are explicitly revoked from `PUBLIC`/`anon` and granted to `authenticated`; access control then happens inside each RPC with `auth.uid()` and role checks.
- Every stock RPC must write the matching `inventory_transactions` row in the same transaction.
- Add demo-mode RPC parity and Vitest coverage whenever adding a production stock RPC.

## Known Gotchas
- Seller stock requests do not mutate stock until admin approval. Admin-created immediate checkout uses `admin_issue_stock` and deducts stock right away.
- Sale cleanup scripts are intentionally different from Delete Bill: cleanup removes sales data while preserving current product stock, so it does not call `delete_sale`.
- Product edits should update descriptive product fields separately from stock. If stock changes, call `set_product_stock` after the product row is saved.
- Liquid stock is stored directly in kg, not grams.
- **Stock reset to zero (2026-11-30)**: `supabase-scripts/reset-all-stock-to-zero.sql` is a one-off owner-run script (SQL editor, not an RPC) that sets `current_stock`, `sell_qty` and `installed_qty` to 0 for every product. It locks `products`, refuses while sessions are `pending_issue` / `checked_out` / `pending_approval`, rentals are `active` or adjustments are `pending` (approving those later would move stock that no longer exists), writes one `adjustment` row per non-zero product (performed_by NULL), and keeps `stock_reset_backup_20261130` for its UNDO block. Legacy `flagged` sessions do not block it (no RPC moves them any more). After it runs, the Inventory Log still sums to the stock: opening + transactions = 0 per product. Status: **run on production 2026-11-30 by the owner: 0 products left non-zero, 106 products in `stock_reset_backup_20261130`, 88 "Stock reset to zero" Inventory Log lines**. The full file was run once (the editor ran STEP 3 along with the rest); a later STEP 3 run stopped with "relation … already exists" and changed nothing, as designed. **Backup table dropped by the owner 2026-11-30 — the UNDO block no longer works**; old values are only in the reset log notes.
- Live Supabase must run migration 010 before the deployed UI depends on the hardened RPCs and tightened RLS.

## How It Is Tested
- `tests/demo-rpc.test.js` covers the public `db.rpc(...)` contract for sales, checkout approvals, stock intake, damage/loss, rentals, admin immediate checkout, product stock adjustment, and payment followups.
- Run `npm test` for contract coverage.
- Run `npm run build` after changing UI call sites or RPC parameter shapes.
- Production SQL is validated by applying migrations manually in Supabase; this workspace does not currently have Supabase CLI access.
- The stock reset script was checked on PGlite with a throwaway harness in the 2026-11-30 session scratchpad (blockers, zeroing, log lines, backup + RLS, second-run refusal, UNDO); it is not part of `npm test`.

## Related KB Files
- `architecture.md` - data tables, RPC list, payment flow
- `sales-billing.md` - bill-specific create/edit/delete behavior
- `testing.md` - test commands and coverage expectations
- `known-issues.md` - resolved data consistency bugs and migration requirements
