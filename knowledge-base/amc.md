# AMC (Annual Maintenance Contract) Parties

## What This Subsystem Does
Some parties pay a fixed monthly AMC amount for refills of the machines at their site. The app stores the AMC rate and refill day on the party, reminds staff on the Dashboard when a refill is due, lets a bill be made at the fixed AMC rate, and (since 2026-11-30) lets admins download all AMC data as an Excel workbook.

## How It Is Structured
| Piece | Where |
|-------|-------|
| AMC fields | `parties.amc_active` (reminders on/off), `parties.amc_day` (1–31, migration 014), `parties.amc_rate` (₹/month). Set only by admins in the Add / Edit Party window (`js/pages/parties.js`, "AMC Pricing & Schedule"). |
| Refill done marks | `refill_completions` (`party_id`, `month`, `year`, `completed_by` = profile id, `completed_at`, `notes`; unique per party + month). Written by the **Done** button on the Dashboard (`js/pages/dashboard.js`). No undo in the UI. |
| Worklist | Dashboard: Overdue (`amc_day < today`, not done this month), Today (`amc_day = today`), Upcoming (next `CONFIG.UPCOMING_REFILL_DAYS` days within this month). Only parties with `amc_active` and `amc_day`. |
| AMC bill | Record Sale / Edit Bill show an **AMC Sale** toggle when the party has `amc_active` and `amc_rate > 0`; the bill total is forced to the rate and line prices are scaled (`sales-billing.md`). There is **no AMC flag on `sales`** — Edit Bill re-detects it as "party on AMC and total = AMC rate". |
| Excel report | `js/utils/amc-report.js` (`buildAmcReportSheets`, `refillStatus`, `isAmcParty`) + `js/utils/xlsx.js` (`buildXlsx`, `downloadXlsx`). Button `#btn-amc-report` in the Parties header, admins only. |

## The AMC Report (Excel)
File `amc_report_<YYYY-MM-DD>.xlsx`, three sheets, each with a bold frozen header row and filter buttons:
- **AMC Customers** — every party with `amc_active` **or** `amc_rate > 0` (so parties whose AMC was turned off still appear, marked "Off"), sorted by name: phone, address, machine type, machines (from `machine_counts` + category names), AMC rate, refill day, "<Month> <Year> Refill" status (`Done` / `Overdue (N days)` / `Due today` / `Due on Nth` / `AMC off` — same rule as the Dashboard), Refilled On (this month), Last Refill, Refills Done, Bills, Billed, Received, Balance, Notes.
- **Refill History** — `refill_completions` of those parties, newest first, with the name of who marked it.
- **AMC Bills** — every bill of those parties (not only fixed-rate ones), newest first: items, amount, received, balance, payment status, due date. **Fixed AMC Rate** = "Yes" when the bill total equals the party's current AMC rate (heuristic; a rate change later turns old bills to "No").

The report ignores the page filters and always covers all AMC parties. Data is fetched fresh with `fetchAllPaged` for sales, sale items and refill completions.

## Conventions And Rules
- Keep the "this month" rule in `refillStatus()` identical to the Dashboard worklist; if one changes, change both.
- Money cells are numbers rounded to 2 decimals (Excel formats them); dates are real Excel dates (`sale_date` as a calendar day, timestamps in the viewer's local time).
- New Excel exports should reuse `js/utils/xlsx.js` (`decisions.md`, "AMC Excel Report Uses A Small Built-In .xlsx Writer").

## Known Gotchas
- Demo-mode `refill_completions` rows have only `created_at` (the demo `insert` does not fill column defaults); the report falls back to `created_at`. Production fills `completed_at` by default.
- `amc_day` 29–31 in a shorter month: the Dashboard and the report compare day numbers only, so such a party shows as due only on months that have that day, and overdue from the next month's start is not carried over.
- The Parties page's own Total Sales column uses `db.getAll('sales')` (not paged); the report does not depend on it.

## How It Is Tested
- `tests/amc-report.test.js` — writer, report rows and statuses, Parties button (seller hidden, admin download parsed back).
- Dashboard worklist and AMC bills are covered indirectly by `tests/demo-week.test.js` (Fern Spa refill marked done, Hotel Rivera AMC bill).
- Not covered: opening the file in real Excel (checked once with openpyxl and in the demo app on 2026-11-30).

## Related KB Files
- `sales-billing.md` — AMC fixed-rate bill math
- `help-centre.md` — guide `parties-amc-report`, screenshot `parties-amc-report-button.webp`
- `decisions.md` — xlsx writer decision
