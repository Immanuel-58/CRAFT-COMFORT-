import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { numberToIndianWords } from '../src/utils/numberToWords.ts';
import { round2, formatIndianCurrency, calculateInvoiceTotals, calculateQuotationTotals } from '../src/utils/calculations.ts';

console.log('--- STARTING EXTENDED EDGE-CASE & FINANCIAL QA TESTS ---');

// 1. Financial calculations & Indian numbering system (Crores, Lakhs, Paise, Negative)
console.log('1. Testing Number-to-Words & Edge-Case Calculations...');
assert.strictEqual(
  numberToIndianWords(0),
  'Rupees Zero Only'
);
assert.strictEqual(
  numberToIndianWords(102550750.50),
  'Rupees Ten Crore Twenty Five Lakh Fifty Thousand Seven Hundred Fifty and Fifty Paise Only'
);
assert.strictEqual(
  numberToIndianWords(10000000),
  'Rupees One Crore Only'
);
assert.strictEqual(
  numberToIndianWords(550000000),
  'Rupees Fifty Five Crore Only'
);
assert.strictEqual(
  numberToIndianWords(0.75),
  'Rupees Zero and Seventy Five Paise Only'
);
assert.strictEqual(
  numberToIndianWords(-4500.50),
  'Minus Rupees Four Thousand Five Hundred and Fifty Paise Only'
);

// Floating point round2 accuracy
assert.strictEqual(round2(0.1 + 0.2), 0.3);
assert.strictEqual(round2(1.005), 1.01);
assert.strictEqual(round2(35.555), 35.56);
assert.strictEqual(round2(1234567.894), 1234567.89);
assert.strictEqual(round2(1234567.895), 1234567.90);

// Currency formatting
assert.strictEqual(formatIndianCurrency(0), '₹0.00');
assert.strictEqual(formatIndianCurrency(1234567.89), '₹12,34,567.89');
assert.strictEqual(formatIndianCurrency(-45000.5), '-₹45,000.50');

console.log('✓ Number-to-Words and currency precision tests PASSED');

// 2. Document totals calculation for Tax Invoices and Quotations
console.log('2. Testing Document Totals Calculation (Intra-state vs Inter-state)...');

// Intra-state (AP to AP): CGST 9% + SGST 9% on 18% item
const intraInvoice: any = {
  isInterState: false,
  items: [
    {
      description: 'Ductable AC 5.5 TR',
      quantity: 2,
      rate: 45000,
      gstRate: 18,
      hsn: '84151010'
    }
  ],
  discountAmount: 0,
  additionalCharges: 0,
  roundOff: 0
};

const intraTotals = calculateInvoiceTotals(intraInvoice);
assert.strictEqual(intraTotals.subtotal, 90000);
assert.strictEqual(intraTotals.totalCgst, 8100);
assert.strictEqual(intraTotals.totalSgst, 8100);
assert.strictEqual(intraTotals.totalIgst, 0);
assert.strictEqual(intraTotals.totalGst, 16200);
assert.strictEqual(intraTotals.grandTotal, 106200);

// Inter-state (AP to Telangana): IGST 18%
const interInvoice: any = {
  isInterState: true,
  items: [
    {
      description: 'VRV IV Outdoor 10 HP',
      quantity: 1,
      rate: 250000,
      gstRate: 18,
      hsn: '84151010'
    }
  ],
  discountAmount: 0,
  additionalCharges: 0,
  roundOff: 0
};

const interTotals = calculateInvoiceTotals(interInvoice);
assert.strictEqual(interTotals.subtotal, 250000);
assert.strictEqual(interTotals.totalCgst, 0);
assert.strictEqual(interTotals.totalSgst, 0);
assert.strictEqual(interTotals.totalIgst, 45000);
assert.strictEqual(interTotals.totalGst, 45000);
assert.strictEqual(interTotals.grandTotal, 295000);

console.log('✓ Document Tax Totals (CGST/SGST/IGST) PASSED');

// 3. API Integration Suite on isolated test server
console.log('3. Starting API Edge-Case Tests on Isolated Database...');
const TEST_DIR = path.resolve(process.cwd(), 'tests', 'tmp_edge_qa_' + Date.now());
fs.mkdirSync(TEST_DIR, { recursive: true });
const TEST_DB = path.join(TEST_DIR, 'qa_edge.db');
process.env.CRAFT_COMFORT_DB_PATH = TEST_DB;
process.env.CRAFT_COMFORT_BACKUPS_DIR = path.join(TEST_DIR, 'backups');

const { initializeServerApp } = await import('../server/index.ts');
const { closeDb } = await import('../server/db.ts');

const server = await initializeServerApp();
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
const addr = server.address() as { port: number };
const BASE = `http://127.0.0.1:${addr.port}`;

class TestClient {
  cookie = '';
  csrf = '';

  async req(method: string, urlPath: string, body?: unknown) {
    const headers: Record<string, string> = {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(this.cookie ? { Cookie: this.cookie } : {}),
      ...(this.csrf && method !== 'GET' ? { 'X-CSRF-Token': this.csrf } : {}),
    };
    const res = await fetch(`${BASE}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.getSetCookie?.() || [];
    for (const c of setCookie) {
      const [nv] = c.split(';');
      const eq = nv.indexOf('=');
      const name = nv.slice(0, eq).trim();
      const val = decodeURIComponent(nv.slice(eq + 1).trim());
      if (name === 'cc_session') {
        this.cookie = val ? `cc_session=${encodeURIComponent(val)}` : '';
      } else if (name === 'cc_csrf') {
        this.csrf = val;
      }
    }
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, body: json, data: json, text };
  }
}

const client = new TestClient();

// Setup Admin
const setupRes = await client.req('POST', '/api/auth/setup', {
  username: 'admin',
  password: 'AdminPassword123!',
  fullName: 'System Administrator'
});
assert.strictEqual(setupRes.status, 201);

// Create Customer
const custRes = await client.req('POST', '/api/customers', {
  name: 'Apollo Hospital Kakinada',
  gstin: '37AAAAA0000A1Z5',
  state: 'Andhra Pradesh',
  stateCode: '37',
  contactPerson: 'Dr. Rao',
  phone: '9848012345',
  email: 'contact@apollo.com',
  billingAddress: 'Main Road, Kakinada, AP'
});
assert.strictEqual(custRes.status, 201);
const customerId = custRes.data.id;

// Create Quotation
const quoteRes = await client.req('POST', '/api/documents', {
  documentType: 'quotation',
  customerId,
  customerName: 'Apollo Hospital Kakinada',
  documentNumber: 'CC 26-27/005',
  documentDate: '28-11-2026',
  validUntil: '2026-12-28',
  totalAmount: 130000,
  gstAmount: 19830,
  status: 'Approved',
  data: {
    quotationNumber: 'CC 26-27/005',
    customerId,
    customer: { name: 'Apollo Hospital Kakinada', address: 'Main Road, Kakinada, AP' },
    equipmentItems: [
      { id: '1', sNo: 1, description: 'Cassette AC 2.0 TR', quantity: 2, price: 65000, specialPrice: 65000, amount: 130000 }
    ],
    gstInclusiveRate: 18,
  }
});
assert.strictEqual(quoteRes.status, 201);
const quoteId = quoteRes.data.id;

// Convert to Invoice
console.log('Testing Quotation Conversion & Double-Conversion Conflict Prevention...');
const convRes1 = await client.req('POST', `/api/documents/${quoteId}/convert-to-invoice`);
assert.strictEqual(convRes1.status, 201);
const invoiceId = convRes1.data.id;
assert.ok(invoiceId, 'Invoice created');

// Double conversion attempt
const convRes2 = await client.req('POST', `/api/documents/${quoteId}/convert-to-invoice`);
assert.strictEqual(convRes2.status, 409, 'Double conversion must return 409 Conflict');
assert.ok(convRes2.data.error.includes('already converted'), 'Includes informative error message');
console.log('✓ Double-conversion prevented with 409 Conflict');

// Test Inventory validation
console.log('Testing Inventory Stock Boundary Validation...');
const partRes = await client.req('POST', '/api/inventory', {
  itemName: 'Rotary Compressor 2TR R32',
  category: 'Spares',
  unit: 'Nos',
  purchasePrice: 9000,
  sellingPrice: 12000,
  currentStock: 5,
  minimumStock: 2,
});
assert.strictEqual(partRes.status, 201);
const partId = partRes.data.id;

const negQtyRes = await client.req('POST', `/api/inventory/${partId}/movement`, {
  movementType: 'Stock In',
  quantity: -2,
  notes: 'Invalid negative quantity'
});
assert.strictEqual(negQtyRes.status, 400, 'Negative quantity must be rejected');

const excessOutRes = await client.req('POST', `/api/inventory/${partId}/movement`, {
  movementType: 'Stock Out',
  quantity: 10,
  notes: 'Attempting to withdraw more than available'
});
assert.strictEqual(excessOutRes.status, 400, 'Over-depletion must be rejected');
console.log('✓ Negative stock & over-depletion rejected with 400 Bad Request');

// Test negative note validation
console.log('Testing Negative Credit/Debit Note Validation...');
const negNoteRes = await client.req('POST', '/api/adjustment-notes', {
  noteType: 'credit_note',
  invoiceId,
  noteDate: '2026-11-28',
  reason: 'Price adjustment',
  subtotal: -5000,
  gstAmount: -900
});
assert.strictEqual(negNoteRes.status, 400, 'Negative note amount must be rejected');
console.log('✓ Negative credit/debit notes rejected with 400 Bad Request');

// Test Backup & Restore Safety Log
console.log('Testing Backup & Restore Safety Log Tracking...');
const { createDatabaseBackup, restoreBackupById } = await import('../server/backup.ts');
const bRes = (await createDatabaseBackup('manual', 'admin')) as any;
assert.ok(bRes.id, 'Backup created');

const rRes = await restoreBackupById(bRes.id, { id: 'admin', username: 'admin', role: 'Administrator', fullName: 'Admin' }, '127.0.0.1');
assert.ok(rRes.restored, 'Backup restored');
assert.ok(rRes.safetyBackupFilename, 'Safety backup recorded before restore');

const checkDb = new DatabaseSync(TEST_DB);
const backups = checkDb.prepare('SELECT * FROM backup_history ORDER BY created_at DESC').all();
assert.ok(backups.length >= 2, 'Restored DB preserves backup history including safety backup');
checkDb.close();
console.log('✓ Backup & Restore safety tracking verified');

await new Promise<void>(resolve => server.close(() => resolve()));
closeDb();

// Clean up isolated test dir
try {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
} catch {}

console.log('--- ALL EXTENDED QA TESTS PASSED SUCCESSFULLY! ---');
