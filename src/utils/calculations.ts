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
 * Calculate totals for Quotation
 */
export function calculateQuotationTotals(quotation: QuotationData) {
  const totalQuantity = round2(
    quotation.equipmentItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0)
  );
  const equipmentSubtotal = round2(
    quotation.equipmentItems.reduce((acc, item) => {
      const qty = Number(item.quantity) || 0;
      const splPrice = Number(item.specialPrice) || 0;
      return acc + round2(qty * splPrice);
    }, 0)
  );

  const discountAmount = round2(Number(quotation.discountAmount) || 0);
  const additionalCharges = round2(Number(quotation.additionalCharges) || 0);
  const roundOff = round2(Number(quotation.roundOff) || 0);
  const totalAmount = Math.max(
    0,
    round2(equipmentSubtotal - discountAmount + additionalCharges + roundOff)
  );

  return {
    totalQuantity,
    equipmentSubtotal,
    discountAmount,
    additionalCharges,
    roundOff,
    totalAmount,
    formattedTotalAmount: formatIndianCurrency(totalAmount),
  };
}

/**
 * Calculate totals and HSN summary for Tax Invoice
 */
export function calculateInvoiceTotals(invoice: TaxInvoiceData) {
  let subtotal = 0;
  const hsnGroups: Record<string, { hsnCode: string; taxable: number; gstRate: number }> = {};

  invoice.items.forEach(item => {
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.rate) || 0;
    const itemAmount = round2(qty * rate);
    subtotal = round2(subtotal + itemAmount);

    const hsn = item.hsn?.trim() || '998599';
    const ratePercent = resolveGstRate(item.gstRate, 18);
    const key = `${hsn}__${ratePercent}`;

    if (!hsnGroups[key]) {
      hsnGroups[key] = { hsnCode: hsn, taxable: 0, gstRate: ratePercent };
    }
    hsnGroups[key].taxable = round2(hsnGroups[key].taxable + itemAmount);
  });

  const hsnSummaryRows: HsnTaxSummaryRow[] = [];
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  Object.values(hsnGroups).forEach((data) => {
    const beforeTaxAmount = round2(data.taxable);
    const isInterState = Boolean(invoice.isInterState);

    let cgstRate = 0;
    let cgstAmount = 0;
    let sgstRate = 0;
    let sgstAmount = 0;
    let igstRate = 0;
    let igstAmount = 0;

    if (isInterState) {
      igstRate = data.gstRate;
      igstAmount = round2((beforeTaxAmount * igstRate) / 100);
      totalIgst = round2(totalIgst + igstAmount);
    } else {
      cgstRate = data.gstRate / 2;
      cgstAmount = round2((beforeTaxAmount * cgstRate) / 100);
      sgstRate = data.gstRate / 2;
      sgstAmount = round2((beforeTaxAmount * sgstRate) / 100);
      totalCgst = round2(totalCgst + cgstAmount);
      totalSgst = round2(totalSgst + sgstAmount);
    }

    const afterTaxAmount = round2(beforeTaxAmount + cgstAmount + sgstAmount + igstAmount);

    hsnSummaryRows.push({
      hsnCode: data.hsnCode,
      beforeTaxAmount,
      cgstRate,
      cgstAmount,
      sgstRate,
      sgstAmount,
      igstRate,
      igstAmount,
      afterTaxAmount,
    });
  });

  const totalGst = round2(totalCgst + totalSgst + totalIgst);
  const discountAmount = round2(Number(invoice.discountAmount) || 0);
  const additionalCharges = round2(Number(invoice.additionalCharges) || 0);
  const roundOff = round2(Number(invoice.roundOff) || 0);
  const grandTotal = Math.max(
    0,
    round2(subtotal + totalGst - discountAmount + additionalCharges + roundOff)
  );

  return {
    subtotal,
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
    formattedTotalGst: formatIndianCurrency(totalGst),
    formattedGrandTotal: formatIndianCurrency(grandTotal),
  };
}

/**
 * Calculate totals for AMC Offer
 */
export function calculateAmcTotals(amc: AmcData) {
  const totalHpQuantity = round2(
    amc.pricingItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0)
  );
  const subtotal = round2(
    amc.pricingItems.reduce((acc, item) => {
      const qty = Number(item.quantity) || 0;
      const rate = Number(item.pricePerUnit) || 0;
      return acc + round2(qty * rate);
    }, 0)
  );

  const gstRate = resolveGstRate(amc.gstRate, 18);
  const gstAmount = round2((subtotal * gstRate) / 100);
  const grandTotal = round2(subtotal + gstAmount);

  return {
    totalHpQuantity,
    subtotal,
    gstRate,
    gstAmount,
    grandTotal,
    formattedSubtotal: formatIndianCurrency(subtotal),
    formattedGstAmount: formatIndianCurrency(gstAmount),
    formattedGrandTotal: formatIndianCurrency(grandTotal),
  };
}
