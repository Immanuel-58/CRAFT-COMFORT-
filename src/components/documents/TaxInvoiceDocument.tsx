import React from 'react';
import { TaxInvoiceData } from '../../types/invoice';
import { CompanyProfile } from '../../types/company';
import { calculateInvoiceTotals, formatIndianCurrency } from '../../utils/calculations';
import { numberToIndianWords } from '../../utils/numberToWords';

interface TaxInvoiceDocumentProps {
  data: TaxInvoiceData;
  company: CompanyProfile;
}

export const TaxInvoiceDocument: React.FC<TaxInvoiceDocumentProps> = ({ data, company }) => {
  const {
    subtotal,
    totalCgst,
    totalSgst,
    totalIgst,
    discountAmount,
    additionalCharges,
    roundOff,
    grandTotal,
    hsnSummaryRows,
  } = calculateInvoiceTotals(data);

  const words = data.amountInWords?.trim() || numberToIndianWords(grandTotal);
  const uniqueRates = Array.from(new Set(data.items.map(i => Number(i.gstRate) || 18)));
  const uniformRate = uniqueRates.length === 1 ? uniqueRates[0] : null;

  return (
    <div className="a4-page a4-page-screen p-8 text-[11.5px] leading-tight font-sans text-black bg-white select-text">
      {/* 1. Tax Invoice Heading */}
      <div className="text-center py-2 border-b-2 border-black mb-3">
        <h1 className="text-2xl font-bold tracking-wider uppercase text-gray-950">
          Tax Invoice
        </h1>
      </div>

      {/* 2. Top Box: Company Information (Left) & Invoice Meta (Right) */}
      <div className="border border-black mb-3">
        <div className="grid grid-cols-12 divide-x divide-black">
          {/* Company Details */}
          <div className="col-span-7 p-3 bg-white">
            <h2 className="text-base font-bold text-gray-950 uppercase tracking-wide mb-1">
              {company.name}
            </h2>
            <p className="text-gray-800 text-[11px] leading-snug whitespace-pre-line mb-1">
              {company.address}
            </p>
            <div className="text-[11px] space-y-0.5 mt-2 font-medium">
              <p><span className="font-semibold">Mobile:</span> {company.phone}</p>
              <p><span className="font-semibold">State:</span> {company.state} &nbsp;&nbsp;&nbsp;&nbsp; <span className="font-semibold">State Code:</span> {company.stateCode}</p>
              <p className="font-bold text-gray-950">
                <span>GSTIN:</span> {company.gstin}
                {company.pan && <span className="ml-3 font-semibold">PAN: {company.pan}</span>}
              </p>
            </div>
          </div>

          {/* Invoice Metadata */}
          <div className="col-span-5 p-0 bg-white flex flex-col justify-between">
            <table className="w-full text-[11px] h-full">
              <tbody>
                <tr className="border-b border-black">
                  <td className="p-2 font-semibold bg-gray-50 border-r border-black w-28">Invoice No:</td>
                  <td className="p-2 font-bold text-gray-950 text-[12px]">{data.invoiceNumber || '53/CC/2026-27'}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-2 font-semibold bg-gray-50 border-r border-black">Date:</td>
                  <td className="p-2 font-medium">{data.date}</td>
                </tr>
                {data.dueDate && (
                  <tr className="border-b border-black">
                    <td className="p-2 font-semibold bg-gray-50 border-r border-black">Due Date:</td>
                    <td className="p-2 font-medium">{data.dueDate}</td>
                  </tr>
                )}
                <tr>
                  <td className="p-2 font-semibold bg-gray-50 border-r border-black">PO Reference:</td>
                  <td className="p-2 font-medium text-gray-900">{data.poReference || '-'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Billed To & Shipped To Section */}
        <div className="grid grid-cols-12 divide-x divide-black border-t border-black bg-gray-50/50">
          {/* Billed To */}
          <div className="col-span-6 p-2.5">
            <div className="font-bold uppercase text-[11px] text-gray-900 border-b border-gray-300 pb-1 mb-1.5">
              Details of Receiver / Billed to:
            </div>
            {data.billedTo.name ? (
              <p className="font-bold text-[12px] text-gray-950">{data.billedTo.name}</p>
            ) : (
              <p className="text-gray-400 italic">Receiver Name</p>
            )}
            <p className="text-gray-800 text-[11px] whitespace-pre-line mt-0.5 leading-snug">
              {data.billedTo.address || 'Address'}
            </p>
            {data.billedTo.phone && (
              <p className="text-gray-900 mt-1 font-medium">Ph: {data.billedTo.phone}</p>
            )}
            <div className="mt-1 text-[11px] font-medium text-gray-900">
              <p>State: {data.billedTo.state || 'Andhra Pradesh'} &nbsp;&nbsp; State Code: {data.billedTo.stateCode || '37'}</p>
              {data.billedTo.gstin && (
                <p className="font-bold text-gray-950 mt-0.5">GSTIN: {data.billedTo.gstin}</p>
              )}
            </div>
          </div>

          {/* Shipped To */}
          <div className="col-span-6 p-2.5">
            <div className="font-bold uppercase text-[11px] text-gray-900 border-b border-gray-300 pb-1 mb-1.5">
              Shipped to:
            </div>
            {data.shippedTo.name ? (
              <p className="font-bold text-[12px] text-gray-950">{data.shippedTo.name}</p>
            ) : (
              <p className="text-gray-400 italic">Shipping Consignee Name</p>
            )}
            <p className="text-gray-800 text-[11px] whitespace-pre-line mt-0.5 leading-snug">
              {data.shippedTo.address || 'Address'}
            </p>
            <div className="mt-1 text-[11px] font-medium text-gray-900">
              <p>
                State: {data.shippedTo.state || 'Andhra Pradesh'}
                {data.shippedTo.stateCode ? ` \u00A0\u00A0 State Code: ${data.shippedTo.stateCode}` : ''}
              </p>
              {data.shippedTo.gstin && (
                <p className="font-bold text-gray-950 mt-0.5">GSTIN: {data.shippedTo.gstin}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Products Table */}
      <table className="craft-border-table mb-2 text-[11px]">
        <thead>
          <tr className="bg-gray-100 text-gray-900 font-bold text-center">
            <th className="p-1.5 w-10 border border-black">S.No</th>
            <th className="p-1.5 border border-black text-left">Name of the Product</th>
            <th className="p-1.5 w-20 border border-black">HSN</th>
            <th className="p-1.5 w-16 border border-black">GST Rate</th>
            <th className="p-1.5 w-14 border border-black">UOM</th>
            <th className="p-1.5 w-14 border border-black">Qty</th>
            <th className="p-1.5 w-24 border border-black text-right">Rate</th>
            <th className="p-1.5 w-28 border border-black text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, idx) => (
            <tr key={item.id || idx} className="hover:bg-gray-50/50">
              <td className="p-1.5 border border-black text-center font-medium">{item.sNo || idx + 1}</td>
              <td className="p-1.5 border border-black text-left font-medium text-gray-950">
                {item.description || <span className="text-gray-400 italic">Product description</span>}
              </td>
              <td className="p-1.5 border border-black text-center font-mono">{item.hsn}</td>
              <td className="p-1.5 border border-black text-center font-medium">{item.gstRate}%</td>
              <td className="p-1.5 border border-black text-center">{item.uom}</td>
              <td className="p-1.5 border border-black text-center font-semibold">{item.quantity}</td>
              <td className="p-1.5 border border-black text-right font-medium">
                {formatIndianCurrency(item.rate, false)}
              </td>
              <td className="p-1.5 border border-black text-right font-bold text-gray-950">
                {formatIndianCurrency(item.amount || item.quantity * item.rate, false)}
              </td>
            </tr>
          ))}

          {/* Subtotal row */}
          <tr className="border-t-2 border-black font-bold">
            <td colSpan={7} className="p-1.5 border border-black text-right uppercase tracking-wider bg-gray-50">
              Total:
            </td>
            <td className="p-1.5 border border-black text-right text-gray-950 font-bold bg-gray-50">
              {formatIndianCurrency(subtotal, false)}
            </td>
          </tr>

          {/* Tax breakdown row(s) */}
          {data.isInterState ? (
            <tr className="font-semibold text-gray-900">
              <td colSpan={7} className="p-1.5 border border-black text-right">
                {uniformRate !== null ? `IGST @ ${uniformRate}%:` : 'IGST:'}
              </td>
              <td className="p-1.5 border border-black text-right">
                {formatIndianCurrency(totalIgst, false)}
              </td>
            </tr>
          ) : (
            <>
              <tr className="font-semibold text-gray-900">
                <td colSpan={7} className="p-1.5 border border-black text-right">
                  {uniformRate !== null ? `CGST @ ${uniformRate / 2}%:` : 'CGST:'}
                </td>
                <td className="p-1.5 border border-black text-right">
                  {formatIndianCurrency(totalCgst, false)}
                </td>
              </tr>
              <tr className="font-semibold text-gray-900">
                <td colSpan={7} className="p-1.5 border border-black text-right">
                  {uniformRate !== null ? `SGST @ ${uniformRate / 2}%:` : 'SGST:'}
                </td>
                <td className="p-1.5 border border-black text-right">
                  {formatIndianCurrency(totalSgst, false)}
                </td>
              </tr>
            </>
          )}

          {discountAmount !== 0 && (
            <tr className="font-semibold text-gray-900">
              <td colSpan={7} className="p-1.5 border border-black text-right">
                Less: Discount
              </td>
              <td className="p-1.5 border border-black text-right">
                -{formatIndianCurrency(discountAmount, false)}
              </td>
            </tr>
          )}
          {additionalCharges !== 0 && (
            <tr className="font-semibold text-gray-900">
              <td colSpan={7} className="p-1.5 border border-black text-right">
                Add: Additional Charges
              </td>
              <td className="p-1.5 border border-black text-right">
                {formatIndianCurrency(additionalCharges, false)}
              </td>
            </tr>
          )}
          {roundOff !== 0 && (
            <tr className="font-semibold text-gray-900">
              <td colSpan={7} className="p-1.5 border border-black text-right">
                Round Off
              </td>
              <td className="p-1.5 border border-black text-right">
                {roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}
              </td>
            </tr>
          )}

          {/* Grand Total Row */}
          <tr className="bg-gray-200 border-2 border-black font-bold text-sm">
            <td colSpan={7} className="p-2 border border-black text-right uppercase tracking-wider text-black">
              Grand Total:
            </td>
            <td className="p-2 border border-black text-right text-black font-extrabold text-[13px]">
              {formatIndianCurrency(grandTotal, true)}
            </td>
          </tr>
        </tbody>
      </table>

      {/* 5. Amount in Words & E & O. E */}
      <div className="border border-black p-2 mb-3 bg-gray-50 flex justify-between items-center text-[11px] avoid-break">
        <div>
          <span className="font-bold text-gray-950">Amount in words: </span>
          <span className="font-semibold text-gray-900">{words}</span>
        </div>
        <div className="font-bold text-gray-700 tracking-wider">
          E & O. E
        </div>
      </div>

      {/* 6. HSN Tax Summary Breakdown Table */}
      <div className="mb-3 avoid-break">
        <div className="text-[10px] font-bold uppercase text-gray-700 mb-1 tracking-wider">
          Tax Summary (HSN Breakdown)
        </div>
        <table className="craft-border-table text-[10.5px]">
          <thead>
            <tr className="bg-gray-100 text-gray-900 font-bold text-center">
              <th rowSpan={2} className="p-1 border border-black w-20">HSN Code</th>
              <th rowSpan={2} className="p-1 border border-black w-24">Before Tax Amount</th>
              <th colSpan={2} className="p-1 border border-black">CGST</th>
              <th colSpan={2} className="p-1 border border-black">SGST</th>
              <th colSpan={2} className="p-1 border border-black">IGST</th>
              <th rowSpan={2} className="p-1 border border-black w-28">After Tax Amount</th>
            </tr>
            <tr className="bg-gray-50 text-gray-800 font-semibold text-center text-[10px]">
              <th className="p-1 border border-black w-12">Rate</th>
              <th className="p-1 border border-black w-20">Amount</th>
              <th className="p-1 border border-black w-12">Rate</th>
              <th className="p-1 border border-black w-20">Amount</th>
              <th className="p-1 border border-black w-12">Rate</th>
              <th className="p-1 border border-black w-20">Amount</th>
            </tr>
          </thead>
          <tbody>
            {hsnSummaryRows.map((row, idx) => (
              <tr key={idx} className="text-center font-medium">
                <td className="p-1 border border-black font-mono font-bold">{row.hsnCode}</td>
                <td className="p-1 border border-black text-right">{formatIndianCurrency(row.beforeTaxAmount, false)}</td>
                <td className="p-1 border border-black">{row.cgstRate ? `${row.cgstRate}%` : '-'}</td>
                <td className="p-1 border border-black text-right">{row.cgstAmount ? formatIndianCurrency(row.cgstAmount, false) : '-'}</td>
                <td className="p-1 border border-black">{row.sgstRate ? `${row.sgstRate}%` : '-'}</td>
                <td className="p-1 border border-black text-right">{row.sgstAmount ? formatIndianCurrency(row.sgstAmount, false) : '-'}</td>
                <td className="p-1 border border-black">{row.igstRate ? `${row.igstRate}%` : '-'}</td>
                <td className="p-1 border border-black text-right">{row.igstAmount ? formatIndianCurrency(row.igstAmount, false) : '-'}</td>
                <td className="p-1 border border-black text-right font-bold text-gray-950">{formatIndianCurrency(row.afterTaxAmount, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 7. Footer: Bank Details (Left) & Seal & Signature (Right) */}
      <div className="border border-black avoid-break">
        <div className="grid grid-cols-12 divide-x divide-black">
          {/* Bank Details */}
          <div className="col-span-7 p-2.5 text-[11px]">
            <p className="font-bold text-gray-950 uppercase mb-1">Bank Details:</p>
            <p className="text-gray-900"><span className="font-semibold">Bank:</span> {company.bankDetails.bankName}</p>
            <p className="text-gray-900 font-bold"><span className="font-semibold font-normal">A/c No:</span> {company.bankDetails.accountNumber}</p>
            <p className="text-gray-900 font-bold"><span className="font-semibold font-normal">IFSC:</span> {company.bankDetails.ifscCode}</p>
            <p className="text-gray-800 text-[10px] mt-0.5"><span className="font-semibold">Branch:</span> {company.bankDetails.branchAddress}</p>
          </div>

          {/* Signatory and Stamp */}
          <div className="col-span-5 p-2.5 flex flex-col justify-between items-center bg-white text-center">
            <div className="font-bold text-gray-950 uppercase text-[11.5px]">
              {data.authorizedSignatoryText || `for ${company.name}`}
            </div>

            <div className="my-1">
              {company.branding.showStamp && company.branding.stampImageUrl ? (
                <img
                  src={company.branding.stampImageUrl}
                  alt="Official Stamp"
                  className="w-20 h-20 object-contain mx-auto"
                />
              ) : (
                <div className="h-16 w-20 border border-dashed border-gray-300 rounded flex items-center justify-center text-[10px] text-gray-400">
                  Seal
                </div>
              )}
            </div>

            <div className="w-full border-t border-black pt-1">
              <p className="font-bold text-gray-950 text-[10.5px] uppercase">
                {company.signatureDetails || 'Authorized Signatory'}
              </p>
            </div>
          </div>
        </div>
      </div>
      {company.documentFooter && (
        <div className="mt-2 pt-1.5 border-t border-gray-300 text-center text-[9.5px] text-gray-600">
          {company.documentFooter}
        </div>
      )}
    </div>
  );
};
