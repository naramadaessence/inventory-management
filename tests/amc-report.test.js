// AMC Excel report: the .xlsx writer (js/utils/xlsx.js), the report builder
// (js/utils/amc-report.js) and the Parties page download button.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { crc32 as nodeCrc32 } from 'node:zlib';
import { db, auth } from '../js/supabase.js';
import { buildXlsx, excelSerial, crc32 } from '../js/utils/xlsx.js';
import { buildAmcReportSheets, refillStatus } from '../js/utils/amc-report.js';
import { renderParties } from '../js/pages/parties.js';

// Reads a zip whose entries are stored (method 0) — what buildXlsx writes —
// using the central directory, and checks every CRC with Node's zlib.
function unzipStored(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const eocd = bytes.length - 22;
  expect(view.getUint32(eocd, true)).toBe(0x06054b50);
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = {};
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(p, true)).toBe(0x02014b50);
    expect(view.getUint16(p + 10, true)).toBe(0); // stored
    const crc = view.getUint32(p + 16, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const offset = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    const localNameLen = view.getUint16(offset + 26, true);
    const start = offset + 30 + localNameLen;
    const data = bytes.subarray(start, start + size);
    expect(nodeCrc32(data)).toBe(crc);
    files[name] = dec.decode(data);
    p += 46 + nameLen;
  }
  return files;
}

describe('xlsx writer', () => {
  it('computes the standard CRC-32', () => {
    const data = new TextEncoder().encode('123456789');
    expect(crc32(data)).toBe(0xcbf43926);
  });

  it('converts dates to Excel serial numbers', () => {
    expect(excelSerial('2024-01-01')).toBe(45292);
    expect(excelSerial('1900-03-01')).toBe(61);
    expect(excelSerial(new Date(2024, 0, 1, 12, 0), true)).toBe(45292.5);
    expect(excelSerial(new Date(2024, 0, 1, 23, 59), false)).toBe(45292);
    expect(excelSerial('')).toBeNull();
    expect(excelSerial('not a date')).toBeNull();
  });

  it('writes a valid workbook with typed, escaped cells', () => {
    const bytes = buildXlsx([{
      name: 'Bills: Nov/Dec',
      columns: [
        { header: 'Party' }, { header: 'Amount', type: 'money' },
        { header: 'Date', type: 'date' }, { header: 'Count', type: 'number' },
      ],
      rows: [['A & B <Pvt> "Ltd"\u0001', 1234.5, '2024-01-01', 3], ['Empty', null, '', '']],
    }]);
    const files = unzipStored(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining([
      '[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml',
    ]));
    // Sheet names cannot contain : or /
    expect(files['xl/workbook.xml']).toContain('<sheet name="Bills  Nov Dec"');
    const sheet = files['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('A &amp; B &lt;Pvt&gt; &quot;Ltd&quot;</t>');
    expect(sheet).not.toContain('\u0001');
    expect(sheet).toContain('<c r="B2" s="2"><v>1234.5</v></c>');
    expect(sheet).toContain('<c r="C2" s="3"><v>45292</v></c>');
    expect(sheet).toContain('<c r="D2" s="0"><v>3</v></c>');
    expect(sheet).not.toContain('r="B3"'); // blank cells are left out
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('<autoFilter ref="A1:D3"/>');
  });

  it('keeps sheet names unique and refuses an empty workbook', () => {
    const s = { name: 'Same', columns: [{ header: 'X' }], rows: [] };
    const files = unzipStored(buildXlsx([s, s]));
    expect(files['xl/workbook.xml']).toContain('name="Same"');
    expect(files['xl/workbook.xml']).toContain('name="Same 2"');
    expect(() => buildXlsx([])).toThrow();
  });
});

describe('AMC report sheets', () => {
  const today = new Date(2026, 10, 15, 10, 0); // 15 Nov 2026
  const parties = [
    { id: 1, name: 'Zen Spa', phone: '99', address: 'Adajan', amc_active: true, amc_day: 10, amc_rate: 2500, machine_type: 'free_to_use', machine_counts: { 1: 2, 2: 0 } },
    { id: 2, name: 'Aroma Hotel', amc_active: true, amc_day: 20, amc_rate: 1800, machine_type: 'purchased' },
    { id: 3, name: 'Old Client', amc_active: false, amc_day: null, amc_rate: 1000 },
    { id: 4, name: 'Walk-in Shop', amc_active: false, amc_rate: 0 },
    { id: 5, name: 'Done Already', amc_active: true, amc_day: 5, amc_rate: 900 },
  ];
  const sales = [
    { id: 11, party_id: 1, sale_date: '2026-11-10', total_amount: 2500, amount_received: 1000, payment_status: 'partial', sale_type: 'gst' },
    { id: 12, party_id: 1, sale_date: '2026-10-10', total_amount: 600, amount_received: 600, payment_status: 'paid', sale_type: 'cash' },
    { id: 13, party_id: 4, sale_date: '2026-11-01', total_amount: 300, amount_received: 0 },
  ];
  const saleItems = [
    { sale_id: 11, product_id: 7, quantity: 4 },
    { sale_id: 11, product_id: 8, quantity: 1 },
  ];
  const products = [{ id: 7, name: 'Rose Refill' }, { id: 8, name: 'Lavender Refill' }];
  const categories = [{ id: 1, name: 'Dispenser' }];
  const completions = [
    { party_id: 5, month: 11, year: 2026, completed_by: 'u1', completed_at: '2026-11-05T06:00:00Z' },
    { party_id: 1, month: 10, year: 2026, completed_by: 'u1', completed_at: '2026-10-10T06:00:00Z' },
    { party_id: 5, month: 10, year: 2026, completed_by: 'gone', completed_at: '2026-10-05T06:00:00Z' },
    { party_id: 4, month: 11, year: 2026, completed_by: 'u1', completed_at: '2026-11-01T06:00:00Z' },
  ];
  const profiles = [{ id: 'u1', full_name: 'Priya Shah' }];
  const [customers, history, bills] = buildAmcReportSheets({ parties, sales, saleItems, products, categories, completions, profiles, today });
  const col = (sheet, header) => sheet.columns.findIndex(c => c.header === header);
  const row = (sheet, name) => sheet.rows.find(r => r[col(sheet, 'Party')] === name);

  it('lists parties with AMC on or an AMC rate, by name', () => {
    expect(customers.rows.map(r => r[0])).toEqual(['Aroma Hotel', 'Done Already', 'Old Client', 'Zen Spa']);
  });

  it('shows this month\'s refill status like the Dashboard worklist', () => {
    const status = name => row(customers, name)[col(customers, 'Nov 2026 Refill')];
    expect(status('Zen Spa')).toBe('Overdue (5 days)');
    expect(status('Aroma Hotel')).toBe('Due on 20th');
    expect(status('Done Already')).toBe('Done');
    expect(status('Old Client')).toBe('AMC off');
    expect(refillStatus({ amc_active: true, amc_day: 15 }, false, 15)).toBe('Due today');
    expect(refillStatus({ amc_active: true, amc_day: 14 }, false, 15)).toBe('Overdue (1 day)');
  });

  it('totals bills, received and balance per party', () => {
    const zen = row(customers, 'Zen Spa');
    expect(zen[col(customers, 'Machines')]).toBe('2 × Dispenser');
    expect(zen[col(customers, 'Machine Type')]).toBe('Free to Use');
    expect(zen[col(customers, 'Bills')]).toBe(2);
    expect(zen[col(customers, 'Billed (₹)')]).toBe(3100);
    expect(zen[col(customers, 'Received (₹)')]).toBe(1600);
    expect(zen[col(customers, 'Balance (₹)')]).toBe(1500);
    expect(zen[col(customers, 'Refills Done')]).toBe(1);
    expect(zen[col(customers, 'Refilled On')]).toBe('');
    expect(zen[col(customers, 'Last Refill')]).toBe('2026-10-10T06:00:00Z');
    expect(row(customers, 'Old Client')[col(customers, 'Refill Day')]).toBe('');
  });

  it('lists refills of AMC parties only, newest first, with who did them', () => {
    expect(history.rows).toEqual([
      ['Done Already', 'Nov 2026', '2026-11-05T06:00:00Z', 'Priya Shah', ''],
      ['Zen Spa', 'Oct 2026', '2026-10-10T06:00:00Z', 'Priya Shah', ''],
      ['Done Already', 'Oct 2026', '2026-10-05T06:00:00Z', 'gone', ''],
    ]);
  });

  it('falls back to created_at when a refill row has no completed_at (demo store)', () => {
    const [c, h] = buildAmcReportSheets({
      parties: [parties[1]], today,
      completions: [{ party_id: 2, month: 11, year: 2026, completed_by: 'u1', created_at: '2026-11-02T05:00:00Z' }],
    });
    expect(c.rows[0][col(c, 'Refilled On')]).toBe('2026-11-02T05:00:00Z');
    expect(c.rows[0][col(c, 'Nov 2026 Refill')]).toBe('Done');
    expect(h.rows[0][2]).toBe('2026-11-02T05:00:00Z');
  });

  it('lists bills of AMC parties, newest first, flagging fixed-rate bills', () => {
    expect(bills.rows.map(r => r[0])).toEqual([11, 12]);
    const b11 = bills.rows[0];
    expect(b11[col(bills, 'Fixed AMC Rate')]).toBe('Yes');
    expect(b11[col(bills, 'Items')]).toBe('Rose Refill × 4, Lavender Refill × 1');
    expect(b11[col(bills, 'Balance (₹)')]).toBe(1500);
    expect(b11[col(bills, 'Type')]).toBe('GST');
    expect(bills.rows[1][col(bills, 'Fixed AMC Rate')]).toBe('No');
    expect(bills.rows[1][col(bills, 'Type')]).toBe('Cash (Kaccha)');
  });

  it('produces a workbook Excel can open', () => {
    const files = unzipStored(buildXlsx([customers, history, bills]));
    expect(files['xl/workbook.xml']).toContain('name="AMC Customers"');
    expect(files['xl/workbook.xml']).toContain('name="Refill History"');
    expect(files['xl/workbook.xml']).toContain('name="AMC Bills"');
    expect(files['xl/worksheets/sheet1.xml']).toContain('Zen Spa');
  });
});

describe('Parties page AMC report button', () => {
  let blobs;

  beforeEach(async () => {
    localStorage.clear();
    await auth.getSession();
    document.body.innerHTML = '<div id="sidebar"></div><div id="header"></div><div id="body"></div>';
    blobs = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(b => { blobs.push(b); return 'blob:test'; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { blobs.filename = this.download; });
  });
  afterEach(() => vi.restoreAllMocks());

  async function renderAs(role) {
    const { data: profiles } = await db.getAll('profiles');
    auth.currentUser = profiles.find(p => p.role === role);
    await renderParties(document.getElementById('body'), document.getElementById('header'));
  }

  it('is hidden from sellers', async () => {
    await renderAs('seller');
    expect(document.getElementById('btn-amc-report')).toBeNull();
    expect(document.getElementById('btn-add-party')).not.toBeNull();
  });

  it('downloads an .xlsx with the AMC parties for admins', async () => {
    const { data: parties } = await db.getAll('parties');
    await db.update('parties', parties[0].id, { amc_active: true, amc_day: 3, amc_rate: 2000 });
    await renderAs('admin');
    document.getElementById('btn-amc-report').click();
    for (let i = 0; i < 50 && blobs.length === 0; i++) await new Promise(r => setTimeout(r, 0));
    expect(blobs).toHaveLength(1);
    expect(blobs.filename).toMatch(/^amc_report_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(blobs[0].type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const files = unzipStored(new Uint8Array(await blobs[0].arrayBuffer()));
    expect(files['xl/worksheets/sheet1.xml']).toContain(parties[0].name.replace(/&/g, '&amp;'));
  });
});
