import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { CompanyProfile } from '../types/company';
import type { QuotationData } from '../types/quotation';
import type { TaxInvoiceData } from '../types/invoice';
import type { AmcData } from '../types/amc';
import type { CustomSection } from '../types/documents';
import {
  calculateAmcTotals,
  calculateInvoiceTotals,
  calculateQuotationTotals,
  formatIndianCurrency,
} from './calculations';
import { numberToIndianWords } from './numberToWords';
import { loadImageAsset, triggerBlobDownload } from './assetLoader';
import { buildExportFilename } from './pdfExport';

const BRAND_BLUE = '1F4E78';
const LIGHT_BG = 'F1F5F9';
const GOLD_BG = 'FFE699';

function cellBorders() {
  return {
    top: { style: BorderStyle.SINGLE, size: 6, color: '1A1A1A' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '1A1A1A' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '1A1A1A' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '1A1A1A' },
  };
}

function makeCell(
  text: string,
  opts: {
    bold?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    fill?: string;
    color?: string;
    colSpan?: number;
    size?: number;
  } = {}
): TableCell {
  const lines = String(text ?? '').split('\n');
  return new TableCell({
    borders: cellBorders(),
    columnSpan: opts.colSpan,
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    children: lines.map(
      line =>
        new Paragraph({
          alignment: opts.align ?? AlignmentType.LEFT,
          spacing: { before: 40, after: 40 },
          children: [
            new TextRun({
              text: line,
              bold: opts.bold,
              color: opts.color ?? '111827',
              size: opts.size ?? 19, // 9.5pt
            }),
          ],
        })
    ),
  });
}

function makeHeaderParagraph(title: string, subtitle: string): Paragraph[] {
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: title.toUpperCase(),
          bold: true,
          color: BRAND_BLUE,
          size: 32,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: subtitle,
          bold: true,
          color: '475569',
          size: 20,
        }),
      ],
    }),
  ];
}

function renderCustomSections(sections?: CustomSection[]): Paragraph[] {
  if (!sections || sections.length === 0) return [];
  const out: Paragraph[] = [];
  for (const sec of sections) {
    out.push(
      new Paragraph({
        spacing: { before: 140, after: 40 },
        children: [
          new TextRun({
            text: (sec.title || 'Notes').toUpperCase(),
            bold: true,
            color: BRAND_BLUE,
            size: 20,
          }),
        ],
      })
    );
    for (const line of String(sec.content || '').split('\n')) {
      out.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [new TextRun({ text: line, size: 19, color: '1F2937' })],
        })
      );
    }
  }
  return out;
}

function makeStampParagraph(
  stampBytes: Uint8Array | null,
  headerLabel: string,
  roleLabel: string
): Paragraph[] {
  const paras: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 180, after: 60 },
      children: [new TextRun({ text: headerLabel.toUpperCase(), bold: true, size: 20 })],
    }),
  ];

  if (stampBytes) {
    paras.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 60 },
        children: [
          new ImageRun({
            data: stampBytes,
            transformation: { width: 82, height: 82 },
            type: 'png',
          }),
        ],
      })
    );
  }

  paras.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: roleLabel.toUpperCase(), bold: true, size: 19 })],
    })
  );

  return paras;
}

export async function buildQuotationDocxBlob(
  data: QuotationData,
  company: CompanyProfile,
  stampBytesOverride?: Uint8Array | null
): Promise<Blob> {
  const totals = calculateQuotationTotals(data);
  const stampAsset =
    stampBytesOverride !== undefined
      ? stampBytesOverride
      : company.branding.showStamp
      ? (await loadImageAsset(company.branding.stampImageUrl))?.bytes ?? null
      : null;

  const customCols = data.tableConfig?.customColumns || [];
  const colLabels = data.tableConfig?.columnLabels || {};
  const totalCols = 6 + customCols.length;

  const eqHeader = new TableRow({
    tableHeader: true,
    children: [
      makeCell('S.No', { bold: true, align: AlignmentType.CENTER, fill: GOLD_BG }),
      makeCell(colLabels.description || 'Description of Equipment (A)', { bold: true, fill: GOLD_BG }),
      makeCell(colLabels.qty || 'Qty', { bold: true, align: AlignmentType.CENTER, fill: GOLD_BG }),
      makeCell(colLabels.price || 'Price', { bold: true, align: AlignmentType.RIGHT, fill: GOLD_BG }),
      makeCell(colLabels.specialPrice || 'Spl. Price', { bold: true, align: AlignmentType.RIGHT, fill: GOLD_BG }),
      ...customCols.map(cc => makeCell(cc.label, { bold: true, align: AlignmentType.CENTER, fill: GOLD_BG })),
      makeCell(colLabels.amount || 'Amount', { bold: true, align: AlignmentType.RIGHT, fill: GOLD_BG }),
    ],
  });

  const eqRows = data.equipmentItems.map(
    (item, idx) =>
      new TableRow({
        children: [
          makeCell(String(item.sNo || idx + 1), { align: AlignmentType.CENTER }),
          makeCell(item.description || ''),
          makeCell(String(item.quantity), { align: AlignmentType.CENTER }),
          makeCell(item.price ? formatIndianCurrency(item.price, false) : '-', { align: AlignmentType.RIGHT }),
          makeCell(item.specialPrice ? formatIndianCurrency(item.specialPrice, false) : '-', { align: AlignmentType.RIGHT }),
          ...customCols.map(cc => makeCell(item.customFields?.[cc.id] || '', { align: AlignmentType.CENTER })),
          makeCell(formatIndianCurrency(item.amount || item.quantity * item.specialPrice, false), {
            bold: true,
            align: AlignmentType.RIGHT,
          }),
        ],
      })
  );

  const summaryRows: TableRow[] = [
    new TableRow({
      children: [
        makeCell(
          totals.gstMode === 'inclusive'
            ? 'Total (Incl. GST):'
            : totals.gstMode === 'none'
            ? 'Total Equipment:'
            : 'Taxable Subtotal:',
          { bold: true, align: AlignmentType.RIGHT, colSpan: totalCols - 1, fill: LIGHT_BG }
        ),
        makeCell(formatIndianCurrency(totals.equipmentSubtotal, false), {
          bold: true,
          align: AlignmentType.RIGHT,
          fill: LIGHT_BG,
        }),
      ],
    }),
  ];

  if (totals.gstMode === 'inclusive') {
    summaryRows.push(
      new TableRow({
        children: [
          makeCell('Taxable Value (Excl. GST):', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.taxableAmount, false), { align: AlignmentType.RIGHT }),
        ],
      })
    );
  }

  if (totals.gstMode === 'none') {
    summaryRows.push(
      new TableRow({
        children: [
          makeCell('Tax Treatment:', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell('Without GST (₹0.00)', { align: AlignmentType.RIGHT }),
        ],
      })
    );
  } else if (totals.isInterState) {
    summaryRows.push(
      new TableRow({
        children: [
          makeCell(`IGST @ ${totals.gstRate}%:`, { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.totalIgst, false), { align: AlignmentType.RIGHT }),
        ],
      })
    );
  } else {
    summaryRows.push(
      new TableRow({
        children: [
          makeCell(`CGST @ ${totals.gstRate / 2}%:`, { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.totalCgst, false), { align: AlignmentType.RIGHT }),
        ],
      }),
      new TableRow({
        children: [
          makeCell(`SGST @ ${totals.gstRate / 2}%:`, { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.totalSgst, false), { align: AlignmentType.RIGHT }),
        ],
      })
    );
  }

  summaryRows.push(
    new TableRow({
      children: [
        makeCell('Grand Total / Net Quoted Value:', {
          bold: true,
          align: AlignmentType.RIGHT,
          colSpan: totalCols - 1,
          fill: GOLD_BG,
        }),
        makeCell(formatIndianCurrency(totals.totalAmount, true), {
          bold: true,
          align: AlignmentType.RIGHT,
          fill: GOLD_BG,
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        children: [
          ...makeHeaderParagraph(
            data.documentTitle || 'Quotation',
            `${company.legalEntityName || company.name} — ${company.address}`
          ),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell(
                    `To:\n${data.customer.name}\n${data.customer.address || ''}\n${
                      data.customer.phone ? `Ph: ${data.customer.phone}\n` : ''
                    }${data.customer.gstin ? `GSTIN: ${data.customer.gstin}` : ''}`
                  ),
                  makeCell(
                    `Quot. No: ${data.quotationNumber}\nDate: ${data.date}\n${
                      data.validUntil ? `Valid Until: ${data.validUntil}\n` : ''
                    }Reference: ${data.reference}\nPayment Terms: ${data.paymentTerms}`
                  ),
                ],
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 120, after: 100 },
            children: [new TextRun({ text: data.introText || '', size: 19 })],
          }),
          ...renderCustomSections(data.customSections?.filter(s => s.placement === 'before_table')),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [eqHeader, ...eqRows, ...summaryRows],
          }),
          ...(data.installationItems.length > 0
            ? [
                new Paragraph({
                  spacing: { before: 160, after: 60 },
                  children: [
                    new TextRun({
                      text: 'Installation & Associated Works (Low Side)',
                      bold: true,
                      color: BRAND_BLUE,
                      size: 20,
                    }),
                  ],
                }),
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  rows: [
                    new TableRow({
                      tableHeader: true,
                      children: [
                        makeCell('S.No', { bold: true, align: AlignmentType.CENTER, fill: GOLD_BG }),
                        makeCell('Description', { bold: true, fill: GOLD_BG }),
                        makeCell('Rate', { bold: true, align: AlignmentType.RIGHT, fill: GOLD_BG }),
                        makeCell('Unit', { bold: true, align: AlignmentType.CENTER, fill: GOLD_BG }),
                        makeCell('Remarks', { bold: true, align: AlignmentType.CENTER, fill: GOLD_BG }),
                      ],
                    }),
                    ...data.installationItems.map(
                      (it, idx) =>
                        new TableRow({
                          children: [
                            makeCell(String(it.sNo || idx + 1), { align: AlignmentType.CENTER }),
                            makeCell(it.description || ''),
                            makeCell(
                              typeof it.rate === 'number'
                                ? formatIndianCurrency(it.rate, true)
                                : String(it.rate),
                              { align: AlignmentType.RIGHT }
                            ),
                            makeCell(it.unit || '', { align: AlignmentType.CENTER }),
                            makeCell(it.remarks || '', { align: AlignmentType.CENTER }),
                          ],
                        })
                    ),
                  ],
                }),
              ]
            : []),
          ...renderCustomSections(
            data.customSections?.filter(s => !s.placement || s.placement === 'after_table')
          ),
          new Paragraph({
            spacing: { before: 140, after: 60 },
            children: [
              new TextRun({ text: 'Bank Details For Payment: ', bold: true, size: 19 }),
              new TextRun({
                text: `${company.bankDetails.beneficiaryName} | ${company.bankDetails.bankName} | A/c: ${company.bankDetails.accountNumber} | IFSC: ${company.bankDetails.ifscCode}`,
                size: 19,
              }),
            ],
          }),
          ...data.standardTerms.map(
            t =>
              new Paragraph({
                spacing: { after: 30 },
                children: [new TextRun({ text: `✓ ${t}`, size: 18 })],
              })
          ),
          ...renderCustomSections(data.customSections?.filter(s => s.placement === 'before_signature')),
          ...makeStampParagraph(
            stampAsset,
            data.authorizedSignatoryText || company.branding.authorizedSignatoryLabel,
            data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory'
          ),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function buildInvoiceDocxBlob(
  data: TaxInvoiceData,
  company: CompanyProfile,
  stampBytesOverride?: Uint8Array | null
): Promise<Blob> {
  const totals = calculateInvoiceTotals(data);
  const stampAsset =
    stampBytesOverride !== undefined
      ? stampBytesOverride
      : company.branding.showStamp
      ? (await loadImageAsset(company.branding.stampImageUrl))?.bytes ?? null
      : null;

  const customCols = data.tableConfig?.customColumns || [];
  const colLabels = data.tableConfig?.columnLabels || {};
  const totalCols = 8 + customCols.length;
  const words = data.amountInWords?.trim() || numberToIndianWords(totals.grandTotal);

  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      makeCell('S.No', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.description || 'Name of the Product', { bold: true, fill: LIGHT_BG }),
      makeCell(colLabels.hsn || 'HSN', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.gstRate || 'GST %', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.uom || 'UOM', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.qty || 'Qty', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.rate || 'Rate', { bold: true, align: AlignmentType.RIGHT, fill: LIGHT_BG }),
      ...customCols.map(cc => makeCell(cc.label, { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG })),
      makeCell(colLabels.amount || 'Amount', { bold: true, align: AlignmentType.RIGHT, fill: LIGHT_BG }),
    ],
  });

  const itemRows = data.items.map(
    (item, idx) =>
      new TableRow({
        children: [
          makeCell(String(item.sNo || idx + 1), { align: AlignmentType.CENTER }),
          makeCell(item.description || ''),
          makeCell(item.hsn || '', { align: AlignmentType.CENTER }),
          makeCell(totals.gstMode === 'none' ? '0%' : `${item.gstRate}%`, { align: AlignmentType.CENTER }),
          makeCell(item.uom || '', { align: AlignmentType.CENTER }),
          makeCell(String(item.quantity), { align: AlignmentType.CENTER }),
          makeCell(formatIndianCurrency(item.rate, false), { align: AlignmentType.RIGHT }),
          ...customCols.map(cc => makeCell(item.customFields?.[cc.id] || '', { align: AlignmentType.CENTER })),
          makeCell(formatIndianCurrency(item.amount || item.quantity * item.rate, false), {
            bold: true,
            align: AlignmentType.RIGHT,
          }),
        ],
      })
  );

  const taxRows: TableRow[] = [
    new TableRow({
      children: [
        makeCell(totals.gstMode === 'inclusive' ? 'Total (Incl. GST):' : 'Total:', {
          bold: true,
          align: AlignmentType.RIGHT,
          colSpan: totalCols - 1,
          fill: LIGHT_BG,
        }),
        makeCell(formatIndianCurrency(totals.subtotal, false), {
          bold: true,
          align: AlignmentType.RIGHT,
          fill: LIGHT_BG,
        }),
      ],
    }),
  ];

  if (totals.gstMode === 'inclusive') {
    taxRows.push(
      new TableRow({
        children: [
          makeCell('Taxable Value (Excl. GST):', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.taxableAmount, false), { align: AlignmentType.RIGHT }),
        ],
      })
    );
  }

  if (totals.gstMode === 'none') {
    taxRows.push(
      new TableRow({
        children: [
          makeCell('Tax Treatment:', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell('Without GST (₹0.00)', { align: AlignmentType.RIGHT }),
        ],
      })
    );
  } else if (data.isInterState) {
    taxRows.push(
      new TableRow({
        children: [
          makeCell('IGST:', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.totalIgst, false), { align: AlignmentType.RIGHT }),
        ],
      })
    );
  } else {
    taxRows.push(
      new TableRow({
        children: [
          makeCell('CGST:', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.totalCgst, false), { align: AlignmentType.RIGHT }),
        ],
      }),
      new TableRow({
        children: [
          makeCell('SGST:', { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }),
          makeCell(formatIndianCurrency(totals.totalSgst, false), { align: AlignmentType.RIGHT }),
        ],
      })
    );
  }

  taxRows.push(
    new TableRow({
      children: [
        makeCell('Grand Total:', {
          bold: true,
          align: AlignmentType.RIGHT,
          colSpan: totalCols - 1,
          fill: 'E2E8F0',
        }),
        makeCell(formatIndianCurrency(totals.grandTotal, true), {
          bold: true,
          align: AlignmentType.RIGHT,
          fill: 'E2E8F0',
        }),
      ],
    })
  );

  const bankName = data.customBankDetails?.bankName || company.bankDetails.bankName;
  const accountNumber = data.customBankDetails?.accountNumber || company.bankDetails.accountNumber;
  const ifscCode = data.customBankDetails?.ifscCode || company.bankDetails.ifscCode;

  const doc = new Document({
    sections: [
      {
        children: [
          ...makeHeaderParagraph(
            data.documentTitle || 'Tax Invoice',
            `${company.name} | GSTIN: ${company.gstin} | ${company.address}`
          ),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell(
                    `Billed To:\n${data.billedTo.name}\n${data.billedTo.address || ''}\nState: ${
                      data.billedTo.state || ''
                    } (${data.billedTo.stateCode || ''})\nGSTIN: ${data.billedTo.gstin || '-'}`
                  ),
                  makeCell(
                    `Shipped To:\n${data.shippedTo.name}\n${data.shippedTo.address || ''}\nInvoice No: ${
                      data.invoiceNumber
                    }\nDate: ${data.date}\nPO Ref: ${data.poReference || '-'}`
                  ),
                ],
              }),
            ],
          }),
          ...renderCustomSections(data.customSections?.filter(s => s.placement === 'before_table')),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...itemRows, ...taxRows],
          }),
          new Paragraph({
            spacing: { before: 120, after: 100 },
            children: [
              new TextRun({ text: 'Amount in words: ', bold: true, size: 19 }),
              new TextRun({ text: words, size: 19 }),
            ],
          }),
          ...renderCustomSections(
            data.customSections?.filter(s => !s.placement || s.placement === 'after_table')
          ),
          new Paragraph({
            spacing: { before: 80, after: 60 },
            children: [
              new TextRun({ text: 'Bank Details: ', bold: true, size: 19 }),
              new TextRun({
                text: `${bankName} | A/c No: ${accountNumber} | IFSC: ${ifscCode}`,
                size: 19,
              }),
            ],
          }),
          ...renderCustomSections(data.customSections?.filter(s => s.placement === 'before_signature')),
          ...makeStampParagraph(
            stampAsset,
            data.authorizedSignatoryText || `for ${company.name}`,
            data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory'
          ),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function buildAmcDocxBlob(
  data: AmcData,
  company: CompanyProfile,
  stampBytesOverride?: Uint8Array | null
): Promise<Blob> {
  const totals = calculateAmcTotals(data);
  const stampAsset =
    stampBytesOverride !== undefined
      ? stampBytesOverride
      : company.branding.showStamp
      ? (await loadImageAsset(company.branding.stampImageUrl))?.bytes ?? null
      : null;

  const customCols = data.tableConfig?.customColumns || [];
  const colLabels = data.tableConfig?.columnLabels || {};
  const totalCols = 6 + customCols.length;

  const pricingHeader = new TableRow({
    tableHeader: true,
    children: [
      makeCell('S.No', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.description || 'Product Description (ODU/IDU)', { bold: true, fill: LIGHT_BG }),
      makeCell(colLabels.typeOfContract || 'Contract Type', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      makeCell(colLabels.pricePerUnit || `Price (${data.pricingItems[0]?.unitLabel || 'Per HP'})`, {
        bold: true,
        align: AlignmentType.RIGHT,
        fill: LIGHT_BG,
      }),
      makeCell(colLabels.quantity || 'Qty', { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG }),
      ...customCols.map(cc => makeCell(cc.label, { bold: true, align: AlignmentType.CENTER, fill: LIGHT_BG })),
      makeCell(colLabels.amount || 'Amount (₹)', { bold: true, align: AlignmentType.RIGHT, fill: LIGHT_BG }),
    ],
  });

  const pricingRows = data.pricingItems.map(
    (item, idx) =>
      new TableRow({
        children: [
          makeCell(String(item.sNo || idx + 1), { align: AlignmentType.CENTER }),
          makeCell(
            [
              item.description,
              item.modelNumber ? `Model: ${item.modelNumber}` : '',
              item.hpCapacity ? `Capacity: ${item.hpCapacity}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          ),
          makeCell(item.typeOfContract, { align: AlignmentType.CENTER }),
          makeCell(formatIndianCurrency(item.pricePerUnit, false), { align: AlignmentType.RIGHT }),
          makeCell(String(item.quantity), { align: AlignmentType.CENTER }),
          ...customCols.map(cc => makeCell(item.customFields?.[cc.id] || '', { align: AlignmentType.CENTER })),
          makeCell(formatIndianCurrency(item.amount || item.quantity * item.pricePerUnit, false), {
            bold: true,
            align: AlignmentType.RIGHT,
          }),
        ],
      })
  );

  const summaryRows: TableRow[] = [
    new TableRow({
      children: [
        makeCell(
          totals.gstMode === 'inclusive'
            ? 'Subtotal (Incl. GST):'
            : totals.gstMode === 'none'
            ? 'Total Amount:'
            : 'Taxable Amount:',
          { bold: true, align: AlignmentType.RIGHT, colSpan: totalCols - 1, fill: LIGHT_BG }
        ),
        makeCell(formatIndianCurrency(totals.subtotal, false), {
          bold: true,
          align: AlignmentType.RIGHT,
          fill: LIGHT_BG,
        }),
      ],
    }),
    new TableRow({
      children: [
        makeCell(
          totals.gstMode === 'none'
            ? 'Tax Treatment:'
            : `GST @ ${totals.gstRate}%:`,
          { align: AlignmentType.RIGHT, colSpan: totalCols - 1 }
        ),
        makeCell(
          totals.gstMode === 'none'
            ? 'Without GST (₹0.00)'
            : formatIndianCurrency(totals.gstAmount, false),
          { align: AlignmentType.RIGHT }
        ),
      ],
    }),
    new TableRow({
      children: [
        makeCell('Grand Total:', { bold: true, align: AlignmentType.RIGHT, colSpan: totalCols - 1, fill: 'E2E8F0' }),
        makeCell(formatIndianCurrency(totals.grandTotal, true), {
          bold: true,
          align: AlignmentType.RIGHT,
          fill: 'E2E8F0',
        }),
      ],
    }),
  ];

  const doc = new Document({
    sections: [
      {
        children: [
          ...makeHeaderParagraph(
            data.documentTitle || 'Annual Maintenance Contract (AMC)',
            data.documentSubtitle || company.legalEntityName || company.name
          ),
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({ text: `Ref: ${data.amcNumber}   |   Date: ${data.date}`, bold: true, size: 19 }),
            ],
          }),
          new Paragraph({
            spacing: { after: 100 },
            children: [
              new TextRun({
                text: `To: ${data.customer.name}\n${data.customer.address || ''}\n${
                  data.customer.phone ? `Ph: ${data.customer.phone}  ` : ''
                }${data.customer.gstin ? `GSTIN: ${data.customer.gstin}` : ''}`,
                size: 19,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text: `SUBJECT: ${data.subject}`, bold: true, size: 20 })],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [new TextRun({ text: data.preamble, size: 19 })],
          }),
          ...renderCustomSections(data.customSections?.filter(s => s.placement === 'before_table')),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [pricingHeader, ...pricingRows, ...summaryRows],
          }),
          ...renderCustomSections(
            data.customSections?.filter(s => !s.placement || s.placement === 'after_table')
          ),
          new Paragraph({
            spacing: { before: 120, after: 80 },
            children: [
              new TextRun({ text: 'Payment Terms: ', bold: true, size: 19 }),
              new TextRun({ text: data.paymentTerms, size: 19 }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({ text: 'Please Note: ', bold: true, size: 19 }),
              new TextRun({ text: data.inspectionNote, size: 19 }),
            ],
          }),
          ...makeStampParagraph(
            stampAsset,
            data.authorizedSignatoryText || `For ${company.legalEntityName || company.name}`,
            data.signatoryRoleLabel || '(Authorized Signatory)'
          ),
          new Paragraph({ children: [new PageBreak()] }),
          ...makeHeaderParagraph(
            data.agreementTitle || 'Annual Maintenance Contract',
            `Effective from ${data.effectiveFrom} to ${data.validTill}`
          ),
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({ text: `1. Maintenance Schedule: ${data.serviceFrequencyText}\n`, size: 19 }),
              new TextRun({ text: `2. Business Hours: ${data.businessHoursText}`, size: 19 }),
            ],
          }),
          new Paragraph({
            spacing: { before: 80, after: 40 },
            children: [new TextRun({ text: '3. Scope of Work:', bold: true, size: 20 })],
          }),
          ...data.scopeOfWork.map(
            c => new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: `• ${c}`, size: 18 })] })
          ),
          new Paragraph({
            spacing: { before: 80, after: 40 },
            children: [new TextRun({ text: '4. Exclusions:', bold: true, size: 20 })],
          }),
          ...data.exclusions.map(
            c => new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: `• ${c}`, size: 18 })] })
          ),
          new Paragraph({
            spacing: { before: 80, after: 40 },
            children: [new TextRun({ text: '5. Termination & Arbitration:', bold: true, size: 20 })],
          }),
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: `${data.terminationClause}\n${data.arbitrationClause} Venue: ${data.arbitrationVenue}.`,
                size: 18,
              }),
            ],
          }),
          ...makeStampParagraph(
            stampAsset,
            data.authorizedSignatoryText || `For ${company.name}`,
            data.signatoryRoleLabel || '(Authorized Signatory)'
          ),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportQuotationToWord(data: QuotationData, company: CompanyProfile): Promise<string> {
  const blob = await buildQuotationDocxBlob(data, company);
  const filename = buildExportFilename('quotation', data.quotationNumber, 'docx');
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportInvoiceToWord(data: TaxInvoiceData, company: CompanyProfile): Promise<string> {
  const blob = await buildInvoiceDocxBlob(data, company);
  const filename = buildExportFilename('invoice', data.invoiceNumber, 'docx');
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportAmcToWord(data: AmcData, company: CompanyProfile): Promise<string> {
  const blob = await buildAmcDocxBlob(data, company);
  const filename = buildExportFilename('amc', data.amcNumber, 'docx');
  triggerBlobDownload(blob, filename);
  return filename;
}
