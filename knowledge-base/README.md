# Narmada Essence — Inventory Management Platform

## Overview
Web-based inventory management system for **Narmada Essence**, a fragrance company in Surat, Gujarat. Manages a single warehouse operation tracking daily seller checkouts, sales, rentals, damage/loss, and stock levels for 48+ SKUs (dispensers, diffusers, refills, oils).

## Tech Stack
| Layer | Technology |
|-------|-----------|
| Frontend | Vanilla JS (SPA), Vite |
| Styling | Custom CSS design system (light theme, amber accents) |
| Backend | Supabase (PostgreSQL + Auth + RLS) |
| Charts | Chart.js |
| Error monitoring | Sentry (`@sentry/browser`), lazy-loaded only when `VITE_SENTRY_DSN` is set |
| Serverless API | Supabase Edge Function `create-user` (`supabase/functions/create-user/`, admin-only user creation) |
| Test Runner | Vitest + happy-dom |
| Hosting | Cloudflare Pages (free plan) — moving from Vercel Hobby on 2026-10-20, see `deployment.md` |
| Repo | github.com/naramadaessence/inventory-management |

## Directory Structure
```
├── index.html                  # Entry point
├── vite.config.js              # Vite configuration (dev port 3000, output dist/)
├── vitest.config.js            # Vitest config (happy-dom, tests/**/*.test.js)
├── package.json
├── supabase-schema.sql         # Base schema: tables, constraints, RLS (edited in place, see Setup below)
├── Narmada Essence Catalog.pdf # Client product catalog (reference only, not loaded by the app)
├── supabase/
│   ├── config.toml             # Edge Function deploy config only (create-user: verify_jwt = false)
│   └── functions/create-user/  # Edge Function: index.ts (Deno entry) + handler.js (logic, unit-tested)
├── migrations/                 # Numbered Supabase SQL migrations 002–018 (no 001)
├── supabase-scripts/           # Manual one-off operational SQL scripts (sales cleanups, stock reset to zero)
├── public/                     # Static assets served at / by Vite (logo.png, favicon.svg, icons.svg)
├── tests/
│   ├── demo-rpc.test.js        # Vitest suite for demo-mode RPC handlers
│   ├── app-shell.test.js       # App shell rendering (escaping of user name)
│   ├── create-user-function.test.js # create-user Edge Function handler
│   ├── stock-reconciliation.test.js # migration 016 RPC contract (demo)
│   └── *-page / daily-ops-return / reports-ledger / dashboard-* / products-adjustments tests
├── css/
│   └── styles.css              # Full design system
├── js/
│   ├── main.js                 # SPA router + app shell (role-based nav)
│   ├── supabase.js             # DB client, demo mode (localStorage) + demoRpc handlers
│   ├── error-tracking.js       # Env-gated Sentry shim (no-op without VITE_SENTRY_DSN)
│   ├── keyboard-shortcuts.js   # Global shortcuts (?, n, /, g + letter navigation)
│   ├── utils/
│   │   ├── helpers.js          # Formatters, toasts, modals, dbOp, CONFIG, withSaving
│   │   ├── field-stock.js      # Any-category lines + field-bill rules shared by screens (category-issue.md)
│   │   ├── xlsx.js             # Dependency-free .xlsx writer (buildXlsx / downloadXlsx)
│   │   └── amc-report.js       # AMC Excel report sheets (amc.md)
│   └── pages/
│       ├── login.js
│       ├── dashboard.js        # Stats, low-stock/expiry alerts, refill + payment reminders
│       ├── products.js         # CRUD, grid/table view, categories, CSV export
│       ├── daily-operations.js # Issue → return → admin approval workflow + flagging
│       ├── sales.js            # Multi-item bills, Edit Bill, GST/Cash + machine-type filters, CSV export
│       ├── collections.js      # Payment follow-ups, pending/overdue tracking
│       ├── parties.js          # Customer directory, machine type/counts, AMC settings, custom rates, AMC Excel report
│       ├── installations.js    # Machines deployed at party locations (admin only)
│       ├── rentals.js          # Machine rental tracking
│       ├── damage-loss.js      # Damage/loss reporting
│       ├── inventory-log.js    # Paginated audit trail
│       ├── reports.js          # Date-range reports + Chart.js charts + Staff Daily Ledger
│       ├── purchases.js        # Purchase entry, supplier/product/fragrance totals, CSV
│       ├── settings.js         # Users, categories, stock rules (tolerances)
│       └── help.js             # In-app Help centre (lazy-loaded): search, topics, guides
│   └── help/                   # Help content: index.js (registry + search), sections/*.js (guides)
├── public/help/                # Help screenshots (WebP, generated — see help-centre.md)
├── scripts/help-screenshots/   # Headless-Edge screenshot harness + per-topic specs
├── dist/                       # Build output (gitignored)
└── knowledge-base/             # This folder
```

## Setup / Migration Order
- `supabase-schema.sql` is the base schema, but it has been **edited in place** over time, so it already contains many columns and constraints that later migrations also add (e.g. `sales.sale_type`, `products.sell_qty`/`installed_qty`, `amc_day` 1–31). It does **not** contain the RPC functions; those come from migrations 006, 009, 010, 011 and 012.
- There is no `001` migration. Migrations `002`–`020` are applied **manually, in numeric order**, through the Supabase SQL editor. There is no migration runner or applied-migrations table. Production state 2026-10-22: 002–017 applied (015, 016 and 017 run and verified by the owner). **018 (Any-category issue + field bills) was run by the owner on 2026-11-19** (final version of the file, confirmed from the pasted SQL; the footer verification queries were still to be run). The old deployed UI keeps working on 018 (all changed functions are backward compatible); the new UI needs 018. **019 (Any return: came-back pieces need no type) was run by the owner on 2026-11-19** (same 415-line file, "Success"). Production is at migration 019. **020 (submit_return fix for Supabase pg_safeupdate, ISSUE-027) written 2026-11-30 — owner must run it; until then Submit Return fails in production.** Every DELETE/UPDATE inside a SQL function must have a WHERE clause (Supabase pg_safeupdate; checked by `tests/migrations-safeupdate.test.js`).
- `002_grams_to_kg.sql` divides liquid quantities by 1000 and is **not re-runnable**: running it twice corrupts liquid stock and prices.
- `002` and `003` are data migrations from older shapes (they reference the legacy `sales.product_id` / `quantity` / `unit_price` columns, which the current base schema no longer has). > ⚠️ Needs verification: the exact fresh-database path (which of 002/003 to skip) has not been tested end to end.
- `012` drops the constraint named `payment_followups_nonnegative_amount`, but the base schema still declares an inline `CHECK (amount_collected >= 0)` on `payment_followups` (auto-named differently), so a database built from the current base schema may still reject negative correction rows. > ⚠️ Needs verification against the live DB.

## Reading Order
| # | File | Purpose |
|---|------|---------|
| 1 | README.md | This file — project overview |
| 2 | active-context.md | Current status, handoff notes, test status |
| 3 | decisions.md | Architectural and testing decisions |
| 4 | known-issues.md | Active bugs, accepted risks, sharp edges |
| 5 | testing.md | Test framework, commands, coverage rules |
| 6 | changelog.md | Chronological history of changes |
| 7 | architecture.md | Data model, security, workflows |
| 8 | future-scope.md | Explicitly deferred work and trigger conditions |
| 9 | stock-workflows.md | Stock-changing RPCs, audit flow, concurrency rules |
| 10 | sales-billing.md | Sales, bills, sale_items, edit/delete behavior |
| 11 | deployment.md | Hosting, Edge Function deploy, env vars, Supabase GitHub integration risk |
| 12 | stock-reconciliation.md | Purchases, usage entry, Issued/Returned/Used cross-check, discrepancy + adjustment approvals, fragrance |
| 13 | help-centre.md | In-app Help page: guide format, search, screenshot harness, keeping guides in sync with the UI |
| 14 | category-issue.md | "Any <category>" issue lines (held stock, types named on return) and bills from field stock |
| 15 | amc.md | AMC parties, refill worklist, AMC bills, AMC Excel report |

## Critical Rules
- **Demo mode**: App works fully without Supabase via localStorage. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` env vars for production. Production builds hard-fail if env vars are missing (no silent fallback).
- **XSS prevention**: All user data rendered via `escapeHtml()` / `esc()` — never raw innerHTML with user strings. Toasts and modal titles use `textContent`; modal `content`/`footer` are HTML by design (escape inside).
- **Stock consistency**: Every stock change (checkout, checkin, sale, rental, damage, purchase, approved adjustment, installation) creates a corresponding `inventory_transactions` entry for full audit trail.
- **Any-category lines and field bills**: `checkout_items` can hold "Any <category>" lines (no product) and their per-product child rows; never count both — use `reportableItems()` from `js/utils/field-stock.js`. Bills with `sales.checkout_session_id` move no stock. See `category-issue.md`.
- **Atomic stock writes**: All stock-mutating flows go through intent-specific Postgres RPCs (`record_sale`, `update_sale`, `delete_sale`, `approve_issue`, `approve_return`, `admin_issue_stock`, `record_stock_intake`, `record_damage_loss`, `create_rental`, `return_rental`, `set_product_stock`). Never update `products.current_stock` directly from browser code.
- **Pagination**: Aggregations over high-volume tables use `db.fetchAllPaged()` to avoid silent 1000-row truncation. Display lists use `limit:N` or true server-side pagination.
- **Role-based access**: Admin sees all pages. Seller nav is Dashboard, Daily Operations, Record Sale, Collections, Parties, Help (Help is in both navs); sellers see only their own sessions, sales and followups (RLS-enforced).
- **User creation**: Production accounts are created only through the `create-user` Supabase Edge Function (admin JWT + role check inside the function, service role key from Supabase's built-in env, CORS allow-list from the `ALLOWED_ORIGINS` secret, best-effort 5 req/IP/min). Never create users by raw SQL insert into `auth.users`.
- **Input validation**: All forms validate on client side. Supabase RLS enforces on server side.
- **Soft deletes**: Products are deactivated (`is_active: false`), never hard-deleted.
- **Help guides**: When you change a screen, update its guide in `js/help/sections/` and re-shoot its screenshots (`help-centre.md`).
- **Tests/build**: Run `npm test` for the full Vitest suite. Run `npm run build` for production bundle verification.

## Quick Facts
| Key | Value |
|-----|-------|
| Domain | narmadaessence.com |
| Prod URL | https://narmada-inventory.pages.dev (Cloudflare Pages project `narmada-inventory`, live 2026-10-20). Old Vercel URL https://inventory-management-pi-opal.vercel.app is dead (402 DEPLOYMENT_DISABLED) |
| Hosting | Cloudflare Pages (static `dist/`) + Supabase Edge Function. Vercel Hobby team paused since 2026-07-23 (Fluid Provisioned Memory) and Hobby forbids commercial use — see `deployment.md` |
| Supabase Project Ref | `jnfykpicpttvnihgsckt` (Mumbai, ap-south-1); GitHub integration connected 2026-10-20 — "Deploy to production" turned OFF 2026-10-20; keep it off (see `deployment.md`) |
| Client Location | Surat, Gujarat |
| Product Count | 48+ SKUs |
| Categories | Dispensers, Diffusers, Refills, Oils, Room Cream |
| Tracking Types | Unit (pieces) and Liquid (kg, ₹/kg — since migration 002) |
| Demo Login (demo mode only) | admin@narmadaessence.com / admin123 |
| Demo week (demo mode only) | Open the demo with `?demo=week` (e.g. http://localhost:3000/?demo=week) to load 5 simulated working days; extra logins priya@ (admin123), kunal@ / neha@ / imran@ / sonal@ (seller123), all `@narmadaessence.com` |
| Seller Login (demo mode only) | seller1@narmadaessence.com / seller123 |
| Test Command | `npm test` |
| Build Command | `npm run build` |
