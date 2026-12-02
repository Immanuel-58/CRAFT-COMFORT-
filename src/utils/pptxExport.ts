import PptxGenJS from 'pptxgenjs';
import type { CompanyProfile } from '../types/company';
import type { QuotationData } from '../types/quotation';
import type { TaxInvoiceData } from '../types/invoice';
import type { AmcData } from '../types/amc';
import {
  calculateAmcTotals,
  calculateInvoiceTotals,
  calculateQuotationTotals,
  formatIndianCurrency,
} from './calculations';
import { numberToIndianWords } from './numberToWords';
import { loadImageAsset, triggerBlobDownload } from './assetLoader';
import { buildExportFilename } from './pdfExport';

const BRAND_HEX = '1F4E78';
const GOLD_HEX = 'FFE699';
const SLATE_HEX = 'F1F5F9';

function addSlideHeader(
  slide: PptxGenJS.Slide,
  title: string,
  subtitle: string,
  logoBase64: string | null
) {
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.33,
    h: 0.9,
    fill: { color: BRAND_HEX },
  });
  slide.addText(title.toUpperCase(), {
    x: 0.4,
    y: 0.1,
    w: 9.5,
    h: 0.42,
    fontSize: 20,
    bold: true,
    color: 'FFFFFF',
    fontFace: 'Calibri',
  });
  slide.addText(subtitle, {
    x: 0.4,
    y: 0.52,
    w: 9.5,
    h: 0.28,
    fontSize: 10.5,
    color: 'E2E8F0',
    fontFace: 'Calibri',
  });
  if (logoBase64) {
    slide.addImage({
      data: logoBase64,
      x: 10.9,
      y: 0.12,
      w: 2.0,
      h: 0.65,
      sizing: { type: 'contain', w: 2.0, h: 0.65 },
    });
  }
}

function addStampBlock(
  slide: PptxGenJS.Slide,
  stampBase64: string | null,
  headerLabel: string,
  roleLabel: string,
  x = 9.4,
  y = 5.1
) {
  slide.addText(headerLabel.toUpperCase(), {
    x,
    y,
    w: 3.4,
    h: 0.3,
    fontSize: 10,
    bold: true,
    align: 'center',
    color: '111827',
  });
  if (stampBase64) {
    slide.addImage({
      data: stampBase64,
      x: x + 1.05,
      y: y + 0.32,
      w: 1.3,
      h: 1.3,
      sizing: { type: 'contain', w: 1.3, h: 1.3 },
    });
  }
  slide.addText(roleLabel.toUpperCase(), {
    x,
    y: y + 1.68,
    w: 3.4,
    h: 0.28,
    fontSize: 9.5,
    bold: true,
    align: 'center',
    color: '111827',
  });
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks.length > 0 ? chunks : [[]];
}

export async function buildQuotationPptxBlob(
  data: QuotationData,
  company: CompanyProfile,
  assetsOverride?: { stampBase64?: string | null; logoBase64?: string | null }
): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `${data.documentTitle || 'Quotation'} - ${data.quotationNumber}`;

  const totals = calculateQuotationTotals(data);
  const stampBase64 =
    assetsOverride?.stampBase64 !== undefined
      ? assetsOverride.stampBase64
      : company.branding.showStamp
      ? (await loadImageAsset(company.branding.stampImageUrl))?.base64 ?? null
      : null;
  const logoBase64 =
    assetsOverride?.logoBase64 !== undefined
      ? assetsOverride.logoBase64
      : company.branding.showMitsubishiLogo
      ? (await loadImageAsset(company.branding.mitsubishiLogoUrl))?.base64 ?? null
      : null;

  // Slide 1: Cover, Customer & Meta
  const s1 = pptx.addSlide();
  addSlideHeader(
    s1,
    data.documentTitle || 'Quotation',
    `${company.legalEntityName || company.name} | ${company.address}`,
    logoBase64
  );

  s1.addText(
    [
      { text: 'TO:\n', options: { bold: true, color: BRAND_HEX, fontSize: 11 } },
      { text: `${data.customer.name || 'Customer'}\n`, options: { bold: true, fontSize: 13 } },
      { text: `${data.customer.address || ''}\n`, options: { fontSize: 10.5 } },
      { text: data.customer.phone ? `Ph: ${data.customer.phone}  ` : '', options: { fontSize: 10 } },
      { text: data.customer.gstin ? `GSTIN: ${data.customer.gstin}` : '', options: { fontSize: 10, bold: true } },
    ],
    { x: 0.5, y: 1.2, w: 7.0, h: 2.2, fill: { color: SLATE_HEX }, margin: 10, valign: 'top' }
  );

  s1.addText(
    `Quot. No: ${data.quotationNumber}\nDate: ${data.date}\n${
      data.validUntil ? `Valid Until: ${data.validUntil}\n` : ''
    }Reference: ${data.reference}\nPay Terms: ${data.paymentTerms}`,
    {
      x: 7.8,
      y: 1.2,
      w: 5.0,
      h: 2.2,
      fontSize: 11,
      bold: true,
      fill: { color: SLATE_HEX },
      margin: 10,
      valign: 'top',
    }
  );

  s1.addText(data.introText || '', {
    x: 0.5,
    y: 3.6,
    w: 12.3,
    h: 1.2,
    fontSize: 11,
    color: '1F2937',
    valign: 'top',
  });

  // Paginated Equipment Tables (max 7 rows per slide)
  const eqChunks = chunkArray(data.equipmentItems, 7);
  eqChunks.forEach((chunk, cIdx) => {
    const slide = cIdx === 0 ? s1 : pptx.addSlide();
    if (cIdx > 0) {
      addSlideHeader(
        slide,
        `${data.documentTitle || 'Quotation'} (Continued)`,
        `Quot. No: ${data.quotationNumber} | Customer: ${data.customer.name}`,
        logoBase64
      );
    }
    const tableY = cIdx === 0 ? 4.8 : 1.2;
    const rows: PptxGenJS.TableRow[] = [
      [
        { text: 'S.No', options: { bold: true, fill: { color: GOLD_HEX }, align: 'center' } },
        { text: 'Description of Equipment (A)', options: { bold: true, fill: { color: GOLD_HEX } } },
        { text: 'Qty', options: { bold: true, fill: { color: GOLD_HEX }, align: 'center' } },
        { text: 'Price', options: { bold: true, fill: { color: GOLD_HEX }, align: 'right' } },
        { text: 'Spl. Price', options: { bold: true, fill: { color: GOLD_HEX }, align: 'right' } },
        { text: 'Amount', options: { bold: true, fill: { color: GOLD_HEX }, align: 'right' } },
      ],
      ...chunk.map((item, idx) => [
        { text: String(item.sNo || idx + 1), options: { align: 'center' as const } },
        { text: item.description || '' },
        { text: String(item.quantity), options: { align: 'center' as const } },
        { text: item.price ? formatIndianCurrency(item.price, false) : '-', options: { align: 'right' as const } },
        { text: item.specialPrice ? formatIndianCurrency(item.specialPrice, false) : '-', options: { align: 'right' as const } },
        {
          text: formatIndianCurrency(item.amount || item.quantity * item.specialPrice, false),
          options: { bold: true, align: 'right' as const },
        },
      ]),
    ];

    slide.addTable(rows, {
      x: 0.5,
      y: tableY,
      w: 12.3,
      colW: [0.7, 5.8, 0.8, 1.5, 1.6, 1.9],
      fontSize: 9.5,
      border: { type: 'solid', pt: 0.75, color: '1A1A1A' },
    });
  });

  // Final Summary & Signatory Slide
  const sEnd = pptx.addSlide();
  addSlideHeader(
    sEnd,
    `${data.documentTitle || 'Quotation'} — Commercial Summary`,
    `Quot. No: ${data.quotationNumber} | Customer: ${data.customer.name}`,
    logoBase64
  );

  sEnd.addText(
    `Tax Mode: ${totals.gstMode === 'none' ? 'Without GST' : totals.gstMode === 'inclusive' ? 'GST Inclusive' : 'GST Exclusive'}\n` +
      `Taxable Value: ${formatIndianCurrency(totals.taxableAmount)}\n` +
      (totals.gstMode === 'none'
        ? 'GST: ₹0.00 (Not Applicable)\n'
        : totals.isInterState
        ? `IGST: ${formatIndianCurrency(totals.totalIgst)}\n`
        : `CGST: ${formatIndianCurrency(totals.totalCgst)} | SGST: ${formatIndianCurrency(totals.totalSgst)}\n`) +
      `Grand Total: ${formatIndianCurrency(totals.totalAmount)}`,
    {
      x: 0.5,
      y: 1.2,
      w: 6.0,
      h: 1.9,
      fontSize: 12,
      bold: true,
      fill: { color: SLATE_HEX },
      margin: 12,
    }
  );

  sEnd.addText(
    `Bank Details For Payment:\n${company.bankDetails.beneficiaryName}\n${company.bankDetails.bankName}\nA/c: ${company.bankDetails.accountNumber} | IFSC: ${company.bankDetails.ifscCode}`,
    {
      x: 0.5,
      y: 3.3,
      w: 7.5,
      h: 1.6,
      fontSize: 10.5,
      fill: { color: 'FFFFFF' },
      line: { color: '94A3B8', pt: 1 },
      margin: 10,
    }
  );

  addStampBlock(
    sEnd,
    stampBase64,
    data.authorizedSignatoryText || company.branding.authorizedSignatoryLabel,
    data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory',
    9.0,
    4.9
  );

  return (await pptx.write({ outputType: 'blob' })) as Blob;
}

export async function buildInvoicePptxBlob(
  data: TaxInvoiceData,
  company: CompanyProfile,
  assetsOverride?: { stampBase64?: string | null; logoBase64?: string | null }
): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `${data.documentTitle || 'Tax Invoice'} - ${data.invoiceNumber}`;

  const totals = calculateInvoiceTotals(data);
  const words = data.amountInWords?.trim() || numberToIndianWords(totals.grandTotal);
  const stampBase64 =
    assetsOverride?.stampBase64 !== undefined
      ? assetsOverride.stampBase64
      : company.branding.showStamp
      ? (await loadImageAsset(company.branding.stampImageUrl))?.base64 ?? null
      : null;
  const logoBase64 =
    assetsOverride?.logoBase64 !== undefined
      ? assetsOverride.logoBase64
      : company.branding.showMitsubishiLogo
      ? (await loadImageAsset(company.branding.mitsubishiLogoUrl))?.base64 ?? null
      : null;

  const s1 = pptx.addSlide();
  addSlideHeader(
    s1,
    data.documentTitle || 'Tax Invoice',
    `${company.name} | GSTIN: ${company.gstin} | Invoice No: ${data.invoiceNumber} (${data.date})`,
    logoBase64
  );

  s1.addText(
    `Billed To:\n${data.billedTo.name}\n${data.billedTo.address}\nGSTIN: ${data.billedTo.gstin || '-'}`,
    { x: 0.5, y: 1.15, w: 6.0, h: 1.8, fontSize: 10.5, fill: { color: SLATE_HEX }, margin: 8 }
  );
  s1.addText(
    `Shipped To:\n${data.shippedTo.name}\n${data.shippedTo.address}\nPO Ref: ${data.poReference || '-'}`,
    { x: 6.8, y: 1.15, w: 6.0, h: 1.8, fontSize: 10.5, fill: { color: SLATE_HEX }, margin: 8 }
  );

  const chunks = chunkArray(data.items, 8);
  chunks.forEach((chunk, cIdx) => {
    const slide = cIdx === 0 ? s1 : pptx.addSlide();
    if (cIdx > 0) {
      addSlideHeader(
        slide,
        `${data.documentTitle || 'Tax Invoice'} (Continued)`,
        `Invoice No: ${data.invoiceNumber}`,
        logoBase64
      );
    }
    const rows: PptxGenJS.TableRow[] = [
      [
        { text: 'S.No', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
        { text: 'Product Description', options: { bold: true, fill: { color: SLATE_HEX } } },
        { text: 'HSN', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
        { text: 'GST %', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
        { text: 'Qty', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
        { text: 'Rate', options: { bold: true, fill: { color: SLATE_HEX }, align: 'right' } },
        { text: 'Amount', options: { bold: true, fill: { color: SLATE_HEX }, align: 'right' } },
      ],
      ...chunk.map((item, idx) => [
        { text: String(item.sNo || idx + 1), options: { align: 'center' as const } },
        { text: item.description || '' },
        { text: item.hsn || '', options: { align: 'center' as const } },
        { text: totals.gstMode === 'none' ? '0%' : `${item.gstRate}%`, options: { align: 'center' as const } },
        { text: `${item.quantity} ${item.uom}`, options: { align: 'center' as const } },
        { text: formatIndianCurrency(item.rate, false), options: { align: 'right' as const } },
        {
          text: formatIndianCurrency(item.amount || item.quantity * item.rate, false),
          options: { bold: true, align: 'right' as const },
        },
      ]),
    ];
    slide.addTable(rows, {
      x: 0.5,
      y: cIdx === 0 ? 3.15 : 1.2,
      w: 12.3,
      colW: [0.65, 5.1, 1.2, 0.9, 1.1, 1.5, 1.85],
      fontSize: 9.5,
      border: { type: 'solid', pt: 0.75, color: '1A1A1A' },
    });
  });

  const sEnd = pptx.addSlide();
  addSlideHeader(
    sEnd,
    `${data.documentTitle || 'Tax Invoice'} — Tax & Bank Summary`,
    `Invoice No: ${data.invoiceNumber}`,
    logoBase64
  );

  sEnd.addText(
    `Taxable Value: ${formatIndianCurrency(totals.taxableAmount)}\n` +
      (totals.gstMode === 'none'
        ? 'Tax Treatment: Without GST (₹0.00)\n'
        : data.isInterState
        ? `IGST: ${formatIndianCurrency(totals.totalIgst)}\n`
        : `CGST: ${formatIndianCurrency(totals.totalCgst)} | SGST: ${formatIndianCurrency(totals.totalSgst)}\n`) +
      `Grand Total: ${formatIndianCurrency(totals.grandTotal)}\nAmount in Words: ${words}`,
    { x: 0.5, y: 1.2, w: 12.3, h: 2.0, fontSize: 11.5, bold: true, fill: { color: SLATE_HEX }, margin: 12 }
  );

  const bankName = data.customBankDetails?.bankName || company.bankDetails.bankName;
  const accountNumber = data.customBankDetails?.accountNumber || company.bankDetails.accountNumber;
  const ifscCode = data.customBankDetails?.ifscCode || company.bankDetails.ifscCode;

  sEnd.addText(
    `Bank Details:\n${bankName}\nA/c No: ${accountNumber}\nIFSC: ${ifscCode}`,
    { x: 0.5, y: 3.5, w: 7.5, h: 1.6, fontSize: 11, line: { color: '94A3B8', pt: 1 }, margin: 10 }
  );

  addStampBlock(
    sEnd,
    stampBase64,
    data.authorizedSignatoryText || `for ${company.name}`,
    data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory',
    9.0,
    4.9
  );

  return (await pptx.write({ outputType: 'blob' })) as Blob;
}

export async function buildAmcPptxBlob(
  data: AmcData,
  company: CompanyProfile,
  assetsOverride?: { stampBase64?: string | null; logoBase64?: string | null }
): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `${data.documentTitle || 'Annual Maintenance Contract (AMC)'} - ${data.amcNumber}`;

  const totals = calculateAmcTotals(data);
  const stampBase64 =
    assetsOverride?.stampBase64 !== undefined
      ? assetsOverride.stampBase64
      : company.branding.showStamp
      ? (await loadImageAsset(company.branding.stampImageUrl))?.base64 ?? null
      : null;
  const logoBase64 =
    assetsOverride?.logoBase64 !== undefined
      ? assetsOverride.logoBase64
      : company.branding.showMitsubishiLogo
      ? (await loadImageAsset(company.branding.mitsubishiLogoUrl))?.base64 ?? null
      : null;

  // Slide 1: AMC Offer & Pricing
  const s1 = pptx.addSlide();
  addSlideHeader(
    s1,
    data.documentTitle || 'Annual Maintenance Contract (AMC)',
    `Ref: ${data.amcNumber} | Date: ${data.date}`,
    logoBase64
  );

  s1.addText(
    `To: ${data.customer.name}\n${data.customer.address || ''}\nSUBJECT: ${data.subject}`,
    { x: 0.5, y: 1.1, w: 12.3, h: 1.3, fontSize: 10.5, fill: { color: SLATE_HEX }, margin: 8 }
  );

  const rows: PptxGenJS.TableRow[] = [
    [
      { text: 'S.No', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
      { text: 'Product Description (ODU/IDU)', options: { bold: true, fill: { color: SLATE_HEX } } },
      { text: 'Contract Type', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
      { text: 'Price', options: { bold: true, fill: { color: SLATE_HEX }, align: 'right' } },
      { text: 'Qty', options: { bold: true, fill: { color: SLATE_HEX }, align: 'center' } },
      { text: 'Amount', options: { bold: true, fill: { color: SLATE_HEX }, align: 'right' } },
    ],
    ...data.pricingItems.map((item, idx) => [
      { text: String(item.sNo || idx + 1), options: { align: 'center' as const } },
      { text: item.description || '' },
      { text: item.typeOfContract, options: { align: 'center' as const } },
      { text: formatIndianCurrency(item.pricePerUnit, false), options: { align: 'right' as const } },
      { text: String(item.quantity), options: { align: 'center' as const } },
      {
        text: formatIndianCurrency(item.amount || item.quantity * item.pricePerUnit, false),
        options: { bold: true, align: 'right' as const },
      },
    ]),
  ];

  s1.addTable(rows, {
    x: 0.5,
    y: 2.55,
    w: 12.3,
    colW: [0.7, 5.7, 1.5, 1.4, 1.0, 2.0],
    fontSize: 9.5,
    border: { type: 'solid', pt: 0.75, color: '1A1A1A' },
  });

  s1.addText(
    `Subtotal: ${formatIndianCurrency(totals.subtotal)} | GST (${totals.gstRate}%): ${formatIndianCurrency(totals.gstAmount)} | Grand Total: ${formatIndianCurrency(totals.grandTotal)}\nPayment Terms: ${data.paymentTerms}`,
    { x: 0.5, y: 5.2, w: 8.5, h: 1.5, fontSize: 10.5, bold: true, fill: { color: SLATE_HEX }, margin: 10 }
  );

  addStampBlock(
    s1,
    stampBase64,
    data.authorizedSignatoryText || `For ${company.legalEntityName || company.name}`,
    data.signatoryRoleLabel || '(Authorized Signatory)',
    9.3,
    5.0
  );

  // Slide 2: Agreement & Clauses
  const s2 = pptx.addSlide();
  addSlideHeader(
    s2,
    data.agreementTitle || 'Annual Maintenance Contract — Terms',
    `Effective from ${data.effectiveFrom} to ${data.validTill}`,
    logoBase64
  );
  s2.addText(
    `Scope of Work:\n${data.scopeOfWork.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nExclusions:\n${data.exclusions
      .map((e, i) => `${i + 1}. ${e}`)
      .join('\n')}`,
    { x: 0.5, y: 1.15, w: 12.3, h: 5.8, fontSize: 9.5, valign: 'top' }
  );

  return (await pptx.write({ outputType: 'blob' })) as Blob;
}

export async function exportQuotationToPptx(data: QuotationData, company: CompanyProfile): Promise<string> {
  const blob = await buildQuotationPptxBlob(data, company);
  const filename = buildExportFilename('quotation', data.quotationNumber, 'pptx');
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportInvoiceToPptx(data: TaxInvoiceData, company: CompanyProfile): Promise<string> {
  const blob = await buildInvoicePptxBlob(data, company);
  const filename = buildExportFilename('invoice', data.invoiceNumber, 'pptx');
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportAmcToPptx(data: AmcData, company: CompanyProfile): Promise<string> {
  const blob = await buildAmcPptxBlob(data, company);
  const filename = buildExportFilename('amc', data.amcNumber, 'pptx');
  triggerBlobDownload(blob, filename);
  return filename;
}
