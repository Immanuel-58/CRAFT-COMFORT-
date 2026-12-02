import React from 'react';
import { TaxInvoiceData } from '../../types/invoice';
import { CompanyProfile } from '../../types/company';
import { calculateInvoiceTotals, formatIndianCurrency } from '../../utils/calculations';
import { numberToIndianWords } from '../../utils/numberToWords';
import { CustomSectionsRenderer } from './CustomSectionsRenderer';

interface TaxInvoiceDocumentProps {
  data: TaxInvoiceData;
  company: CompanyProfile;
}

export const TaxInvoiceDocument: React.FC<TaxInvoiceDocumentProps> = ({ data, company }) => {
  const {
    gstMode,
    subtotal,
    taxableAmount,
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

  const colLabels = data.tableConfig?.columnLabels || {};
  const colWidths = data.tableConfig?.columnWidths || {};
  const customCols = data.tableConfig?.customColumns || [];
  const totalColSpan = 7 + customCols.length;

  const bankName = data.customBankDetails?.bankName || company.bankDetails.bankName;
  const accountNumber = data.customBankDetails?.accountNumber || company.bankDetails.accountNumber;
  const ifscCode = data.customBankDetails?.ifscCode || company.bankDetails.ifscCode;
  const branchAddress = data.customBankDetails?.branchAddress || company.bankDetails.branchAddress;

  const customFooter =
    company.documentFooter &&
    !/^prepared\s+by\s+craft\s+comfort/i.test(company.documentFooter.trim())
      ? company.documentFooter
      : '';

  return (
    <div className="a4-page a4-page-screen p-8 text-[11.5px] leading-tight font-sans text-black bg-white select-text">
      {/* 1. Tax Invoice Heading */}
      <div className="text-center py-2 border-b-2 border-black mb-3">
        <h1 className="text-2xl font-bold tracking-wider uppercase text-gray-950">
          {data.documentTitle || 'Tax Invoice'}
        </h1>
      </div>

      {/* 2. Top Box: Company Information (Left) & Invoice Meta (Right) */}
      <div className="border border-black mb-3">
        <div className="grid grid-cols-12 divide-x divide-black">
          <div className="col-span-7 p-3 bg-white">
            <h2 className="text-base font-bold text-gray-950 uppercase tracking-wide mb-1">
              {company.name}
            </h2>
            <p className="text-gray-800 text-[11px] leading-snug whitespace-pre-wrap mb-1">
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

          <div className="col-span-5 p-0 bg-white flex flex-col justify-between">
            <table className="w-full text-[11px] h-full">
              <tbody>
                <tr className="border-b border-black">
                  <td className="p-2 font-semibold bg-gray-50 border-r border-black w-28">Invoice No:</td>
                  <td className="p-2 font-bold text-gray-950 text-[12px]">{data.invoiceNumber || '01/CC/2026-27'}</td>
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
          <div className="col-span-6 p-2.5">
            <div className="font-bold uppercase text-[11px] text-gray-900 border-b border-gray-300 pb-1 mb-1.5">
              Details of Receiver / Billed to:
            </div>
            {data.billedTo.name ? (
              <p className="font-bold text-[12px] text-gray-950">{data.billedTo.name}</p>
            ) : (
              <p className="text-gray-400 italic">Receiver Name</p>
            )}
            <p className="text-gray-800 text-[11px] whitespace-pre-wrap break-words mt-0.5 leading-snug">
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

          <div className="col-span-6 p-2.5">
            <div className="font-bold uppercase text-[11px] text-gray-900 border-b border-gray-300 pb-1 mb-1.5">
              Shipped to:
            </div>
            {data.shippedTo.name ? (
              <p className="font-bold text-[12px] text-gray-950">{data.shippedTo.name}</p>
            ) : (
              <p className="text-gray-400 italic">Shipping Consignee Name</p>
            )}
            <p className="text-gray-800 text-[11px] whitespace-pre-wrap break-words mt-0.5 leading-snug">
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

      <CustomSectionsRenderer sections={data.customSections} placement="before_table" />

      {/* 4. Products Table */}
      <table className="craft-border-table mb-2 text-[11px]">
        <thead>
          <tr className="bg-gray-100 text-gray-900 font-bold text-center">
            <th className="p-1.5 w-10 border border-black">S.No</th>
            <th className="p-1.5 border border-black text-left">
              {colLabels.description || 'Name of the Product'}
            </th>
            <th
              className="p-1.5 border border-black"
              style={{ width: colWidths.hsn ? `${colWidths.hsn}px` : '76px' }}
            >
              {colLabels.hsn || 'HSN'}
            </th>
            <th
              className="p-1.5 border border-black"
              style={{ width: colWidths.gstRate ? `${colWidths.gstRate}px` : '60px' }}
            >
              {colLabels.gstRate || 'GST Rate'}
            </th>
            <th
              className="p-1.5 border border-black"
              style={{ width: colWidths.uom ? `${colWidths.uom}px` : '52px' }}
            >
              {colLabels.uom || 'UOM'}
            </th>
            <th
              className="p-1.5 border border-black"
              style={{ width: colWidths.qty ? `${colWidths.qty}px` : '52px' }}
            >
              {colLabels.qty || 'Qty'}
            </th>
            <th
              className="p-1.5 border border-black text-right"
              style={{ width: colWidths.rate ? `${colWidths.rate}px` : '88px' }}
            >
              {colLabels.rate || 'Rate'}
            </th>
            {customCols.map(cc => (
              <th
                key={cc.id}
                className="p-1.5 border border-black text-center"
                style={{ width: cc.widthPx ? `${cc.widthPx}px` : undefined }}
              >
                {cc.label}
              </th>
            ))}
            <th
              className="p-1.5 border border-black text-right"
              style={{ width: colWidths.amount ? `${colWidths.amount}px` : '104px' }}
            >
              {colLabels.amount || 'Amount'}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, idx) => (
            <tr key={item.id || idx}>
              <td className="p-1.5 border border-black text-center font-medium align-top">{item.sNo || idx + 1}</td>
              <td className="p-1.5 border border-black text-left font-medium text-gray-950 whitespace-pre-wrap break-words align-top">
                {item.description || <span className="text-gray-400 italic">Product description</span>}
              </td>
              <td className="p-1.5 border border-black text-center font-mono align-top">{item.hsn}</td>
              <td className="p-1.5 border border-black text-center font-medium align-top">
                {gstMode === 'none' ? '0%' : `${item.gstRate}%`}
              </td>
              <td className="p-1.5 border border-black text-center align-top">{item.uom}</td>
              <td className="p-1.5 border border-black text-center font-semibold align-top">{item.quantity}</td>
              <td className="p-1.5 border border-black text-right font-medium align-top">
                {formatIndianCurrency(item.rate, false)}
              </td>
              {customCols.map(cc => (
                <td key={cc.id} className="p-1.5 border border-black text-center align-top">
                  {item.customFields?.[cc.id] || ''}
                </td>
              ))}
              <td className="p-1.5 border border-black text-right font-bold text-gray-950 align-top">
                {formatIndianCurrency(item.amount || item.quantity * item.rate, false)}
              </td>
            </tr>
          ))}

          {/* Subtotal row */}
          <tr className="border-t-2 border-black font-bold">
            <td colSpan={totalColSpan} className="p-1.5 border border-black text-right uppercase tracking-wider bg-gray-50">
              {gstMode === 'inclusive' ? 'Total (Incl. GST):' : 'Total:'}
            </td>
            <td className="p-1.5 border border-black text-right text-gray-950 font-bold bg-gray-50">
              {formatIndianCurrency(subtotal, false)}
            </td>
          </tr>

          {gstMode === 'inclusive' && (
            <tr className="font-semibold text-gray-800">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                Taxable Value (Excl. GST):
              </td>
              <td className="p-1.5 border border-black text-right">
                {formatIndianCurrency(taxableAmount, false)}
              </td>
            </tr>
          )}

          {/* Tax breakdown row(s) */}
          {gstMode === 'none' ? (
            <tr className="font-semibold text-gray-800">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                Tax Treatment:
              </td>
              <td className="p-1.5 border border-black text-right">Without GST (₹0.00)</td>
            </tr>
          ) : data.isInterState ? (
            <tr className="font-semibold text-gray-900">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                {gstMode === 'inclusive' ? 'Included IGST' : 'IGST'}
                {uniformRate !== null ? ` @ ${uniformRate}%:` : ':'}
              </td>
              <td className="p-1.5 border border-black text-right">
                {formatIndianCurrency(totalIgst, false)}
              </td>
            </tr>
          ) : (
            <>
              <tr className="font-semibold text-gray-900">
                <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                  {gstMode === 'inclusive' ? 'Included CGST' : 'CGST'}
                  {uniformRate !== null ? ` @ ${uniformRate / 2}%:` : ':'}
                </td>
                <td className="p-1.5 border border-black text-right">
                  {formatIndianCurrency(totalCgst, false)}
                </td>
              </tr>
              <tr className="font-semibold text-gray-900">
                <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                  {gstMode === 'inclusive' ? 'Included SGST' : 'SGST'}
                  {uniformRate !== null ? ` @ ${uniformRate / 2}%:` : ':'}
                </td>
                <td className="p-1.5 border border-black text-right">
                  {formatIndianCurrency(totalSgst, false)}
                </td>
              </tr>
            </>
          )}

          {discountAmount !== 0 && (
            <tr className="font-semibold text-gray-900">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                Less: Discount
              </td>
              <td className="p-1.5 border border-black text-right">
                -{formatIndianCurrency(discountAmount, false)}
              </td>
            </tr>
          )}
          {additionalCharges !== 0 && (
            <tr className="font-semibold text-gray-900">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                Add: Additional Charges
              </td>
              <td className="p-1.5 border border-black text-right">
                {formatIndianCurrency(additionalCharges, false)}
              </td>
            </tr>
          )}
          {roundOff !== 0 && (
            <tr className="font-semibold text-gray-900">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right">
                Round Off
              </td>
              <td className="p-1.5 border border-black text-right">
                {roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}
              </td>
            </tr>
          )}

          {/* Grand Total Row */}
          <tr className="bg-gray-200 border-2 border-black font-bold text-sm">
            <td colSpan={totalColSpan} className="p-2 border border-black text-right uppercase tracking-wider text-black">
              Grand Total:
            </td>
            <td className="p-2 border border-black text-right text-black font-extrabold text-[13px]">
              {formatIndianCurrency(grandTotal, true)}
            </td>
          </tr>
        </tbody>
      </table>

      <CustomSectionsRenderer sections={data.customSections} placement="after_table" />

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
      {gstMode !== 'none' && (
        <div className="mb-3 avoid-break">
          <div className="text-[10px] font-bold uppercase text-gray-700 mb-1 tracking-wider">
            Tax Summary (HSN Breakdown) — {gstMode === 'inclusive' ? 'GST Inclusive' : 'GST Exclusive'}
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
      )}

      {data.paymentTerms && (
        <div className="border border-gray-300 bg-gray-50 p-2 mb-3 text-[10.5px] avoid-break">
          <span className="font-bold text-gray-900 uppercase mr-1">Payment Terms:</span>
          <span className="whitespace-pre-wrap break-words text-gray-800">{data.paymentTerms}</span>
        </div>
      )}

      <CustomSectionsRenderer sections={data.customSections} placement="before_signature" />

      {/* 7. Footer: Bank Details (Left) & Seal & Signature (Right) */}
      <div className="border border-black avoid-break">
        <div className="grid grid-cols-12 divide-x divide-black">
          <div className="col-span-7 p-2.5 text-[11px]">
            <p className="font-bold text-gray-950 uppercase mb-1">Bank Details:</p>
            <p className="text-gray-900"><span className="font-semibold">Bank:</span> {bankName}</p>
            <p className="text-gray-900 font-bold"><span className="font-semibold font-normal">A/c No:</span> {accountNumber}</p>
            <p className="text-gray-900 font-bold"><span className="font-semibold font-normal">IFSC:</span> {ifscCode}</p>
            <p className="text-gray-800 text-[10px] mt-0.5"><span className="font-semibold">Branch:</span> {branchAddress}</p>
          </div>

          <div className="col-span-5 p-2.5 flex flex-col justify-between items-center bg-white text-center">
            <div className="font-bold text-gray-950 uppercase text-[11.5px]">
              {data.authorizedSignatoryText || `for ${company.name}`}
            </div>

            <div className="my-1 flex items-center justify-center h-20">
              {company.branding.showStamp && company.branding.stampImageUrl ? (
                <img
                  src={company.branding.stampImageUrl}
                  alt="Official Stamp"
                  className="max-h-20 max-w-24 object-contain mx-auto"
                />
              ) : (
                <div className="h-16 w-20 border border-dashed border-gray-300 rounded flex items-center justify-center text-[10px] text-gray-400">
                  Seal
                </div>
              )}
            </div>

            <div className="w-full border-t border-black pt-1">
              <p className="font-bold text-gray-950 text-[10.5px] uppercase">
                {data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {customFooter && (
        <div className="mt-2 pt-1.5 border-t border-gray-300 text-center text-[9.5px] text-gray-600">
          {customFooter}
        </div>
      )}
    </div>
  );
};
