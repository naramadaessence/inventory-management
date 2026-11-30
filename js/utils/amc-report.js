// AMC report: the workbook behind Parties → "AMC Report (Excel)".
// buildAmcReportSheets() is pure (data in, sheets out) so it can be tested;
// the Parties page fetches the data and passes the sheets to downloadXlsx().
//
// A party is on the report when AMC is enabled or it has an AMC rate set.
// "This month" uses the same rule as the Dashboard AMC worklist.

import { localDay } from './helpers.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const MACHINE_TYPE = { purchased: 'Purchased', free_to_use: 'Free to Use', none: '' };

// Demo-mode rows only carry created_at; production fills completed_at.
const doneAt = c => (c ? c.completed_at || c.created_at || '' : '');

function round2(n) { return Math.round(Number(n || 0) * 100) / 100; }

export function isAmcParty(p) {
  return !!p.amc_active || Number(p.amc_rate) > 0;
}

export function refillStatus(party, completedThisMonth, todayDay) {
  if (!party.amc_active || !party.amc_day) return 'AMC off';
  if (completedThisMonth) return 'Done';
  if (party.amc_day < todayDay) {
    const late = todayDay - party.amc_day;
    return `Overdue (${late} day${late > 1 ? 's' : ''})`;
  }
  if (party.amc_day === todayDay) return 'Due today';
  return `Due on ${ordinal(party.amc_day)}`;
}

export function buildAmcReportSheets({
  parties = [], sales = [], saleItems = [], products = [], categories = [],
  completions = [], profiles = [], today = new Date(),
}) {
  const curMonth = today.getMonth() + 1;
  const curYear = today.getFullYear();
  const todayDay = today.getDate();
  const catMap = Object.fromEntries(categories.map(c => [c.id, c]));
  const prodMap = Object.fromEntries(products.map(p => [p.id, p]));
  const profileName = Object.fromEntries(profiles.map(p => [p.id, p.full_name || p.email || '']));

  const amcParties = parties.filter(isAmcParty)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const partyIds = new Set(amcParties.map(p => p.id));
  const partyMap = Object.fromEntries(amcParties.map(p => [p.id, p]));

  const itemsBySale = {};
  saleItems.forEach(i => { (itemsBySale[i.sale_id] ||= []).push(i); });

  const bills = sales.filter(s => partyIds.has(s.party_id))
    .sort((a, b) => String(b.sale_date || b.created_at || '').localeCompare(String(a.sale_date || a.created_at || '')) || b.id - a.id);

  const billTotals = {};
  bills.forEach(s => {
    const t = (billTotals[s.party_id] ||= { count: 0, billed: 0, received: 0 });
    t.count++;
    t.billed += Number(s.total_amount || 0);
    t.received += Number(s.amount_received || 0);
  });

  const refills = completions.filter(c => partyIds.has(c.party_id))
    .sort((a, b) => (b.year - a.year) || (b.month - a.month)
      || String(doneAt(b)).localeCompare(String(doneAt(a))));
  const refillsByParty = {};
  refills.forEach(c => { (refillsByParty[c.party_id] ||= []).push(c); });

  const machinesText = p => Object.entries(p.machine_counts || {})
    .filter(([, q]) => Number(q) > 0)
    .map(([cid, q]) => `${q} × ${catMap[parseInt(cid)]?.name || 'Unknown'}`)
    .join(', ');

  const customers = {
    name: 'AMC Customers',
    columns: [
      { header: 'Party', width: 28 },
      { header: 'Phone', width: 14 },
      { header: 'Address', width: 30 },
      { header: 'AMC', width: 8 },
      { header: 'Machine Type', width: 13 },
      { header: 'Machines', width: 26 },
      { header: 'AMC Rate (₹/month)', type: 'money', width: 18 },
      { header: 'Refill Day', type: 'number', width: 11 },
      { header: `${MONTHS[curMonth - 1]} ${curYear} Refill`, width: 18 },
      { header: 'Refilled On', type: 'datetime', width: 18 },
      { header: 'Last Refill', type: 'datetime', width: 18 },
      { header: 'Refills Done', type: 'number', width: 12 },
      { header: 'Bills', type: 'number', width: 8 },
      { header: 'Billed (₹)', type: 'money', width: 14 },
      { header: 'Received (₹)', type: 'money', width: 14 },
      { header: 'Balance (₹)', type: 'money', width: 14 },
      { header: 'Notes', width: 30 },
    ],
    rows: amcParties.map(p => {
      const history = refillsByParty[p.id] || [];
      const thisMonth = history.find(c => c.month === curMonth && c.year === curYear);
      const t = billTotals[p.id] || { count: 0, billed: 0, received: 0 };
      return [
        p.name,
        p.phone || '',
        p.address || '',
        p.amc_active ? 'On' : 'Off',
        MACHINE_TYPE[p.machine_type || 'none'] ?? '',
        machinesText(p),
        Number(p.amc_rate) > 0 ? round2(p.amc_rate) : '',
        p.amc_active && p.amc_day ? p.amc_day : '',
        refillStatus(p, !!thisMonth, todayDay),
        doneAt(thisMonth),
        doneAt(history[0]),
        history.length,
        t.count,
        round2(t.billed),
        round2(t.received),
        round2(t.billed - t.received),
        p.notes || '',
      ];
    }),
  };

  const history = {
    name: 'Refill History',
    columns: [
      { header: 'Party', width: 28 },
      { header: 'Month', width: 11 },
      { header: 'Completed On', type: 'datetime', width: 18 },
      { header: 'Completed By', width: 20 },
      { header: 'Notes', width: 30 },
    ],
    rows: refills.map(c => [
      partyMap[c.party_id]?.name || '',
      `${MONTHS[c.month - 1] || c.month} ${c.year}`,
      doneAt(c),
      profileName[c.completed_by] || c.completed_by || '',
      c.notes || '',
    ]),
  };

  const billSheet = {
    name: 'AMC Bills',
    columns: [
      { header: 'Bill #', type: 'number', width: 8 },
      { header: 'Date', type: 'date', width: 13 },
      { header: 'Party', width: 28 },
      { header: 'Type', width: 14 },
      { header: 'Fixed AMC Rate', width: 15 },
      { header: 'Items', width: 45 },
      { header: 'Amount (₹)', type: 'money', width: 14 },
      { header: 'Received (₹)', type: 'money', width: 14 },
      { header: 'Balance (₹)', type: 'money', width: 14 },
      { header: 'Payment', width: 10 },
      { header: 'Due Date', type: 'date', width: 13 },
      { header: 'Notes', width: 30 },
    ],
    rows: bills.map(s => {
      const party = partyMap[s.party_id];
      const items = (itemsBySale[s.id] || [])
        .map(i => `${prodMap[i.product_id]?.name || 'Unknown'} × ${Number(i.quantity)}`)
        .join(', ');
      const fixed = Number(party?.amc_rate) > 0 && round2(party.amc_rate) === round2(s.total_amount);
      return [
        s.id,
        s.sale_date || localDay(s.created_at),
        party?.name || '',
        s.sale_type === 'cash' ? 'Cash (Kaccha)' : 'GST',
        fixed ? 'Yes' : 'No',
        items,
        round2(s.total_amount),
        round2(s.amount_received),
        round2(Number(s.total_amount || 0) - Number(s.amount_received || 0)),
        s.payment_status || 'pending',
        s.expected_payment_date || '',
        s.notes || '',
      ];
    }),
  };

  return [customers, history, billSheet];
}
