-- ============================================
-- One-off: set every product's stock to zero (fresh stock tracking)
-- ============================================
-- Purpose:
--   The owner wants to start counting stock again from zero and add the
--   fresh stock through Purchases from now on (decided 2026-11-30).
--   For EVERY product (active and inactive) this sets
--     Total Stock (current_stock) = 0, Sell Qty = 0, Installed Qty = 0.
--
-- What it keeps:
--   Products, prices, parties, sales, bills, collections, installations,
--   party machine counts, rentals history and the whole Inventory Log.
--   Each product whose Total Stock was not 0 gets one Inventory Log line
--   (type 'adjustment', "Stock reset to zero ...") so the history still adds up.
--   Old values are copied to the table stock_reset_backup_20261130 first, so
--   the reset can be undone with the UNDO block at the bottom.
--
-- Safety checks (the reset refuses to run and changes nothing if any is true):
--   - a Daily Operations session is still open (requested, issued, return
--     waiting for approval) — approving it later would move stock
--     that no longer exists;
--   - a rental is still active (its return would add stock back);
--   - a stock adjustment request is still pending.
--   Finish, approve or reject those in the app first.
--
-- How to run (Supabase dashboard → SQL Editor, production project):
--   1. Run STEP 1 by itself. Download the result as CSV and keep it.
--   2. Run STEP 2 by itself. Every count must be 0.
--   3. Run STEP 3 (the whole BEGIN … COMMIT block) once.
--   4. Run STEP 4 to check: it must return no rows.
--   Never run STEP 3 twice on the same day: the backup table already exists
--   and the second run stops with an error (nothing changes).

-- STEP 1 — preview: products whose numbers will change.
SELECT p.id, p.name, c.name AS category, p.current_stock AS total_stock,
       p.sell_qty, p.installed_qty, p.is_active
FROM products p
LEFT JOIN categories c ON c.id = p.category_id
WHERE p.current_stock <> 0 OR p.sell_qty <> 0 OR p.installed_qty <> 0
ORDER BY c.name, p.name;

-- STEP 2 — open work that blocks the reset (all must be 0).
SELECT
  (SELECT count(*) FROM checkout_sessions
    WHERE status IN ('pending_issue', 'checked_out', 'pending_approval')) AS open_sessions,
  (SELECT count(*) FROM rentals WHERE status = 'active') AS active_rentals,
  (SELECT count(*) FROM stock_adjustments WHERE status = 'pending') AS pending_adjustments;

-- STEP 3 — the reset. Run the whole block once.
BEGIN;

-- Lock products so no sale, purchase or approval can change stock while this runs.
LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  v_sessions INTEGER;
  v_rentals INTEGER;
  v_adjustments INTEGER;
BEGIN
  SELECT count(*) INTO v_sessions FROM checkout_sessions
   WHERE status IN ('pending_issue', 'checked_out', 'pending_approval');
  SELECT count(*) INTO v_rentals FROM rentals WHERE status = 'active';
  SELECT count(*) INTO v_adjustments FROM stock_adjustments WHERE status = 'pending';
  IF v_sessions + v_rentals + v_adjustments > 0 THEN
    RAISE EXCEPTION 'Stock reset stopped, nothing changed: % open Daily Operations session(s), % active rental(s), % pending stock adjustment(s). Finish them in the app first.',
      v_sessions, v_rentals, v_adjustments;
  END IF;
END $$;

CREATE TABLE stock_reset_backup_20261130 AS
SELECT id AS product_id, name, current_stock, sell_qty, installed_qty, now() AS backed_up_at
FROM products;
-- Not readable through the app's API (RLS on, no policies): SQL editor only.
ALTER TABLE stock_reset_backup_20261130 ENABLE ROW LEVEL SECURITY;

INSERT INTO inventory_transactions (product_id, type, quantity, reference_type, reference_id, performed_by, notes)
SELECT id, 'adjustment', -current_stock, 'product', id, NULL,
       'Stock reset to zero for fresh tracking (was ' || current_stock
       || CASE WHEN sell_qty <> 0 OR installed_qty <> 0
               THEN '; Sell Qty ' || sell_qty || ', Installed Qty ' || installed_qty || ' also set to 0'
               ELSE '' END
       || ')'
FROM products
WHERE current_stock <> 0;

UPDATE products
   SET current_stock = 0, sell_qty = 0, installed_qty = 0, updated_at = now()
 WHERE current_stock <> 0 OR sell_qty <> 0 OR installed_qty <> 0;

COMMIT;

-- STEP 4 — check: must return no rows.
SELECT id, name, current_stock, sell_qty, installed_qty
FROM products
WHERE current_stock <> 0 OR sell_qty <> 0 OR installed_qty <> 0;

-- UNDO (only if the reset must be reversed, and only BEFORE any new stock
-- movement — purchases, issues, sales — has been recorded; otherwise those
-- would be overwritten). Uncomment and run as one block.
-- BEGIN;
-- INSERT INTO inventory_transactions (product_id, type, quantity, reference_type, reference_id, performed_by, notes)
-- SELECT b.product_id, 'adjustment', b.current_stock - p.current_stock, 'product', b.product_id, NULL,
--        'Undo of stock reset to zero (2026-11-30)'
-- FROM stock_reset_backup_20261130 b JOIN products p ON p.id = b.product_id
-- WHERE b.current_stock <> p.current_stock;
-- UPDATE products p
--    SET current_stock = b.current_stock, sell_qty = b.sell_qty, installed_qty = b.installed_qty, updated_at = now()
--   FROM stock_reset_backup_20261130 b
--  WHERE b.product_id = p.id;
-- COMMIT;
