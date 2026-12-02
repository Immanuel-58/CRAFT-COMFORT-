import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateAmcTotals,
  calculateInvoiceTotals,
  calculateQuotationTotals,
} from '../src/utils/calculations.ts';
import { deleteRowAt, duplicateRowAt, insertRowAt, moveRow } from '../src/utils/tableOps.ts';
import {
  buildAmcDocxBlob,
  buildInvoiceDocxBlob,
  buildQuotationDocxBlob,
} from '../src/utils/wordExport.ts';
import {
  buildAmcPptxBlob,
  buildInvoicePptxBlob,
  buildQuotationPptxBlob,
} from '../src/utils/pptxExport.ts';
import { DEFAULT_COMPANY_PROFILE } from '../src/config/defaultCompany.ts';
import { INITIAL_BLANK_QUOTATION } from '../src/config/defaultQuotation.ts';
import { INITIAL_BLANK_INVOICE } from '../src/config/defaultInvoice.ts';
import { INITIAL_BLANK_AMC } from '../src/config/defaultAmc.ts';

test('Quotation GST Exclusive, Inclusive, and Without GST at 18% and 24%', () => {
  const baseQ = {
    ...INITIAL_BLANK_QUOTATION,
    equipmentItems: [
      {
        id: 'q1',
        sNo: 1,
        description: 'VRF Outdoor Unit',
        quantity: 1,
        price: 10000,
        specialPrice: 10000,
        amount: 10000,
      },
    ],
  };

  // 18% Exclusive
  const ex18 = calculateQuotationTotals({ ...baseQ, gstMode: 'exclusive', gstInclusiveRate: 18 });
  assert.equal(ex18.taxableAmount, 10000);
  assert.equal(ex18.totalGst, 1800);
  assert.equal(ex18.totalCgst, 900);
  assert.equal(ex18.totalSgst, 900);
  assert.equal(ex18.totalAmount, 11800);

  // 18% Inclusive
  const in18 = calculateQuotationTotals({ ...baseQ, gstMode: 'inclusive', gstInclusiveRate: 18 });
  assert.equal(in18.taxableAmount, 8474.58);
  assert.equal(in18.totalGst, 1525.42);
  assert.equal(in18.totalAmount, 10000);

  // 18% Without GST
  const no18 = calculateQuotationTotals({ ...baseQ, gstMode: 'none', gstInclusiveRate: 18 });
  assert.equal(no18.taxableAmount, 10000);
  assert.equal(no18.totalGst, 0);
  assert.equal(no18.totalAmount, 10000);

  // 24% Exclusive
  const ex24 = calculateQuotationTotals({ ...baseQ, gstMode: 'exclusive', gstInclusiveRate: 24 });
  assert.equal(ex24.taxableAmount, 10000);
  assert.equal(ex24.totalGst, 2400);
  assert.equal(ex24.totalAmount, 12400);

  // 24% Inclusive
  const in24 = calculateQuotationTotals({ ...baseQ, gstMode: 'inclusive', gstInclusiveRate: 24 });
  assert.equal(in24.taxableAmount, 8064.52);
  assert.equal(in24.totalGst, 1935.48);
  assert.equal(in24.totalAmount, 10000);

  // 24% Without GST
  const no24 = calculateQuotationTotals({ ...baseQ, gstMode: 'none', gstInclusiveRate: 24 });
  assert.equal(no24.taxableAmount, 10000);
  assert.equal(no24.totalGst, 0);
  assert.equal(no24.totalAmount, 10000);
});

test('Mixed per-item GST rates & Inter-State IGST vs Intra-State CGST+SGST', () => {
  const inv = {
    ...INITIAL_BLANK_INVOICE,
    gstMode: 'exclusive' as const,
    isInterState: true,
    items: [
      { id: 'i1', sNo: 1, description: 'Item 5%', hsn: '8415', gstRate: 5, uom: 'Nos', quantity: 1, rate: 10000, amount: 10000 },
      { id: 'i2', sNo: 2, description: 'Item 18%', hsn: '8415', gstRate: 18, uom: 'Nos', quantity: 1, rate: 10000, amount: 10000 },
    ],
  };

  const igstTotals = calculateInvoiceTotals(inv);
  assert.equal(igstTotals.taxableAmount, 20000);
  assert.equal(igstTotals.totalIgst, 2300); // 500 + 1800
  assert.equal(igstTotals.totalCgst, 0);
  assert.equal(igstTotals.grandTotal, 22300);

  const cgstTotals = calculateInvoiceTotals({ ...inv, isInterState: false });
  assert.equal(cgstTotals.totalCgst, 1150);
  assert.equal(cgstTotals.totalSgst, 1150);
  assert.equal(cgstTotals.totalIgst, 0);
  assert.equal(cgstTotals.grandTotal, 22300);
});

test('AMC GST Exclusive, Inclusive & Without GST', () => {
  const amc = {
    ...INITIAL_BLANK_AMC,
    pricingItems: [
      { id: 'a1', sNo: 1, description: 'VRF 10HP', typeOfContract: 'COMP', pricePerUnit: 1000, unitLabel: 'Per HP', quantity: 10, amount: 10000 },
    ],
    gstRate: 18,
  };
  assert.equal(calculateAmcTotals({ ...amc, gstMode: 'exclusive' }).grandTotal, 11800);
  assert.equal(calculateAmcTotals({ ...amc, gstMode: 'inclusive' }).taxableAmount, 8474.58);
  assert.equal(calculateAmcTotals({ ...amc, gstMode: 'none' }).gstAmount, 0);
});

test('Dynamic Table Row Operations (insert, duplicate, move, delete)', () => {
  const rows = [
    { id: 'r1', sNo: 1, name: 'A' },
    { id: 'r2', sNo: 2, name: 'B' },
  ];
  const inserted = insertRowAt(rows, 1, { id: 'r3', sNo: 99, name: 'C' });
  assert.deepEqual(inserted.map(r => `${r.sNo}:${r.name}`), ['1:A', '2:C', '3:B']);

  const duped = duplicateRowAt(inserted, 0, 'r');
  assert.equal(duped.length, 4);
  assert.equal(duped[1].name, 'A');
  assert.notEqual(duped[0].id, duped[1].id);

  const moved = moveRow(duped, 0, 1);
  assert.equal(moved[1].sNo, 2);

  const deleted = deleteRowAt(moved, 'r3', 1);
  assert.equal(deleted.length, 3);
  assert.deepEqual(deleted.map(r => r.sNo), [1, 2, 3]);
});

test('Word (.docx) and PowerPoint (.pptx) exports produce valid zip archives with embedded stamp', async () => {
  const stampPath = path.resolve('public/assets/craft_comfort_stamp.png');
  const stampBytes = new Uint8Array(fs.readFileSync(stampPath));
  const stampBase64 = `data:image/png;base64,${Buffer.from(stampBytes).toString('base64')}`;

  const qDocx = await buildQuotationDocxBlob(INITIAL_BLANK_QUOTATION, DEFAULT_COMPANY_PROFILE, stampBytes);
  const iDocx = await buildInvoiceDocxBlob(INITIAL_BLANK_INVOICE, DEFAULT_COMPANY_PROFILE, stampBytes);
  const aDocx = await buildAmcDocxBlob(INITIAL_BLANK_AMC, DEFAULT_COMPANY_PROFILE, stampBytes);

  for (const blob of [qDocx, iDocx, aDocx]) {
    const buf = Buffer.from(await blob.arrayBuffer());
    assert.ok(buf.length > 5000, 'DOCX should be non-empty');
    assert.equal(buf.subarray(0, 2).toString('ascii'), 'PK', 'DOCX must be a valid ZIP archive');
  }

  const qPptx = await buildQuotationPptxBlob(INITIAL_BLANK_QUOTATION, DEFAULT_COMPANY_PROFILE, { stampBase64 });
  const iPptx = await buildInvoicePptxBlob(INITIAL_BLANK_INVOICE, DEFAULT_COMPANY_PROFILE, { stampBase64 });
  const aPptx = await buildAmcPptxBlob(INITIAL_BLANK_AMC, DEFAULT_COMPANY_PROFILE, { stampBase64 });

  for (const blob of [qPptx, iPptx, aPptx]) {
    const buf = Buffer.from(await blob.arrayBuffer());
    assert.ok(buf.length > 5000, 'PPTX should be non-empty');
    assert.equal(buf.subarray(0, 2).toString('ascii'), 'PK', 'PPTX must be a valid ZIP archive');
  }
});

test('Unwanted headings and marketing sentences are absent from document templates', () => {
  const amcDoc = fs.readFileSync(path.resolve('src/components/documents/AmcDocument.tsx'), 'utf8');
  const qDoc = fs.readFileSync(path.resolve('src/components/documents/QuotationDocument.tsx'), 'utf8');
  const iDoc = fs.readFileSync(path.resolve('src/components/documents/TaxInvoiceDocument.tsx'), 'utf8');

  assert.equal(/Commercial Proposal/i.test(amcDoc), false, 'AMC must not contain Commercial Proposal');
  assert.equal(/uninterrupted cooling comfort/i.test(amcDoc), false, 'AMC must not contain unwanted marketing sentence');
  assert.equal(/Prepared by\s+\{?company\.name/i.test(qDoc), false, 'Quotation must not hardcode Prepared by Craft Comfort');
  assert.equal(/Prepared by Craft Comfort/i.test(iDoc), false, 'Invoice must not hardcode Prepared by Craft Comfort');
});
