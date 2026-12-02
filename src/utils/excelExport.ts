import ExcelJS from 'exceljs';
import type { QuotationData } from '../types/quotation';
import type { TaxInvoiceData } from '../types/invoice';
import type { AmcData } from '../types/amc';
import type { CompanyProfile } from '../types/company';
import type { BusinessReportData } from '../types/operations';
import {
  calculateAmcTotals,
  calculateInvoiceTotals,
  calculateQuotationTotals,
} from './calculations';
import { numberToIndianWords } from './numberToWords';
import { buildExportFilename } from './pdfExport';

async function fetchImageBase64(url: string): Promise<{ base64: string; extension: 'png' | 'jpeg' } | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const ext: 'png' | 'jpeg' = blob.type.includes('jpeg') || blob.type.includes('jpg') ? 'jpeg' : 'png';
    return await new Promise(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        resolve({ base64: result, extension: ext });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function downloadWorkbook(buffer: ArrayBuffer, filename: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF1A1A1A' } },
  left: { style: 'thin', color: { argb: 'FF1A1A1A' } },
  bottom: { style: 'thin', color: { argb: 'FF1A1A1A' } },
  right: { style: 'thin', color: { argb: 'FF1A1A1A' } },
};

function applyBorderToRange(
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  startCol: number,
  endCol: number
) {
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      ws.getCell(r, c).border = THIN_BORDER;
    }
  }
}

/**
 * Export Quotation to .xlsx matching craft comfort project.xlsx layout with live Excel formulas
 */
export async function exportQuotationToExcel(
  data: QuotationData,
  company: CompanyProfile
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.legalEntityName || 'CRAFT COMFORT HVAC Solutions';
  wb.created = new Date();

  const ws = wb.addWorksheet('Quotation', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
  });

  // Reference column widths from craft comfort project.xlsx
  ws.columns = [
    { key: 'sno', width: 13.5 },
    { key: 'desc', width: 57 },
    { key: 'qty', width: 8.5 },
    { key: 'price', width: 15 },
    { key: 'splPrice', width: 18 },
    { key: 'amount', width: 21.5 },
  ];

  // Row 1: QUOTATION Header & Mitsubishi Electric branding
  ws.mergeCells('A1:D1');
  ws.mergeCells('E1:F1');
  ws.getRow(1).height = 58;
  const titleCell = ws.getCell('A1');
  titleCell.value = {
    richText: [
      { text: 'QUOTATION\n', font: { size: 18, bold: true, color: { argb: 'FF1F4E78' }, name: 'Calibri' } },
      {
        text: company.serviceDescription || 'Supply, Installation & Commissioning of Air Conditioning Systems',
        font: { size: 10, color: { argb: 'FF404040' }, name: 'Calibri' },
      },
    ],
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  if (company.branding.showMitsubishiLogo && company.branding.mitsubishiLogoUrl) {
    const logoImg = await fetchImageBase64(company.branding.mitsubishiLogoUrl);
    if (logoImg) {
      const imgId = wb.addImage({ base64: logoImg.base64, extension: logoImg.extension });
      ws.addImage(imgId, {
        tl: { col: 4.35, row: 0.15 },
        ext: { width: 145, height: 58 },
      });
    }
  }

  // Row 2: Company Name Blue Banner
  ws.mergeCells('A2:F2');
  ws.getRow(2).height = 20;
  const compBanner = ws.getCell('A2');
  compBanner.value = (company.legalEntityName || 'CRAFT COMFORT HVAC Solutions').toUpperCase();
  compBanner.font = { size: 12, bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
  compBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  compBanner.alignment = { vertical: 'middle', horizontal: 'center' };
  applyBorderToRange(ws, 2, 2, 1, 6);

  // Row 3: Division Subtitle
  ws.mergeCells('A3:F3');
  ws.getRow(3).height = 17;
  const subCell = ws.getCell('A3');
  subCell.value = company.divisionSubtitle || 'HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems';
  subCell.font = { size: 10, bold: true, name: 'Calibri' };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };
  applyBorderToRange(ws, 3, 3, 1, 6);

  // Row 4: Address Banner
  ws.mergeCells('A4:F4');
  ws.getRow(4).height = 17;
  const addrCell = ws.getCell('A4');
  addrCell.value = company.address;
  addrCell.font = { size: 10, bold: true, name: 'Calibri' };
  addrCell.alignment = { vertical: 'middle', horizontal: 'center' };
  applyBorderToRange(ws, 4, 4, 1, 6);

  // Rows 5-8: Customer Info (A-B) & Quotation Meta (C-F)
  const customerLines = [
    'To',
    data.customer.name || '',
    data.customer.phone ? `Ph: ${data.customer.phone}` : '',
    [data.customer.address, data.customer.city].filter(Boolean).join(', ') +
      (data.customer.gstin ? ` | GSTIN: ${data.customer.gstin}` : ''),
  ];
  const metaPairs: Array<[string, string]> = [
    ['Quot. No:', data.quotationNumber],
    ['Date:', data.date],
    ['Reference:', data.reference],
    ['Payment Terms:', data.paymentTerms],
  ];

  for (let i = 0; i < 4; i++) {
    const r = 5 + i;
    ws.getRow(r).height = 16.5;
    ws.mergeCells(r, 1, r, 2);
    ws.mergeCells(r, 4, r, 6);

    const custCell = ws.getCell(r, 1);
    custCell.value = customerLines[i];
    custCell.font = { size: 10, bold: i === 0 || i === 1, name: 'Calibri' };
    custCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

    const metaLabelCell = ws.getCell(r, 3);
    metaLabelCell.value = metaPairs[i][0];
    metaLabelCell.font = { size: 10, bold: true, name: 'Calibri' };
    metaLabelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
    metaLabelCell.alignment = { vertical: 'middle', horizontal: 'left' };

    const metaValCell = ws.getCell(r, 4);
    metaValCell.value = metaPairs[i][1];
    metaValCell.font = { size: 10, bold: i === 0, name: 'Calibri' };
    metaValCell.alignment = { vertical: 'middle', horizontal: 'left' };

    applyBorderToRange(ws, r, r, 1, 6);
  }

  // Row 9: Greeting & Intro Text
  ws.mergeCells('A9:F9');
  ws.getRow(9).height = 46;
  const introCell = ws.getCell('A9');
  introCell.value = `Dear sir,\n${data.introText.replace(/^Dear sir,?\s*/i, '')}`;
  introCell.font = { size: 10, name: 'Calibri' };
  introCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  applyBorderToRange(ws, 9, 9, 1, 6);

  // Row 10: Equipment Table Header
  ws.getRow(10).height = 19;
  const eqHeaders = ['S. No', 'Description of Equipment (A)', 'Qty', 'Price', 'Spl. Price', 'Amount'];
  eqHeaders.forEach((h, idx) => {
    const cell = ws.getCell(10, idx + 1);
    cell.value = h;
    cell.font = { size: 10.5, bold: true, name: 'Calibri' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE699' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 1 ? 'left' : idx >= 3 ? 'right' : 'center',
    };
  });
  applyBorderToRange(ws, 10, 10, 1, 6);

  // Equipment Rows
  const eqStartRow = 11;
  const {
    totalQuantity,
    equipmentSubtotal,
    discountAmount,
    additionalCharges,
    roundOff,
    totalAmount,
  } = calculateQuotationTotals(data);
  const items = data.equipmentItems.length > 0 ? data.equipmentItems : [
    { id: 'empty', sNo: 1, description: '', quantity: 0, price: 0, specialPrice: 0, amount: 0 },
  ];

  items.forEach((item, idx) => {
    const r = eqStartRow + idx;
    ws.getRow(r).height = 18;
    ws.getCell(r, 1).value = item.sNo || idx + 1;
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 2).value = item.description;
    ws.getCell(r, 2).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

    ws.getCell(r, 3).value = Number(item.quantity) || 0;
    ws.getCell(r, 3).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(r, 3).numFmt = '0.00';

    ws.getCell(r, 4).value = Number(item.price) || 0;
    ws.getCell(r, 4).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 4).numFmt = '#,##0.00';

    ws.getCell(r, 5).value = Number(item.specialPrice) || 0;
    ws.getCell(r, 5).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 5).numFmt = '#,##0.00';

    const rowAmount = (Number(item.quantity) || 0) * (Number(item.specialPrice) || 0);
    ws.getCell(r, 6).value = { formula: `E${r}*C${r}`, result: rowAmount };
    ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 6).numFmt = '#,##0.00';
    ws.getCell(r, 6).font = { size: 10, bold: true, name: 'Calibri' };

    applyBorderToRange(ws, r, r, 1, 6);
  });

  const eqEndRow = eqStartRow + items.length - 1;
  const eqTotalRow = eqEndRow + 1;
  ws.getRow(eqTotalRow).height = 18;
  ws.mergeCells(eqTotalRow, 1, eqTotalRow, 2);
  ws.getCell(eqTotalRow, 1).value = 'Total Equipment';
  ws.getCell(eqTotalRow, 1).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(eqTotalRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };

  ws.getCell(eqTotalRow, 3).value = { formula: `SUM(C${eqStartRow}:C${eqEndRow})`, result: totalQuantity };
  ws.getCell(eqTotalRow, 3).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(eqTotalRow, 3).alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getCell(eqTotalRow, 3).numFmt = '0.00';

  ws.mergeCells(eqTotalRow, 4, eqTotalRow, 5);
  ws.getCell(eqTotalRow, 6).value = {
    formula: `SUM(F${eqStartRow}:F${eqEndRow})`,
    result: equipmentSubtotal,
  };
  ws.getCell(eqTotalRow, 6).font = { size: 10.5, bold: true, name: 'Calibri' };
  ws.getCell(eqTotalRow, 6).alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getCell(eqTotalRow, 6).numFmt = '#,##0.00';
  applyBorderToRange(ws, eqTotalRow, eqTotalRow, 1, 6);

  let nextAfterEqTotal = eqTotalRow + 1;
  const hasAdjustments = discountAmount !== 0 || additionalCharges !== 0 || roundOff !== 0;
  if (hasAdjustments) {
    if (discountAmount !== 0) {
      const r = nextAfterEqTotal++;
      ws.getRow(r).height = 17;
      ws.mergeCells(r, 1, r, 5);
      ws.getCell(r, 1).value = 'Less: Discount';
      ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
      ws.getCell(r, 6).value = -discountAmount;
      ws.getCell(r, 6).numFmt = '#,##0.00';
      ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'right' };
      applyBorderToRange(ws, r, r, 1, 6);
    }
    if (additionalCharges !== 0) {
      const r = nextAfterEqTotal++;
      ws.getRow(r).height = 17;
      ws.mergeCells(r, 1, r, 5);
      ws.getCell(r, 1).value = 'Add: Additional Charges';
      ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
      ws.getCell(r, 6).value = additionalCharges;
      ws.getCell(r, 6).numFmt = '#,##0.00';
      ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'right' };
      applyBorderToRange(ws, r, r, 1, 6);
    }
    if (roundOff !== 0) {
      const r = nextAfterEqTotal++;
      ws.getRow(r).height = 17;
      ws.mergeCells(r, 1, r, 5);
      ws.getCell(r, 1).value = 'Round Off';
      ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
      ws.getCell(r, 6).value = roundOff;
      ws.getCell(r, 6).numFmt = '#,##0.00';
      ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'right' };
      applyBorderToRange(ws, r, r, 1, 6);
    }
    const netRow = nextAfterEqTotal++;
    ws.getRow(netRow).height = 18;
    ws.mergeCells(netRow, 1, netRow, 5);
    ws.getCell(netRow, 1).value = 'Net Quoted Total';
    ws.getCell(netRow, 1).font = { size: 10.5, bold: true, name: 'Calibri' };
    ws.getCell(netRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(netRow, 6).value = {
      formula: `SUM(F${eqTotalRow}:F${netRow - 1})`,
      result: totalAmount,
    };
    ws.getCell(netRow, 6).font = { size: 10.5, bold: true, name: 'Calibri' };
    ws.getCell(netRow, 6).numFmt = '#,##0.00';
    ws.getCell(netRow, 6).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, netRow, netRow, 1, 6);
  }

  // GST Notice Row
  const gstNoteRow = nextAfterEqTotal;
  ws.mergeCells(gstNoteRow, 1, gstNoteRow, 6);
  ws.getRow(gstNoteRow).height = 16;
  const gstCell = ws.getCell(gstNoteRow, 1);
  const qTotals = calculateQuotationTotals(data);
  gstCell.value =
    qTotals.gstMode === 'none'
      ? '(Quoted prices are Without GST — Tax Not Applicable)'
      : qTotals.gstMode === 'exclusive'
      ? `(Quoted prices are Exclusive of GST @ ${qTotals.gstRate}% | Taxable: ₹${qTotals.taxableAmount.toFixed(2)} | GST: ₹${qTotals.totalGst.toFixed(2)} | Grand Total: ₹${qTotals.totalAmount.toFixed(2)})`
      : `(Quoted prices are Inclusive of GST @ ${qTotals.gstRate}% | Taxable: ₹${qTotals.taxableAmount.toFixed(2)} | Included GST: ₹${qTotals.totalGst.toFixed(2)})`;
  gstCell.font = { size: 9.5, italic: true, name: 'Calibri' };
  gstCell.alignment = { vertical: 'middle', horizontal: 'right' };

  // Installation Works Header
  const instHeaderRow = gstNoteRow + 1;
  ws.getRow(instHeaderRow).height = 19;
  ws.mergeCells(instHeaderRow, 3, instHeaderRow, 4);
  ws.getCell(instHeaderRow, 1).value = 'S. No';
  ws.getCell(instHeaderRow, 2).value = 'Installation & Associated Works (Low Side - B)';
  ws.getCell(instHeaderRow, 3).value = 'Rate';
  ws.getCell(instHeaderRow, 5).value = 'Unit';
  ws.getCell(instHeaderRow, 6).value = 'Remarks';

  for (let c = 1; c <= 6; c++) {
    const cell = ws.getCell(instHeaderRow, c);
    cell.font = { size: 10.5, bold: true, name: 'Calibri' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE699' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 2 ? 'left' : c === 3 ? 'right' : 'center',
    };
  }
  applyBorderToRange(ws, instHeaderRow, instHeaderRow, 1, 6);

  // Installation Rows
  let currentRow = instHeaderRow + 1;
  data.installationItems.forEach((inst, idx) => {
    ws.getRow(currentRow).height = 17;
    ws.mergeCells(currentRow, 3, currentRow, 4);

    ws.getCell(currentRow, 1).value = inst.sNo || idx + 1;
    ws.getCell(currentRow, 1).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(currentRow, 2).value = inst.description;
    ws.getCell(currentRow, 2).alignment = { vertical: 'middle', horizontal: 'left' };

    const numRate = Number(inst.rate);
    ws.getCell(currentRow, 3).value = isNaN(numRate) ? inst.rate : numRate;
    ws.getCell(currentRow, 3).alignment = { vertical: 'middle', horizontal: 'right' };
    if (!isNaN(numRate)) ws.getCell(currentRow, 3).numFmt = '₹#,##0.00';

    ws.getCell(currentRow, 5).value = inst.unit;
    ws.getCell(currentRow, 5).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(currentRow, 6).value = inst.remarks;
    ws.getCell(currentRow, 6).alignment = { vertical: 'middle', horizontal: 'center' };

    applyBorderToRange(ws, currentRow, currentRow, 1, 6);
    currentRow++;
  });

  // Blank spacer
  ws.getRow(currentRow).height = 10;
  currentRow++;

  // Stock & Signatory row
  ws.getRow(currentRow).height = 17;
  ws.mergeCells(currentRow, 1, currentRow, 3);
  ws.mergeCells(currentRow, 4, currentRow, 6);
  ws.getCell(currentRow, 1).value = data.stockAvailability || 'Stock: As per availability';
  ws.getCell(currentRow, 1).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(currentRow, 4).value = data.authorizedSignatoryText || company.branding.authorizedSignatoryLabel;
  ws.getCell(currentRow, 4).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(currentRow, 4).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, currentRow, currentRow, 1, 6);
  currentRow++;

  // BANK DETAILS Banner
  ws.getRow(currentRow).height = 18;
  ws.mergeCells(currentRow, 1, currentRow, 6);
  const bankBanner = ws.getCell(currentRow, 1);
  bankBanner.value = 'BANK DETAILS FOR PAYMENT';
  bankBanner.font = { size: 10.5, bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
  bankBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
  bankBanner.alignment = { vertical: 'middle', horizontal: 'center' };
  applyBorderToRange(ws, currentRow, currentRow, 1, 6);
  currentRow++;

  const bankStartRow = currentRow;
  const bankRows: Array<[string, string]> = [
    ['Name of Beneficiary', company.bankDetails.beneficiaryName],
    ['Name of Bank', company.bankDetails.bankName],
    ['Account Type', company.bankDetails.accountType],
    ['Account Number', company.bankDetails.accountNumber],
    ['IFSC Code', company.bankDetails.ifscCode],
    ['Branch Address', company.bankDetails.branchAddress],
  ];

  // Merge stamp area across E:F for the 6 bank rows
  ws.mergeCells(bankStartRow, 5, bankStartRow + 5, 6);

  bankRows.forEach(([label, val], idx) => {
    const r = bankStartRow + idx;
    ws.getRow(r).height = 16;
    ws.mergeCells(r, 1, r, 2);
    ws.mergeCells(r, 3, r, 4);

    ws.getCell(r, 1).value = label;
    ws.getCell(r, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(r, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };

    ws.getCell(r, 3).value = val;
    ws.getCell(r, 3).font = { size: 10, bold: idx === 0 || idx === 3 || idx === 4, name: 'Calibri' };

    applyBorderToRange(ws, r, r, 1, 6);
  });

  if (company.branding.showStamp && company.branding.stampImageUrl) {
    const stampImg = await fetchImageBase64(company.branding.stampImageUrl);
    if (stampImg) {
      const imgId = wb.addImage({ base64: stampImg.base64, extension: stampImg.extension });
      ws.addImage(imgId, {
        tl: { col: 4.45, row: bankStartRow - 0.85 },
        ext: { width: 105, height: 105 },
      });
    }
  }

  currentRow = bankStartRow + 6;

  // Bank Note row
  if (data.bankNote) {
    ws.getRow(currentRow).height = 16;
    ws.mergeCells(currentRow, 1, currentRow, 6);
    ws.getCell(currentRow, 1).value = data.bankNote;
    ws.getCell(currentRow, 1).font = { size: 9, italic: true, name: 'Calibri' };
    applyBorderToRange(ws, currentRow, currentRow, 1, 6);
    currentRow++;
  }

  // Standard Bullet Terms
  ws.mergeCells(currentRow, 1, currentRow + 4, 6);
  for (let i = 0; i < 5; i++) ws.getRow(currentRow + i).height = 15;
  const termsCell = ws.getCell(currentRow, 1);
  termsCell.value = data.standardTerms.map(t => `✓ ${t}`).join('\n');
  termsCell.font = { size: 9.5, name: 'Calibri' };
  termsCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  termsCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  applyBorderToRange(ws, currentRow, currentRow + 4, 1, 6);

  const buffer = await wb.xlsx.writeBuffer();
  const filename = buildExportFilename('quotation', data.quotationNumber, 'xlsx');
  downloadWorkbook(buffer, filename);
  return filename;
}

/**
 * Export Tax Invoice to .xlsx matching invoice.xlsx layout with CGST/SGST/IGST formulas and HSN Summary
 */
export async function exportInvoiceToExcel(
  data: TaxInvoiceData,
  company: CompanyProfile
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name || 'CRAFTCOMFORT';
  wb.created = new Date();

  const ws = wb.addWorksheet('Tax Invoice', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
  });

  // 9 clean columns matching both Product Table & 9-column HSN Tax Summary
  ws.columns = [
    { key: 'colA', width: 11 }, // S.No / HSN Code
    { key: 'colB', width: 32 }, // Product Name / Before Tax
    { key: 'colC', width: 12 }, // Product Name ext / CGST Rate
    { key: 'colD', width: 14 }, // HSN / CGST Amt
    { key: 'colE', width: 11 }, // GST Rate / SGST Rate
    { key: 'colF', width: 13 }, // UOM / SGST Amt
    { key: 'colG', width: 12 }, // Qty / IGST Rate
    { key: 'colH', width: 14 }, // Rate / IGST Amt
    { key: 'colI', width: 18 }, // Amount / After Tax
  ];

  // Row 1: Title
  ws.mergeCells('A1:I1');
  ws.getRow(1).height = 28;
  const titleCell = ws.getCell('A1');
  titleCell.value = 'Tax Invoice';
  titleCell.font = { size: 16, bold: true, name: 'Calibri' };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  applyBorderToRange(ws, 1, 1, 1, 9);

  // Rows 2-6: Company Header (A-E) & Invoice Meta (F-I)
  ws.mergeCells('A2:E6');
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 18;
  ws.getRow(4).height = 18;
  ws.getRow(5).height = 18;
  ws.getRow(6).height = 18;

  const compInfoCell = ws.getCell('A2');
  compInfoCell.value =
    `${company.name}\n` +
    `${company.address}\n` +
    `Mobile: ${company.phone}\n` +
    `State: ${company.state}\n` +
    `GSTIN: ${company.gstin}   State Code: ${company.stateCode}`;
  compInfoCell.font = { size: 10, bold: true, name: 'Calibri' };
  compInfoCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  ws.mergeCells('F2:G3');
  ws.mergeCells('H2:I3');
  ws.getCell('F2').value = 'Invoice No:';
  ws.getCell('F2').font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell('H2').value = data.invoiceNumber;
  ws.getCell('H2').font = { size: 11, bold: true, name: 'Calibri' };
  ws.getCell('F2').alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getCell('H2').alignment = { vertical: 'middle', horizontal: 'left' };

  ws.mergeCells('F4:G4');
  ws.mergeCells('H4:I4');
  ws.getCell('F4').value = 'Date:';
  ws.getCell('F4').font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell('H4').value = data.date;
  ws.getCell('H4').font = { size: 10, name: 'Calibri' };

  ws.mergeCells('F5:G6');
  ws.mergeCells('H5:I6');
  ws.getCell('F5').value = 'PO Reference:';
  ws.getCell('F5').font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell('H5').value = data.poReference || '-';
  ws.getCell('H5').font = { size: 10, name: 'Calibri' };
  ws.getCell('F5').alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getCell('H5').alignment = { vertical: 'middle', horizontal: 'left' };

  applyBorderToRange(ws, 2, 6, 1, 9);

  // Rows 7-11: Billed To (A-E) & Shipped To (F-I)
  ws.mergeCells('A7:E11');
  ws.mergeCells('F7:I11');
  for (let r = 7; r <= 11; r++) ws.getRow(r).height = 17;

  const billedCell = ws.getCell('A7');
  billedCell.value =
    `Details of Receiver / Billed to:\n` +
    `Name: ${data.billedTo.name}\n` +
    `Address: ${data.billedTo.address}${data.billedTo.phone ? `  Ph: ${data.billedTo.phone}` : ''}\n` +
    `State: ${data.billedTo.state || ''}   State Code: ${data.billedTo.stateCode || ''}\n` +
    `GSTIN: ${data.billedTo.gstin || ''}`;
  billedCell.font = { size: 10, name: 'Calibri' };
  billedCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  const shippedCell = ws.getCell('F7');
  shippedCell.value =
    `Shipped to:\n` +
    `Name: ${data.shippedTo.name}\n` +
    `Address: ${data.shippedTo.address}\n` +
    `State: ${data.shippedTo.state || ''}${data.shippedTo.stateCode ? `  State Code: ${data.shippedTo.stateCode}` : ''}\n` +
    `${data.shippedTo.gstin ? `GSTIN: ${data.shippedTo.gstin}` : ''}`;
  shippedCell.font = { size: 10, name: 'Calibri' };
  shippedCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  applyBorderToRange(ws, 7, 11, 1, 9);

  // Row 12: Product Table Headers
  const prodHeaderRow = 12;
  ws.getRow(prodHeaderRow).height = 22;
  ws.mergeCells(prodHeaderRow, 2, prodHeaderRow, 3);
  const prodHeaders: Array<[number, string, ExcelJS.Alignment['horizontal']]> = [
    [1, 'S.No', 'center'],
    [2, 'Name of the Product', 'left'],
    [4, 'HSN', 'center'],
    [5, 'GST Rate', 'center'],
    [6, 'UOM', 'center'],
    [7, 'Qty', 'center'],
    [8, 'Rate', 'right'],
    [9, 'Amount', 'right'],
  ];
  prodHeaders.forEach(([col, text, align]) => {
    const cell = ws.getCell(prodHeaderRow, col);
    cell.value = text;
    cell.font = { size: 10, bold: true, name: 'Calibri' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
    cell.alignment = { vertical: 'middle', horizontal: align };
  });
  applyBorderToRange(ws, prodHeaderRow, prodHeaderRow, 1, 9);

  // Product Item Rows
  const prodStartRow = 13;
  const items = data.items.length > 0 ? data.items : [
    { id: 'empty', sNo: 1, description: '', hsn: '84151010', gstRate: 18, uom: 'Nos', quantity: 0, rate: 0, amount: 0 },
  ];
  items.forEach((item, idx) => {
    const r = prodStartRow + idx;
    ws.getRow(r).height = 20;
    ws.mergeCells(r, 2, r, 3);

    ws.getCell(r, 1).value = item.sNo || idx + 1;
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 2).value = item.description;
    ws.getCell(r, 2).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

    ws.getCell(r, 4).value = item.hsn;
    ws.getCell(r, 4).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 5).value = (Number(item.gstRate) || 0) / 100;
    ws.getCell(r, 5).numFmt = '0%';
    ws.getCell(r, 5).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 6).value = item.uom;
    ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 7).value = Number(item.quantity) || 0;
    ws.getCell(r, 7).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 8).value = Number(item.rate) || 0;
    ws.getCell(r, 8).numFmt = '#,##0.00';
    ws.getCell(r, 8).alignment = { vertical: 'middle', horizontal: 'right' };

    const rowAmount = (Number(item.quantity) || 0) * (Number(item.rate) || 0);
    ws.getCell(r, 9).value = { formula: `G${r}*H${r}`, result: rowAmount };
    ws.getCell(r, 9).numFmt = '#,##0.00';
    ws.getCell(r, 9).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'right' };

    applyBorderToRange(ws, r, r, 1, 9);
  });

  const prodEndRow = prodStartRow + items.length - 1;
  const totals = calculateInvoiceTotals(data);

  // Reserve positions for Total, Tax rows, optional Adjustments, Grand Total, Words, and HSN Summary
  const subtotalRow = prodEndRow + 1;
  const taxRowCount = data.isInterState ? 1 : 2;
  const adjRowsCount =
    (totals.discountAmount !== 0 ? 1 : 0) +
    (totals.additionalCharges !== 0 ? 1 : 0) +
    (totals.roundOff !== 0 ? 1 : 0);
  const grandTotalRow = subtotalRow + taxRowCount + adjRowsCount + 1;
  const wordsRow = grandTotalRow + 1;
  const hsnHeaderRow1 = wordsRow + 1;
  const hsnHeaderRow2 = wordsRow + 2;
  const hsnStartRow = wordsRow + 3;
  const hsnEndRow = hsnStartRow + Math.max(1, totals.hsnSummaryRows.length) - 1;

  // Subtotal Row
  ws.getRow(subtotalRow).height = 19;
  ws.mergeCells(subtotalRow, 1, subtotalRow, 8);
  ws.getCell(subtotalRow, 1).value = 'TOTAL';
  ws.getCell(subtotalRow, 1).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(subtotalRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getCell(subtotalRow, 9).value = { formula: `SUM(I${prodStartRow}:I${prodEndRow})`, result: totals.subtotal };
  ws.getCell(subtotalRow, 9).numFmt = '#,##0.00';
  ws.getCell(subtotalRow, 9).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(subtotalRow, 9).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, subtotalRow, subtotalRow, 1, 9);

  // GST Rows (dynamically referencing HSN Summary columns for exact multi-rate support!)
  if (data.isInterState) {
    const r = subtotalRow + 1;
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 8);
    ws.getCell(r, 1).value = 'IGST';
    ws.getCell(r, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 9).value = { formula: `SUM(H${hsnStartRow}:H${hsnEndRow})`, result: totals.totalIgst };
    ws.getCell(r, 9).numFmt = '#,##0.00';
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, r, r, 1, 9);
  } else {
    const cgstRow = subtotalRow + 1;
    ws.getRow(cgstRow).height = 18;
    ws.mergeCells(cgstRow, 1, cgstRow, 8);
    ws.getCell(cgstRow, 1).value = 'CGST';
    ws.getCell(cgstRow, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(cgstRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(cgstRow, 9).value = { formula: `SUM(D${hsnStartRow}:D${hsnEndRow})`, result: totals.totalCgst };
    ws.getCell(cgstRow, 9).numFmt = '#,##0.00';
    ws.getCell(cgstRow, 9).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, cgstRow, cgstRow, 1, 9);

    const sgstRow = subtotalRow + 2;
    ws.getRow(sgstRow).height = 18;
    ws.mergeCells(sgstRow, 1, sgstRow, 8);
    ws.getCell(sgstRow, 1).value = 'SGST';
    ws.getCell(sgstRow, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(sgstRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(sgstRow, 9).value = { formula: `SUM(F${hsnStartRow}:F${hsnEndRow})`, result: totals.totalSgst };
    ws.getCell(sgstRow, 9).numFmt = '#,##0.00';
    ws.getCell(sgstRow, 9).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, sgstRow, sgstRow, 1, 9);
  }

  let nextAdjRow = subtotalRow + taxRowCount + 1;
  if (totals.discountAmount !== 0) {
    const r = nextAdjRow++;
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 8);
    ws.getCell(r, 1).value = 'LESS: DISCOUNT';
    ws.getCell(r, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 9).value = -totals.discountAmount;
    ws.getCell(r, 9).numFmt = '#,##0.00';
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, r, r, 1, 9);
  }
  if (totals.additionalCharges !== 0) {
    const r = nextAdjRow++;
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 8);
    ws.getCell(r, 1).value = 'ADD: ADDITIONAL CHARGES';
    ws.getCell(r, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 9).value = totals.additionalCharges;
    ws.getCell(r, 9).numFmt = '#,##0.00';
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, r, r, 1, 9);
  }
  if (totals.roundOff !== 0) {
    const r = nextAdjRow++;
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 8);
    ws.getCell(r, 1).value = 'ROUND OFF';
    ws.getCell(r, 1).font = { size: 10, bold: true, name: 'Calibri' };
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 9).value = totals.roundOff;
    ws.getCell(r, 9).numFmt = '#,##0.00';
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, r, r, 1, 9);
  }

  // Grand Total Row
  ws.getRow(grandTotalRow).height = 21;
  ws.mergeCells(grandTotalRow, 1, grandTotalRow, 8);
  ws.getCell(grandTotalRow, 1).value = 'GRAND TOTAL';
  ws.getCell(grandTotalRow, 1).font = { size: 11, bold: true, name: 'Calibri' };
  ws.getCell(grandTotalRow, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  ws.getCell(grandTotalRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };

  ws.getCell(grandTotalRow, 9).value = {
    formula: `SUM(I${subtotalRow}:I${grandTotalRow - 1})`,
    result: totals.grandTotal,
  };
  ws.getCell(grandTotalRow, 9).numFmt = '₹#,##0.00';
  ws.getCell(grandTotalRow, 9).font = { size: 11, bold: true, name: 'Calibri' };
  ws.getCell(grandTotalRow, 9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  ws.getCell(grandTotalRow, 9).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, grandTotalRow, grandTotalRow, 1, 9);

  // Amount in Words Row
  ws.getRow(wordsRow).height = 20;
  ws.mergeCells(wordsRow, 1, wordsRow, 8);
  const wordsStr = data.amountInWords?.trim() || numberToIndianWords(totals.grandTotal);
  ws.getCell(wordsRow, 1).value = `Amount in words: ${wordsStr}`;
  ws.getCell(wordsRow, 1).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(wordsRow, 1).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  ws.getCell(wordsRow, 9).value = 'E & O. E';
  ws.getCell(wordsRow, 9).font = { size: 10, bold: true, name: 'Calibri' };
  ws.getCell(wordsRow, 9).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, wordsRow, wordsRow, 1, 9);

  // HSN Summary Headers (2 rows)
  ws.getRow(hsnHeaderRow1).height = 17;
  ws.getRow(hsnHeaderRow2).height = 17;
  ws.mergeCells(hsnHeaderRow1, 1, hsnHeaderRow2, 1);
  ws.mergeCells(hsnHeaderRow1, 2, hsnHeaderRow2, 2);
  ws.mergeCells(hsnHeaderRow1, 3, hsnHeaderRow1, 4);
  ws.mergeCells(hsnHeaderRow1, 5, hsnHeaderRow1, 6);
  ws.mergeCells(hsnHeaderRow1, 7, hsnHeaderRow1, 8);
  ws.mergeCells(hsnHeaderRow1, 9, hsnHeaderRow2, 9);

  ws.getCell(hsnHeaderRow1, 1).value = 'HSN Code';
  ws.getCell(hsnHeaderRow1, 2).value = 'Before Tax Amount';
  ws.getCell(hsnHeaderRow1, 3).value = 'CGST';
  ws.getCell(hsnHeaderRow1, 5).value = 'SGST';
  ws.getCell(hsnHeaderRow1, 7).value = 'IGST';
  ws.getCell(hsnHeaderRow1, 9).value = 'After Tax Amount';

  ws.getCell(hsnHeaderRow2, 3).value = 'Rate';
  ws.getCell(hsnHeaderRow2, 4).value = 'Amount';
  ws.getCell(hsnHeaderRow2, 5).value = 'Rate';
  ws.getCell(hsnHeaderRow2, 6).value = 'Amount';
  ws.getCell(hsnHeaderRow2, 7).value = 'Rate';
  ws.getCell(hsnHeaderRow2, 8).value = 'Amount';

  for (let r = hsnHeaderRow1; r <= hsnHeaderRow2; r++) {
    for (let c = 1; c <= 9; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { size: 9.5, bold: true, name: 'Calibri' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }
  applyBorderToRange(ws, hsnHeaderRow1, hsnHeaderRow2, 1, 9);

  // HSN Summary Rows
  totals.hsnSummaryRows.forEach((hsnRow, idx) => {
    const r = hsnStartRow + idx;
    ws.getRow(r).height = 17;

    ws.getCell(r, 1).value = hsnRow.hsnCode;
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(r, 1).font = { size: 9.5, bold: true, name: 'Calibri' };

    ws.getCell(r, 2).value = hsnRow.beforeTaxAmount;
    ws.getCell(r, 2).numFmt = '#,##0.00';
    ws.getCell(r, 2).alignment = { vertical: 'middle', horizontal: 'right' };

    ws.getCell(r, 3).value = hsnRow.cgstRate / 100;
    ws.getCell(r, 3).numFmt = '0.0%';
    ws.getCell(r, 3).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 4).value = { formula: `B${r}*C${r}`, result: hsnRow.cgstAmount };
    ws.getCell(r, 4).numFmt = '#,##0.00';
    ws.getCell(r, 4).alignment = { vertical: 'middle', horizontal: 'right' };

    ws.getCell(r, 5).value = hsnRow.sgstRate / 100;
    ws.getCell(r, 5).numFmt = '0.0%';
    ws.getCell(r, 5).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 6).value = { formula: `B${r}*E${r}`, result: hsnRow.sgstAmount };
    ws.getCell(r, 6).numFmt = '#,##0.00';
    ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'right' };

    ws.getCell(r, 7).value = hsnRow.igstRate / 100;
    ws.getCell(r, 7).numFmt = '0.0%';
    ws.getCell(r, 7).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 8).value = { formula: `B${r}*G${r}`, result: hsnRow.igstAmount };
    ws.getCell(r, 8).numFmt = '#,##0.00';
    ws.getCell(r, 8).alignment = { vertical: 'middle', horizontal: 'right' };

    ws.getCell(r, 9).value = { formula: `B${r}+D${r}+F${r}+H${r}`, result: hsnRow.afterTaxAmount };
    ws.getCell(r, 9).numFmt = '#,##0.00';
    ws.getCell(r, 9).font = { size: 9.5, bold: true, name: 'Calibri' };
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'right' };

    applyBorderToRange(ws, r, r, 1, 9);
  });

  // Bank Details (A:E) & Signatory + Stamp (F:I)
  const footerStart = hsnEndRow + 1;
  const footerEnd = footerStart + 4;
  for (let r = footerStart; r <= footerEnd; r++) ws.getRow(r).height = 17;

  ws.mergeCells(footerStart, 1, footerEnd, 5);
  ws.mergeCells(footerStart, 6, footerEnd, 9);

  const bankInfoCell = ws.getCell(footerStart, 1);
  bankInfoCell.value =
    `Bank Details: ${company.bankDetails.bankName}\n` +
    `A/c No: ${company.bankDetails.accountNumber}\n` +
    `IFSC: ${company.bankDetails.ifscCode}\n` +
    `Branch: ${company.bankDetails.branchAddress}`;
  bankInfoCell.font = { size: 10, bold: true, name: 'Calibri' };
  bankInfoCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  const signCell = ws.getCell(footerStart, 6);
  signCell.value = `${data.authorizedSignatoryText || `for ${company.name}`}\n\n\n\nAuthorized Signatory`;
  signCell.font = { size: 10, bold: true, name: 'Calibri' };
  signCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  applyBorderToRange(ws, footerStart, footerEnd, 1, 9);

  if (company.branding.showStamp && company.branding.stampImageUrl) {
    const stampImg = await fetchImageBase64(company.branding.stampImageUrl);
    if (stampImg) {
      const imgId = wb.addImage({ base64: stampImg.base64, extension: stampImg.extension });
      ws.addImage(imgId, {
        tl: { col: 6.75, row: footerStart - 0.7 },
        ext: { width: 70, height: 70 },
      });
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const filename = buildExportFilename('invoice', data.invoiceNumber, 'xlsx');
  downloadWorkbook(buffer, filename);
  return filename;
}

/**
 * Export all 9 Phase 3 Business Reports into an organized multi-sheet Excel workbook.
 */
export async function exportBusinessReportToExcel(
  report: BusinessReportData,
  filters: { dateFrom?: string; dateTo?: string; financialYear?: string; customerLabel?: string },
  company: CompanyProfile
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.legalEntityName || 'CRAFT COMFORT HVAC Solutions';
  wb.created = new Date();

  const summarySheet = wb.addWorksheet('Executive & GST Summary');
  summarySheet.columns = [{ width: 32 }, { width: 24 }, { width: 24 }, { width: 24 }];
  summarySheet.addRow([`${company.name || 'CRAFT COMFORT'} — Business & Financial Reports`]).font = {
    size: 14,
    bold: true,
    color: { argb: 'FF1F4E78' },
  };
  summarySheet.addRow([
    `Filters: FY=${filters.financialYear || 'all'} | From=${filters.dateFrom || 'Any'} | To=${filters.dateTo || 'Any'} | Customer=${filters.customerLabel || 'All'}`,
  ]);
  summarySheet.addRow([]);
  summarySheet.addRow(['GST Summary Report', 'Taxable (INR)', 'GST Amount (INR)', 'Total']).font = { bold: true };
  summarySheet.addRow(['CGST', report.gstSummary.totalTaxable, report.gstSummary.totalCgst, '']);
  summarySheet.addRow(['SGST', '', report.gstSummary.totalSgst, '']);
  summarySheet.addRow(['IGST', '', report.gstSummary.totalIgst, '']);
  summarySheet.addRow([
    'Total GST Collected',
    report.gstSummary.totalTaxable,
    report.gstSummary.totalGst,
    report.gstSummary.totalTaxable + report.gstSummary.totalGst,
  ]).font = { bold: true };
  summarySheet.addRow([]);
  summarySheet.addRow(['AMC Revenue Summary', 'Value']).font = { bold: true };
  summarySheet.addRow(['Total Contracts', report.amcRevenue.totalContracts]);
  summarySheet.addRow(['Active Contracts', report.amcRevenue.activeContracts]);
  summarySheet.addRow(['AMC Subtotal', report.amcRevenue.contractValueSubtotal]);
  summarySheet.addRow(['AMC GST', report.amcRevenue.totalGst]);
  summarySheet.addRow(['Total AMC Value', report.amcRevenue.totalAmcValue]);
  summarySheet.addRow([]);
  summarySheet.addRow(['Service Performance', 'Count']).font = { bold: true };
  summarySheet.addRow(['Total Tickets', report.servicePerformance.totalTickets]);
  summarySheet.addRow(['Open Tickets', report.servicePerformance.openTickets]);
  summarySheet.addRow(['Resolved/Closed', report.servicePerformance.resolvedTickets]);
  summarySheet.addRow(['High/Critical Priority', report.servicePerformance.criticalTickets]);

  const monthlySheet = wb.addWorksheet('Monthly Quotes & Invoices');
  monthlySheet.columns = [
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];
  monthlySheet.addRow(['MONTHLY QUOTATIONS']).font = { bold: true };
  monthlySheet.addRow(['Month', 'Count', 'Approved', 'Quoted Value']).font = { bold: true };
  report.monthlyQuotations.forEach(m =>
    monthlySheet.addRow([m.month, m.count, m.approved, m.totalValue])
  );
  monthlySheet.addRow([]);
  monthlySheet.addRow(['MONTHLY TAX INVOICES']).font = { bold: true };
  monthlySheet.addRow(['Month', 'Count', 'Taxable Value', 'GST Amount', 'Total Value', 'Collected']).font = {
    bold: true,
  };
  report.monthlyInvoices.forEach(m =>
    monthlySheet.addRow([m.month, m.count, m.taxableValue, m.gstAmount, m.totalValue, m.collected])
  );

  const custSheet = wb.addWorksheet('Customer Sales & Outstanding');
  custSheet.columns = [
    { width: 32 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];
  custSheet.addRow([
    'Customer',
    'Quotations',
    'Invoices',
    'Total Invoiced',
    'Collected',
    'Outstanding Balance',
  ]).font = { bold: true };
  report.customerSales.forEach(c =>
    custSheet.addRow([
      c.customerName,
      c.quotationCount,
      c.invoiceCount,
      c.totalInvoiced,
      c.paymentsReceived,
      c.outstandingAmount,
    ])
  );

  const outSheet = wb.addWorksheet('Outstanding Receivables');
  outSheet.columns = [
    { width: 22 },
    { width: 28 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];
  outSheet.addRow([
    'Invoice No',
    'Customer',
    'Date',
    'Due Date',
    'Net Total',
    'Received',
    'Balance',
    'Status',
  ]).font = { bold: true };
  report.outstandingPayments.forEach(o =>
    outSheet.addRow([
      o.invoiceNumber,
      o.customerName,
      o.documentDate,
      o.dueDate,
      o.invoiceTotal,
      o.amountReceived,
      o.outstandingBalance,
      o.paymentStatus,
    ])
  );

  const amcSheet = wb.addWorksheet('AMC Expiry Schedule');
  amcSheet.columns = [
    { width: 20 },
    { width: 28 },
    { width: 18 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 14 },
  ];
  amcSheet.addRow([
    'AMC Number',
    'Customer',
    'Capacity',
    'Start Date',
    'Expiry Date',
    'Total Value',
    'Status',
    'Days Left',
  ]).font = { bold: true };
  report.amcExpiryList.forEach(a =>
    amcSheet.addRow([
      a.amcNumber,
      a.customerName,
      a.capacityLabel,
      a.startDate,
      a.expiryDate,
      a.totalValue,
      a.status,
      a.daysRemaining ?? '-',
    ])
  );

  const invSheet = wb.addWorksheet('Inventory Valuation');
  invSheet.columns = [
    { width: 16 },
    { width: 30 },
    { width: 20 },
    { width: 12 },
    { width: 12 },
    { width: 10 },
    { width: 18 },
    { width: 18 },
  ];
  invSheet.addRow([
    'Code',
    'Item Name',
    'Category',
    'Stock',
    'Min Stock',
    'Unit',
    'Purchase Value',
    'Selling Value',
  ]).font = { bold: true };
  report.inventorySummary.items.forEach(i =>
    invSheet.addRow([
      i.itemCode,
      i.itemName,
      i.category,
      i.currentStock,
      i.minimumStock,
      i.unit,
      i.purchaseValue,
      i.sellingValue,
    ])
  );

  const buffer = await wb.xlsx.writeBuffer();
  const filename = `CC-BUSINESS-REPORT-${new Date().toISOString().slice(0, 10)}.xlsx`;
  downloadWorkbook(buffer, filename);
  return filename;
}

export async function exportAmcToExcel(
  data: AmcData,
  company: CompanyProfile
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name || 'CRAFT COMFORT';
  wb.created = new Date();

  const totals = calculateAmcTotals(data);
  const ws = wb.addWorksheet('AMC Offer & Pricing', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [
    { width: 8 },
    { width: 42 },
    { width: 16 },
    { width: 16 },
    { width: 12 },
    { width: 18 },
  ];

  // Title Bar
  ws.mergeCells('A1:F1');
  const titleCell = ws.getCell('A1');
  titleCell.value = (data.documentTitle || 'ANNUAL MAINTENANCE CONTRACT (AMC)').toUpperCase();
  titleCell.font = { size: 14, bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:F2');
  const subCell = ws.getCell('A2');
  subCell.value = `${company.legalEntityName || company.name} | ${company.address}`;
  subCell.font = { size: 9.5, bold: true, name: 'Calibri' };
  subCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  ws.getRow(2).height = 20;

  // Customer & Meta
  ws.mergeCells('A4:C7');
  const custCell = ws.getCell('A4');
  custCell.value =
    `To: ${data.customer.name}\n` +
    (data.customer.attention ? `Attn: ${data.customer.attention}\n` : '') +
    `${data.customer.address || ''}\n` +
    (data.customer.phone ? `Ph: ${data.customer.phone}  ` : '') +
    (data.customer.gstin ? `GSTIN: ${data.customer.gstin}` : '');
  custCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  custCell.font = { size: 10, name: 'Calibri' };

  ws.getCell('D4').value = 'AMC Ref No:';
  ws.getCell('E4').value = data.amcNumber;
  ws.mergeCells('E4:F4');
  ws.getCell('D5').value = 'Offer Date:';
  ws.getCell('E5').value = data.date;
  ws.mergeCells('E5:F5');
  ws.getCell('D6').value = 'Effective From:';
  ws.getCell('E6').value = data.effectiveFrom;
  ws.mergeCells('E6:F6');
  ws.getCell('D7').value = 'Valid Till:';
  ws.getCell('E7').value = data.validTill;
  ws.mergeCells('E7:F7');
  applyBorderToRange(ws, 4, 7, 1, 6);

  // Subject
  ws.mergeCells('A9:F9');
  ws.getCell('A9').value = `SUBJECT: ${data.subject}`;
  ws.getCell('A9').font = { size: 10.5, bold: true, name: 'Calibri' };
  ws.getCell('A9').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  applyBorderToRange(ws, 9, 9, 1, 6);

  // Pricing Table Header
  const hdrRow = 11;
  ws.getRow(hdrRow).height = 22;
  const headers = [
    'S. No.',
    'Product Description (ODU/IDU)',
    'Contract Type',
    `Price (${data.pricingItems[0]?.unitLabel || 'Per HP'})`,
    'Quantity',
    'Amount (₹)',
  ];
  headers.forEach((h, i) => {
    const c = ws.getCell(hdrRow, i + 1);
    c.value = h;
    c.font = { size: 10, bold: true, name: 'Calibri' };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    c.alignment = { vertical: 'middle', horizontal: i === 1 ? 'left' : 'center' };
  });
  applyBorderToRange(ws, hdrRow, hdrRow, 1, 6);

  const itemsStart = hdrRow + 1;
  data.pricingItems.forEach((item, idx) => {
    const r = itemsStart + idx;
    const desc = [
      item.description,
      item.modelNumber ? `Model: ${item.modelNumber}` : '',
      item.hpCapacity ? `Capacity: ${item.hpCapacity}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    ws.getRow(r).height = Math.max(20, Math.ceil(desc.length / 42) * 14);
    ws.getCell(r, 1).value = item.sNo || idx + 1;
    ws.getCell(r, 1).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(r, 2).value = desc;
    ws.getCell(r, 2).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    ws.getCell(r, 3).value = item.typeOfContract;
    ws.getCell(r, 3).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(r, 4).value = Number(item.pricePerUnit) || 0;
    ws.getCell(r, 4).numFmt = '#,##0.00';
    ws.getCell(r, 4).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(r, 5).value = Number(item.quantity) || 0;
    ws.getCell(r, 5).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(r, 6).value = {
      formula: `D${r}*E${r}`,
      result: (Number(item.pricePerUnit) || 0) * (Number(item.quantity) || 0),
    };
    ws.getCell(r, 6).numFmt = '#,##0.00';
    ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, r, r, 1, 6);
  });

  const itemsEnd = itemsStart + Math.max(0, data.pricingItems.length - 1);
  const subRow = itemsEnd + 1;
  ws.mergeCells(subRow, 1, subRow, 5);
  ws.getCell(subRow, 1).value =
    totals.gstMode === 'inclusive'
      ? 'Subtotal (Inclusive of GST):'
      : totals.gstMode === 'none'
      ? 'Total Amount:'
      : 'Taxable Amount:';
  ws.getCell(subRow, 1).font = { bold: true, name: 'Calibri' };
  ws.getCell(subRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getCell(subRow, 6).value = { formula: `SUM(F${itemsStart}:F${itemsEnd})`, result: totals.subtotal };
  ws.getCell(subRow, 6).numFmt = '#,##0.00';
  ws.getCell(subRow, 6).font = { bold: true, name: 'Calibri' };
  ws.getCell(subRow, 6).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, subRow, subRow, 1, 6);

  let nextRow = subRow + 1;
  if (totals.gstMode === 'inclusive') {
    ws.mergeCells(nextRow, 1, nextRow, 5);
    ws.getCell(nextRow, 1).value = 'Taxable Value (Excl. GST):';
    ws.getCell(nextRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(nextRow, 6).value = totals.taxableAmount;
    ws.getCell(nextRow, 6).numFmt = '#,##0.00';
    ws.getCell(nextRow, 6).alignment = { vertical: 'middle', horizontal: 'right' };
    applyBorderToRange(ws, nextRow, nextRow, 1, 6);
    nextRow++;
  }

  const gstRow = nextRow;
  ws.mergeCells(gstRow, 1, gstRow, 5);
  ws.getCell(gstRow, 1).value =
    totals.gstMode === 'none'
      ? 'Tax Treatment (Without GST):'
      : totals.gstMode === 'inclusive'
      ? `Included GST @ ${totals.gstRate}%:`
      : `GST @ ${totals.gstRate}%:`;
  ws.getCell(gstRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getCell(gstRow, 6).value =
    totals.gstMode === 'exclusive'
      ? { formula: `F${subRow}*${totals.gstRate / 100}`, result: totals.gstAmount }
      : totals.gstAmount;
  ws.getCell(gstRow, 6).numFmt = '#,##0.00';
  ws.getCell(gstRow, 6).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, gstRow, gstRow, 1, 6);

  const grandRow = gstRow + 1;
  ws.mergeCells(grandRow, 1, grandRow, 5);
  ws.getCell(grandRow, 1).value = 'Grand Total:';
  ws.getCell(grandRow, 1).font = { size: 11, bold: true, name: 'Calibri' };
  ws.getCell(grandRow, 1).alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getCell(grandRow, 6).value =
    totals.gstMode === 'exclusive'
      ? { formula: `F${subRow}+F${gstRow}`, result: totals.grandTotal }
      : { formula: `F${subRow}`, result: totals.grandTotal };
  ws.getCell(grandRow, 6).numFmt = '₹#,##0.00';
  ws.getCell(grandRow, 6).font = { size: 11, bold: true, name: 'Calibri' };
  ws.getCell(grandRow, 6).alignment = { vertical: 'middle', horizontal: 'right' };
  applyBorderToRange(ws, grandRow, grandRow, 1, 6);

  // Payment Terms & Signatory
  const termsRow = grandRow + 2;
  ws.mergeCells(termsRow, 1, termsRow, 6);
  ws.getCell(termsRow, 1).value = `Payment Terms: ${data.paymentTerms}`;
  ws.getCell(termsRow, 1).alignment = { wrapText: true, vertical: 'middle' };

  if (company.branding.showStamp && company.branding.stampImageUrl) {
    const stampImg = await fetchImageBase64(company.branding.stampImageUrl);
    if (stampImg) {
      const imgId = wb.addImage({ base64: stampImg.base64, extension: stampImg.extension });
      ws.addImage(imgId, {
        tl: { col: 4.5, row: termsRow + 1.5 },
        ext: { width: 70, height: 70 },
      });
    }
  }

  // Second worksheet: Agreement & Terms
  const wsTerms = wb.addWorksheet('Agreement & Terms');
  wsTerms.columns = [{ width: 24 }, { width: 80 }];
  wsTerms.addRow(['Section', 'Contract Clause / Details']).font = { bold: true };
  wsTerms.addRow(['Agreement Date', data.agreementDate || data.date]);
  wsTerms.addRow(['Effective Period', `${data.effectiveFrom} to ${data.validTill}`]);
  wsTerms.addRow(['Maintenance Schedule', data.serviceFrequencyText]);
  wsTerms.addRow(['Business Hours', data.businessHoursText]);
  data.scopeOfWork.forEach((s, i) => wsTerms.addRow([`Scope of Work #${i + 1}`, s]));
  data.exclusions.forEach((e, i) => wsTerms.addRow([`Exclusion #${i + 1}`, e]));
  data.abnormalUsageTerms.forEach((a, i) => wsTerms.addRow([`Abnormal Usage #${i + 1}`, a]));
  data.limitationOfLiabilityTerms.forEach((l, i) => wsTerms.addRow([`Liability #${i + 1}`, l]));
  wsTerms.addRow(['Termination', data.terminationClause]);
  wsTerms.addRow(['Arbitration', `${data.arbitrationClause} (Venue: ${data.arbitrationVenue})`]);
  wsTerms.addRow(['Terms of Payment', data.termsOfPaymentClause]);
  wsTerms.eachRow(row => {
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
  });

  const buffer = await wb.xlsx.writeBuffer();
  const filename = buildExportFilename('amc', data.amcNumber, 'xlsx');
  downloadWorkbook(buffer, filename);
  return filename;
}
