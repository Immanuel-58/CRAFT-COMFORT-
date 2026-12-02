import type { GstMode } from '../types/documents';
import type { QuotationData } from '../types/quotation';
import type { TaxInvoiceData, HsnTaxSummaryRow } from '../types/invoice';
import type { AmcData } from '../types/amc';

export function round2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  const absRounded = Math.round((Math.abs(num) + Number.EPSILON) * 100) / 100;
  return num < 0 && absRounded > 0 ? -absRounded : absRounded;
}

function resolveGstRate(raw: unknown, fallback: number = 18): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export interface GstRateGroupResult {
  rate: number;
  enteredAmount: number;
  taxableAmount: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalGst: number;
  grossAmount: number;
}

export function computeGstForAmount(
  enteredAmount: number,
  gstRate: number,
  gstMode: GstMode,
  isInterState: boolean
): GstRateGroupResult {
  const entered = round2(enteredAmount);
  const rate = gstMode === 'none' ? 0 : resolveGstRate(gstRate, 18);

  if (gstMode === 'none' || rate === 0) {
    return {
      rate: 0,
      enteredAmount: entered,
      taxableAmount: entered,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: 0,
      igstAmount: 0,
      totalGst: 0,
      grossAmount: entered,
    };
  }

  if (gstMode === 'inclusive') {
    const taxableAmount = round2(entered / (1 + rate / 100));
    const totalGst = round2(entered - taxableAmount);
    if (isInterState) {
      return {
        rate,
        enteredAmount: entered,
        taxableAmount,
        cgstRate: 0,
        cgstAmount: 0,
        sgstRate: 0,
        sgstAmount: 0,
        igstRate: rate,
        igstAmount: totalGst,
        totalGst,
        grossAmount: entered,
      };
    }
    const cgstAmount = round2(totalGst / 2);
    const sgstAmount = round2(totalGst - cgstAmount);
    return {
      rate,
      enteredAmount: entered,
      taxableAmount,
      cgstRate: rate / 2,
      cgstAmount,
      sgstRate: rate / 2,
      sgstAmount,
      igstRate: 0,
      igstAmount: 0,
      totalGst,
      grossAmount: entered,
    };
  }

  // Exclusive mode: GST added on top of entered taxable amount
  const taxableAmount = entered;
  if (isInterState) {
    const igstAmount = round2((taxableAmount * rate) / 100);
    return {
      rate,
      enteredAmount: entered,
      taxableAmount,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: rate,
      igstAmount,
      totalGst: igstAmount,
      grossAmount: round2(taxableAmount + igstAmount),
    };
  }

  const halfRate = rate / 2;
  const cgstAmount = round2((taxableAmount * halfRate) / 100);
  const sgstAmount = round2((taxableAmount * halfRate) / 100);
  const totalGst = round2(cgstAmount + sgstAmount);
  return {
    rate,
    enteredAmount: entered,
    taxableAmount,
    cgstRate: halfRate,
    cgstAmount,
    sgstRate: halfRate,
    sgstAmount,
    igstRate: 0,
    igstAmount: 0,
    totalGst,
    grossAmount: round2(taxableAmount + totalGst),
  };
}

/**
 * Formats a number to Indian currency string with commas (e.g. 2,41,664.00)
 */
export function formatIndianCurrency(amount: number, includeSymbol: boolean = true): string {
  if (isNaN(amount) || amount === null || amount === undefined || !isFinite(amount)) {
    return includeSymbol ? '₹0.00' : '0.00';
  }

  const absRounded = Math.round((Math.abs(amount) + Number.EPSILON) * 100) / 100;
  const isNegative = amount < 0 && absRounded > 0;
  const [integerPart, decimalPart] = absRounded.toFixed(2).split('.');

  let lastThree = integerPart.substring(integerPart.length - 3);
  const otherNumbers = integerPart.substring(0, integerPart.length - 3);

  if (otherNumbers !== '') {
    lastThree = ',' + lastThree;
  }
  const formattedInteger = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + lastThree;
  const formatted = formattedInteger + '.' + decimalPart;
  if (!includeSymbol) {
    return isNegative ? `-${formatted}` : formatted;
  }
  return isNegative ? `-₹${formatted}` : `₹${formatted}`;
}

/**
 * Calculate totals for Quotation (supports GST Exclusive, GST Inclusive, and Without GST)
 */
export function calculateQuotationTotals(quotation: QuotationData) {
  const gstMode: GstMode = quotation.gstMode || 'inclusive';
  const defaultGstRate = resolveGstRate(quotation.gstInclusiveRate, 18);
  const isInterState = Boolean(quotation.isInterState);

  const totalQuantity = round2(
    quotation.equipmentItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0)
  );

  const rateBuckets: Record<string, number> = {};
  let equipmentSubtotal = 0;

  for (const item of quotation.equipmentItems) {
    const qty = Number(item.quantity) || 0;
    const splPrice = Number(item.specialPrice) || 0;
    const lineAmount = round2(qty * splPrice);
    equipmentSubtotal = round2(equipmentSubtotal + lineAmount);

    const itemRate = gstMode === 'none' ? 0 : resolveGstRate(item.gstRate, defaultGstRate);
    const key = String(itemRate);
    rateBuckets[key] = round2((rateBuckets[key] || 0) + lineAmount);
  }

  let taxableAmount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  const gstBreakdown: GstRateGroupResult[] = [];

  for (const [rateStr, bucketAmt] of Object.entries(rateBuckets)) {
    const grp = computeGstForAmount(bucketAmt, Number(rateStr), gstMode, isInterState);
    gstBreakdown.push(grp);
    taxableAmount = round2(taxableAmount + grp.taxableAmount);
    totalCgst = round2(totalCgst + grp.cgstAmount);
    totalSgst = round2(totalSgst + grp.sgstAmount);
    totalIgst = round2(totalIgst + grp.igstAmount);
  }

  const totalGst = round2(totalCgst + totalSgst + totalIgst);
  const discountAmount = round2(Number(quotation.discountAmount) || 0);
  const additionalCharges = round2(Number(quotation.additionalCharges) || 0);
  const roundOff = round2(Number(quotation.roundOff) || 0);

  const preAdjTotal =
    gstMode === 'exclusive' ? round2(taxableAmount + totalGst) : equipmentSubtotal;
  const totalAmount = Math.max(
    0,
    round2(preAdjTotal - discountAmount + additionalCharges + roundOff)
  );

  return {
    gstMode,
    gstRate: gstMode === 'none' ? 0 : defaultGstRate,
    isInterState,
    totalQuantity,
    equipmentSubtotal,
    taxableAmount,
    totalCgst,
    totalSgst,
    totalIgst,
    totalGst,
    gstBreakdown,
    discountAmount,
    additionalCharges,
    roundOff,
    totalAmount,
    formattedTaxableAmount: formatIndianCurrency(taxableAmount),
    formattedTotalGst: formatIndianCurrency(totalGst),
    formattedTotalAmount: formatIndianCurrency(totalAmount),
  };
}

/**
 * Calculate totals and HSN summary for Tax Invoice (supports Exclusive, Inclusive, and Without GST)
 */
export function calculateInvoiceTotals(invoice: TaxInvoiceData) {
  const gstMode: GstMode = invoice.gstMode || 'exclusive';
  const defaultRate = resolveGstRate(invoice.defaultGstRate, 18);
  const isInterState = Boolean(invoice.isInterState);

  let subtotal = 0;
  const hsnGroups: Record<string, { hsnCode: string; entered: number; gstRate: number }> = {};

  invoice.items.forEach(item => {
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.rate) || 0;
    const itemAmount = round2(qty * rate);
    subtotal = round2(subtotal + itemAmount);

    const hsn = item.hsn?.trim() || '998599';
    const ratePercent = gstMode === 'none' ? 0 : resolveGstRate(item.gstRate, defaultRate);
    const key = `${hsn}__${ratePercent}`;

    if (!hsnGroups[key]) {
      hsnGroups[key] = { hsnCode: hsn, entered: 0, gstRate: ratePercent };
    }
    hsnGroups[key].entered = round2(hsnGroups[key].entered + itemAmount);
  });

  const hsnSummaryRows: HsnTaxSummaryRow[] = [];
  let taxableAmount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  Object.values(hsnGroups).forEach(data => {
    const grp = computeGstForAmount(data.entered, data.gstRate, gstMode, isInterState);
    taxableAmount = round2(taxableAmount + grp.taxableAmount);
    totalCgst = round2(totalCgst + grp.cgstAmount);
    totalSgst = round2(totalSgst + grp.sgstAmount);
    totalIgst = round2(totalIgst + grp.igstAmount);

    hsnSummaryRows.push({
      hsnCode: data.hsnCode,
      beforeTaxAmount: grp.taxableAmount,
      cgstRate: grp.cgstRate,
      cgstAmount: grp.cgstAmount,
      sgstRate: grp.sgstRate,
      sgstAmount: grp.sgstAmount,
      igstRate: grp.igstRate,
      igstAmount: grp.igstAmount,
      afterTaxAmount: grp.grossAmount,
    });
  });

  const totalGst = round2(totalCgst + totalSgst + totalIgst);
  const discountAmount = round2(Number(invoice.discountAmount) || 0);
  const additionalCharges = round2(Number(invoice.additionalCharges) || 0);
  const roundOff = round2(Number(invoice.roundOff) || 0);
  const grandTotal = Math.max(
    0,
    round2(taxableAmount + totalGst - discountAmount + additionalCharges + roundOff)
  );

  return {
    gstMode,
    isInterState,
    subtotal,
    taxableAmount,
    totalCgst,
    totalSgst,
    totalIgst,
    totalGst,
    discountAmount,
    additionalCharges,
    roundOff,
    grandTotal,
    hsnSummaryRows,
    formattedSubtotal: formatIndianCurrency(subtotal),
    formattedTaxableAmount: formatIndianCurrency(taxableAmount),
    formattedTotalGst: formatIndianCurrency(totalGst),
    formattedGrandTotal: formatIndianCurrency(grandTotal),
  };
}

/**
 * Calculate totals for AMC Offer (supports Exclusive, Inclusive, and Without GST)
 */
export function calculateAmcTotals(amc: AmcData) {
  const gstMode: GstMode = amc.gstMode || 'exclusive';
  const defaultGstRate = resolveGstRate(amc.gstRate, 18);
  const isInterState = Boolean(amc.isInterState);

  const totalHpQuantity = round2(
    amc.pricingItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0)
  );

  const rateBuckets: Record<string, number> = {};
  let subtotal = 0;

  for (const item of amc.pricingItems) {
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.pricePerUnit) || 0;
    const lineAmount = round2(qty * rate);
    subtotal = round2(subtotal + lineAmount);

    const itemRate = gstMode === 'none' ? 0 : resolveGstRate(item.gstRate, defaultGstRate);
    const key = String(itemRate);
    rateBuckets[key] = round2((rateBuckets[key] || 0) + lineAmount);
  }

  let taxableAmount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  for (const [rateStr, bucketAmt] of Object.entries(rateBuckets)) {
    const grp = computeGstForAmount(bucketAmt, Number(rateStr), gstMode, isInterState);
    taxableAmount = round2(taxableAmount + grp.taxableAmount);
    totalCgst = round2(totalCgst + grp.cgstAmount);
    totalSgst = round2(totalSgst + grp.sgstAmount);
    totalIgst = round2(totalIgst + grp.igstAmount);
  }

  const gstAmount = round2(totalCgst + totalSgst + totalIgst);
  const grandTotal =
    gstMode === 'exclusive' ? round2(taxableAmount + gstAmount) : subtotal;

  return {
    gstMode,
    isInterState,
    totalHpQuantity,
    subtotal,
    taxableAmount,
    gstRate: gstMode === 'none' ? 0 : defaultGstRate,
    totalCgst,
    totalSgst,
    totalIgst,
    gstAmount,
    grandTotal,
    formattedSubtotal: formatIndianCurrency(subtotal),
    formattedTaxableAmount: formatIndianCurrency(taxableAmount),
    formattedGstAmount: formatIndianCurrency(gstAmount),
    formattedGrandTotal: formatIndianCurrency(grandTotal),
  };
}
