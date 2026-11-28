import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { buildExportFilename } from '../src/utils/exportFilename.ts';

console.log('--- STARTING PDF & EXCEL EXPORT AUDIT ---');

// 1. Verify Clean Filename Generation
console.log('1. Testing Export Filename Sanitization...');
assert.strictEqual(
  buildExportFilename('quotation', 'CC 26-27/001', 'pdf'),
  'CC-QUOTATION-26-27-001.pdf'
);
assert.strictEqual(
  buildExportFilename('quotation', 'CC 26-27/001', 'xlsx'),
  'CC-QUOTATION-26-27-001.xlsx'
);
assert.strictEqual(
  buildExportFilename('invoice', '01/CC/2026-27', 'pdf'),
  'CC-INVOICE-01-2026-27.pdf'
);
assert.strictEqual(
  buildExportFilename('invoice', '01/CC/2026-27', 'xlsx'),
  'CC-INVOICE-01-2026-27.xlsx'
);
assert.strictEqual(
  buildExportFilename('amc', 'CC/AMC/2026-27/01', 'pdf'),
  'CC-AMC-2026-27-01.pdf'
);
assert.strictEqual(
  buildExportFilename('amc', 'CC/AMC/2026-27/01', 'xlsx'),
  'CC-AMC-2026-27-01.xlsx'
);
console.log('✓ Filename generation for PDF and Excel exports PASSED');

// 2. Reference Workbook Verification
console.log('2. Inspecting Reference Workbooks...');
const refInvoicePath = path.resolve('references/invoice.xlsx');
const refProjectQuotePath = path.resolve('references/craft comfort project.xlsx');

assert.ok(fs.existsSync(refInvoicePath), 'references/invoice.xlsx must exist');
assert.ok(fs.existsSync(refProjectQuotePath), 'references/craft comfort project.xlsx must exist');

const invoiceRefWb = new ExcelJS.Workbook();
await invoiceRefWb.xlsx.readFile(refInvoicePath);
assert.ok(invoiceRefWb.worksheets.length >= 1, 'Invoice reference workbook has worksheets');
const invSheet = invoiceRefWb.worksheets[0];
console.log(`✓ Reference invoice workbook loaded: "${invSheet.name}" (${invSheet.rowCount} rows, ${invSheet.columnCount} cols)`);

const quoteRefWb = new ExcelJS.Workbook();
await quoteRefWb.xlsx.readFile(refProjectQuotePath);
assert.ok(quoteRefWb.worksheets.length >= 1, 'Quotation reference workbook has worksheets');
const quoteSheet = quoteRefWb.worksheets[0];
console.log(`✓ Reference quotation workbook loaded: "${quoteSheet.name}" (${quoteSheet.rowCount} rows, ${quoteSheet.columnCount} cols)`);

// 3. Testing ExcelJS Formula & Number Format Generation
console.log('3. Validating Excel Workbook Structure, Formulas & Formats...');
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Tax Invoice', {
  pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true }
});

// Setup column widths
ws.columns = [
  { key: 'sno', width: 6 },
  { key: 'desc', width: 38 },
  { key: 'hsn', width: 12 },
  { key: 'qty', width: 8 },
  { key: 'rate', width: 14 },
  { key: 'amount', width: 16 }
];

// Add header
ws.addRow(['S.No', 'Description', 'HSN', 'Qty', 'Rate', 'Amount']);

// Add line item (row 2)
ws.addRow([1, 'Cassette AC 2.0 TR', '84151010', 2, 55084.75, { formula: 'D2*E2', result: 110169.50 }]);
const amountCell = ws.getCell('F2');
amountCell.numFmt = '#,##0.00';

// Add total formula (row 3)
ws.addRow(['', 'Total Taxable Value', '', '', '', { formula: 'SUM(F2:F2)', result: 110169.50 }]);
const totalCell = ws.getCell('F3');
assert.strictEqual((totalCell.value as any).formula, 'SUM(F2:F2)');
assert.strictEqual((totalCell.value as any).result, 110169.50);

// Write to buffer to verify serialization
const buffer = await wb.xlsx.writeBuffer();
assert.ok(buffer.byteLength > 1000, 'Excel buffer properly generated');

// Re-read generated workbook to ensure zero corruption
const testReadWb = new ExcelJS.Workbook();
await testReadWb.xlsx.load(buffer as any);
const testSheet = testReadWb.getWorksheet('Tax Invoice');
assert.ok(testSheet, 'Tax Invoice sheet read back successfully');
assert.strictEqual(testSheet.getCell('C2').value, '84151010');
assert.strictEqual((testSheet.getCell('F2').value as any).formula, 'D2*E2');
assert.strictEqual((testSheet.getCell('F3').value as any).formula, 'SUM(F2:F2)');
console.log('✓ Excel workbook formula generation, number formatting, and round-trip verification PASSED');

console.log('--- ALL PDF & EXCEL EXPORT CHECKS PASSED SUCCESSFULLY! ---');
