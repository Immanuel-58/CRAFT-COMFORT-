import React from 'react';
import { QuotationData } from '../../types/quotation';
import { CompanyProfile } from '../../types/company';
import { calculateQuotationTotals, formatIndianCurrency } from '../../utils/calculations';
import { CustomSectionsRenderer } from './CustomSectionsRenderer';

interface QuotationDocumentProps {
  data: QuotationData;
  company: CompanyProfile;
}

export const QuotationDocument: React.FC<QuotationDocumentProps> = ({ data, company }) => {
  const {
    gstMode,
    gstRate,
    isInterState,
    totalQuantity,
    equipmentSubtotal,
    taxableAmount,
    totalCgst,
    totalSgst,
    totalIgst,
    discountAmount,
    additionalCharges,
    roundOff,
    totalAmount,
  } = calculateQuotationTotals(data);
  const hasAdjustments = discountAmount !== 0 || additionalCharges !== 0 || roundOff !== 0;

  const colLabels = data.tableConfig?.columnLabels || {};
  const colWidths = data.tableConfig?.columnWidths || {};
  const customCols = data.tableConfig?.customColumns || [];
  const totalColSpan = 5 + customCols.length;

  const customFooter =
    company.documentFooter &&
    !/^prepared\s+by\s+craft\s+comfort/i.test(company.documentFooter.trim())
      ? company.documentFooter
      : '';

  return (
    <div className="a4-page a4-page-screen p-8 text-[12px] leading-tight font-sans text-black bg-white select-text">
      {/* 1. Header Area with Quotation Title & Mitsubishi Electric Branding */}
      <div className="flex justify-between items-start border-b-2 border-[#1f4e78] pb-2 mb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f4e78] uppercase">
            {data.documentTitle || 'Quotation'}
          </h1>
          <p className="text-[11px] font-medium text-gray-700 mt-0.5">
            {company.serviceDescription || 'Supply, Installation & Commissioning of Air Conditioning Systems'}
          </p>
        </div>
        {company.branding.showMitsubishiLogo && company.branding.mitsubishiLogoUrl && (
          <div className="flex flex-col items-end">
            <img
              src={company.branding.mitsubishiLogoUrl}
              alt="Mitsubishi Electric - Changes for the Better"
              className="h-11 object-contain"
            />
          </div>
        )}
      </div>

      {/* 2. Company Identity Header Bars */}
      <div className="border border-black mb-3">
        <div className="bg-[#1f4e78] text-white text-center font-bold text-sm py-1 tracking-wider uppercase">
          {company.legalEntityName || 'CRAFT COMFORT HVAC Solutions'}
        </div>
        <div className="bg-white text-center font-semibold text-[11px] py-1 border-t border-black text-gray-800">
          {company.divisionSubtitle || 'HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems'}
        </div>
        <div className="bg-white text-center font-bold text-[11px] py-1 border-t border-black text-black">
          {company.address}
        </div>
      </div>

      {/* 3. Customer & Quotation Meta Table */}
      <table className="craft-border-table mb-3 text-[11px]">
        <tbody>
          <tr>
            <td className="w-[58%] p-2 align-top bg-white">
              <div className="font-bold text-[12px] text-gray-900 mb-1">To:</div>
              {data.customer.name ? (
                <div className="font-bold text-gray-950 text-[12px]">{data.customer.name}</div>
              ) : (
                <div className="text-gray-400 italic">Customer Name</div>
              )}
              {data.customer.attention && (
                <div className="text-gray-900 font-medium mt-0.5">Attn: {data.customer.attention}</div>
              )}
              {data.customer.address && (
                <div className="text-gray-800 whitespace-pre-wrap break-words mt-0.5">{data.customer.address}</div>
              )}
              {data.customer.phone && (
                <div className="text-gray-900 font-medium mt-1">Ph: {data.customer.phone}</div>
              )}
              {data.customer.city && data.customer.city !== data.customer.address && (
                <div className="text-gray-900 font-semibold">{data.customer.city}</div>
              )}
              {data.customer.gstin && (
                <div className="text-gray-900 font-semibold mt-0.5">GSTIN: {data.customer.gstin}</div>
              )}
            </td>
            <td className="w-[42%] p-0 align-top">
              <table className="w-full h-full text-[11px]">
                <tbody>
                  <tr className="border-b border-black">
                    <td className="font-semibold p-1.5 w-24 bg-gray-50 border-r border-black">Quot. No:</td>
                    <td className="p-1.5 font-bold text-gray-950">{data.quotationNumber || 'CC 26-27/001'}</td>
                  </tr>
                  <tr className="border-b border-black">
                    <td className="font-semibold p-1.5 bg-gray-50 border-r border-black">Date:</td>
                    <td className="p-1.5 font-medium">{data.date}</td>
                  </tr>
                  {data.validUntil && (
                    <tr className="border-b border-black">
                      <td className="font-semibold p-1.5 bg-gray-50 border-r border-black">Valid Until:</td>
                      <td className="p-1.5 font-semibold text-gray-900">{data.validUntil}</td>
                    </tr>
                  )}
                  <tr className="border-b border-black">
                    <td className="font-semibold p-1.5 bg-gray-50 border-r border-black">Reference:</td>
                    <td className="p-1.5">{data.reference}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold p-1.5 bg-gray-50 border-r border-black">Pay Terms:</td>
                    <td className="p-1.5 font-medium whitespace-pre-wrap">{data.paymentTerms}</td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 4. Greeting & Intro Text */}
      <div className="mb-2 text-[11px] text-gray-900 leading-normal">
        <p className="font-semibold mb-1">Dear sir,</p>
        <p className="whitespace-pre-wrap break-words text-justify text-gray-800">
          {(data.introText ||
            'We are pleased to submit our quotation for your review and consideration.'
          ).replace(/^dear\s+sir,?\s*/i, '')}
        </p>
      </div>

      <CustomSectionsRenderer sections={data.customSections} placement="before_table" />

      {/* 5. Equipment Table (A) */}
      <div className="mb-2">
        <table className="craft-border-table text-[11px]">
          <thead>
            <tr className="bg-[#ffe699] text-gray-950 font-bold text-center">
              <th className="p-1.5 w-12 border border-black">S. No</th>
              <th className="p-1.5 border border-black text-left">
                {colLabels.description || 'Description of Equipment (A)'}
              </th>
              <th
                className="p-1.5 border border-black text-center"
                style={{ width: colWidths.qty ? `${colWidths.qty}px` : '56px' }}
              >
                {colLabels.qty || 'Qty'}
              </th>
              <th
                className="p-1.5 border border-black text-right"
                style={{ width: colWidths.price ? `${colWidths.price}px` : '88px' }}
              >
                {colLabels.price || 'Price'}
              </th>
              <th
                className="p-1.5 border border-black text-right"
                style={{ width: colWidths.specialPrice ? `${colWidths.specialPrice}px` : '92px' }}
              >
                {colLabels.specialPrice || 'Spl. Price'}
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
                style={{ width: colWidths.amount ? `${colWidths.amount}px` : '108px' }}
              >
                {colLabels.amount || 'Amount'}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.equipmentItems.map((item, idx) => (
              <tr key={item.id || idx}>
                <td className="p-1.5 border border-black text-center font-medium align-top">{item.sNo || idx + 1}</td>
                <td className="p-1.5 border border-black text-left font-medium text-gray-900 whitespace-pre-wrap break-words align-top">
                  {item.description || <span className="text-gray-400 italic">Item description</span>}
                  {gstMode !== 'none' && item.gstRate !== undefined && item.gstRate !== gstRate && (
                    <span className="ml-1.5 text-[9.5px] text-gray-600 font-normal">
                      (GST {item.gstRate}%)
                    </span>
                  )}
                </td>
                <td className="p-1.5 border border-black text-center font-semibold align-top">{item.quantity}</td>
                <td className="p-1.5 border border-black text-right align-top">
                  {item.price ? formatIndianCurrency(item.price, false) : '-'}
                </td>
                <td className="p-1.5 border border-black text-right font-medium align-top">
                  {item.specialPrice ? formatIndianCurrency(item.specialPrice, false) : '-'}
                </td>
                {customCols.map(cc => (
                  <td key={cc.id} className="p-1.5 border border-black text-center align-top">
                    {item.customFields?.[cc.id] || ''}
                  </td>
                ))}
                <td className="p-1.5 border border-black text-right font-bold text-gray-950 align-top">
                  {item.amount ? formatIndianCurrency(item.amount, false) : formatIndianCurrency(item.quantity * item.specialPrice, false)}
                </td>
              </tr>
            ))}

            {/* Equipment Total Row */}
            <tr className="bg-gray-100 font-bold border border-black">
              <td colSpan={2} className="p-1.5 border border-black text-right uppercase">
                {gstMode === 'inclusive' ? 'Total (Incl. GST):' : gstMode === 'none' ? 'Total Equipment:' : 'Taxable Subtotal:'}
              </td>
              <td className="p-1.5 border border-black text-center">{totalQuantity}</td>
              <td colSpan={2 + customCols.length} className="p-1.5 border border-black"></td>
              <td className="p-1.5 border border-black text-right text-gray-950">
                {formatIndianCurrency(equipmentSubtotal, false)}
              </td>
            </tr>

            {gstMode === 'inclusive' && (
              <tr className="border border-black text-gray-800">
                <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                  Taxable Value (Excl. GST)
                </td>
                <td className="p-1.5 border border-black text-right font-semibold">
                  {formatIndianCurrency(taxableAmount, false)}
                </td>
              </tr>
            )}

            {gstMode === 'none' ? (
              <tr className="border border-black text-gray-800">
                <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                  Tax Treatment
                </td>
                <td className="p-1.5 border border-black text-right font-semibold">
                  Without GST (₹0.00)
                </td>
              </tr>
            ) : isInterState ? (
              <tr className="border border-black text-gray-900">
                <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                  {gstMode === 'inclusive' ? `Included IGST @ ${gstRate}%` : `Add: IGST @ ${gstRate}%`}
                </td>
                <td className="p-1.5 border border-black text-right font-semibold">
                  {formatIndianCurrency(totalIgst, false)}
                </td>
              </tr>
            ) : (
              <>
                <tr className="border border-black text-gray-900">
                  <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                    {gstMode === 'inclusive' ? `Included CGST @ ${gstRate / 2}%` : `Add: CGST @ ${gstRate / 2}%`}
                  </td>
                  <td className="p-1.5 border border-black text-right font-semibold">
                    {formatIndianCurrency(totalCgst, false)}
                  </td>
                </tr>
                <tr className="border border-black text-gray-900">
                  <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                    {gstMode === 'inclusive' ? `Included SGST @ ${gstRate / 2}%` : `Add: SGST @ ${gstRate / 2}%`}
                  </td>
                  <td className="p-1.5 border border-black text-right font-semibold">
                    {formatIndianCurrency(totalSgst, false)}
                  </td>
                </tr>
              </>
            )}

            {hasAdjustments && (
              <>
                {discountAmount !== 0 && (
                  <tr className="border border-black text-gray-900">
                    <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                      Less: Discount
                    </td>
                    <td className="p-1.5 border border-black text-right font-semibold">
                      -{formatIndianCurrency(discountAmount, false)}
                    </td>
                  </tr>
                )}
                {additionalCharges !== 0 && (
                  <tr className="border border-black text-gray-900">
                    <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                      Add: Additional Charges
                    </td>
                    <td className="p-1.5 border border-black text-right font-semibold">
                      {formatIndianCurrency(additionalCharges, false)}
                    </td>
                  </tr>
                )}
                {roundOff !== 0 && (
                  <tr className="border border-black text-gray-900">
                    <td colSpan={totalColSpan} className="p-1.5 border border-black text-right font-medium">
                      Round Off
                    </td>
                    <td className="p-1.5 border border-black text-right font-semibold">
                      {roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}
                    </td>
                  </tr>
                )}
              </>
            )}

            <tr className="bg-[#ffe699]/60 font-bold border border-black">
              <td colSpan={totalColSpan} className="p-1.5 border border-black text-right uppercase">
                Grand Total / Net Quoted Value:
              </td>
              <td className="p-1.5 border border-black text-right text-gray-950 font-extrabold">
                {formatIndianCurrency(totalAmount, true)}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="text-right text-[10px] italic text-gray-700 py-1 pr-1 font-medium">
          {gstMode === 'none'
            ? '(Quoted prices are Without GST — Tax Not Applicable)'
            : gstMode === 'exclusive'
            ? `(Quoted prices are Exclusive of GST; applicable GST @ ${gstRate}% added separately)`
            : `(Quoted prices for the above equipment are Inclusive of GST @ ${gstRate}%)`}
        </div>
      </div>

      {/* 6. Installation & Associated Works Table (Low Side - B) */}
      {data.installationItems.length > 0 && (
        <div className="mb-2">
          <table className="craft-border-table text-[11px]">
            <thead>
              <tr className="bg-[#ffe699] text-gray-950 font-bold">
                <th className="p-1.5 w-12 border border-black text-center">S. No</th>
                <th className="p-1.5 border border-black text-left">Installation & Associated Works (Low Side)</th>
                <th className="p-1.5 w-24 border border-black text-right">Rate</th>
                <th className="p-1.5 w-24 border border-black text-center">Unit</th>
                <th className="p-1.5 w-28 border border-black text-center">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {data.installationItems.map((item, idx) => (
                <tr key={item.id || idx}>
                  <td className="p-1.5 border border-black text-center font-medium align-top">{item.sNo || idx + 1}</td>
                  <td className="p-1.5 border border-black text-left font-medium text-gray-900 whitespace-pre-wrap break-words align-top">
                    {item.description}
                  </td>
                  <td className="p-1.5 border border-black text-right font-semibold align-top">
                    {typeof item.rate === 'number' ? formatIndianCurrency(item.rate, true) : item.rate}
                  </td>
                  <td className="p-1.5 border border-black text-center font-medium text-gray-800 align-top">{item.unit}</td>
                  <td className="p-1.5 border border-black text-center text-gray-700 align-top">{item.remarks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CustomSectionsRenderer sections={data.customSections} placement="after_table" />

      {/* 7. Stock availability & Company sign-off tag */}
      <div className="flex justify-between items-center py-1 font-bold text-[11px] mb-1">
        <div className="text-gray-900">{data.stockAvailability || 'Stock: As per availability'}</div>
        <div className="text-gray-950 uppercase">{data.authorizedSignatoryText || company.branding.authorizedSignatoryLabel}</div>
      </div>

      {/* 8. Bank Details Table with Official Stamp */}
      <div className="border border-black mb-2 avoid-break">
        <div className="bg-[#2f5597] text-white font-bold text-center py-1 text-xs uppercase tracking-wider">
          Bank Details For Payment
        </div>
        <div className="grid grid-cols-12 text-[11px] divide-x divide-black">
          <div className="col-span-8 p-0">
            <table className="w-full text-[11px]">
              <tbody>
                <tr className="border-b border-black">
                  <td className="p-1.5 w-36 font-semibold bg-gray-50 border-r border-black">Name of Beneficiary</td>
                  <td className="p-1.5 font-bold text-gray-950">{company.bankDetails.beneficiaryName}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-1.5 font-semibold bg-gray-50 border-r border-black">Name of Bank</td>
                  <td className="p-1.5 font-medium">{company.bankDetails.bankName}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-1.5 font-semibold bg-gray-50 border-r border-black">Account Type</td>
                  <td className="p-1.5 font-medium">{company.bankDetails.accountType}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-1.5 font-semibold bg-gray-50 border-r border-black">Account Number</td>
                  <td className="p-1.5 font-bold text-gray-950 tracking-wider">{company.bankDetails.accountNumber}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-1.5 font-semibold bg-gray-50 border-r border-black">IFSC Code</td>
                  <td className="p-1.5 font-bold text-gray-950 tracking-wider">{company.bankDetails.ifscCode}</td>
                </tr>
                <tr>
                  <td className="p-1.5 font-semibold bg-gray-50 border-r border-black">Branch Address</td>
                  <td className="p-1.5">{company.bankDetails.branchAddress}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="col-span-4 p-2 flex flex-col items-center justify-center bg-white text-center">
            {company.branding.showStamp && company.branding.stampImageUrl ? (
              <div className="flex flex-col items-center">
                <img
                  src={company.branding.stampImageUrl}
                  alt="Craft Comfort Official Stamp"
                  className="max-h-24 max-w-24 object-contain"
                />
                <span className="text-[9px] text-gray-700 font-semibold mt-1 uppercase">
                  {data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory'}
                </span>
              </div>
            ) : (
              <div className="h-24 w-24 border border-dashed border-gray-400 rounded flex items-center justify-center text-[10px] text-gray-400">
                Official Stamp
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 9. Bank Note */}
      {data.bankNote && (
        <p className="text-[10px] text-gray-700 italic mb-2">
          {data.bankNote}
        </p>
      )}

      {/* 10. Standard Bullet Terms */}
      <div className="bg-gray-50 border border-black p-2 mb-3 text-[10.5px] leading-relaxed avoid-break">
        <ul className="space-y-0.5 text-gray-900 font-medium">
          {data.standardTerms.map((term, i) => (
            <li key={i} className="flex items-start">
              <span className="text-[#1f4e78] font-bold mr-1.5">✓</span>
              <span className="whitespace-pre-wrap break-words">{term}</span>
            </li>
          ))}
        </ul>
      </div>

      <CustomSectionsRenderer sections={data.customSections} placement="before_signature" />

      {/* 11. Sign-off Footer */}
      <div className="flex justify-end items-end pt-2 text-[11px] avoid-break">
        <div className="text-center min-w-[200px]">
          <div className="h-8"></div>
          <div className="border-t border-black pt-1 font-bold text-gray-950 uppercase">
            {data.signatoryRoleLabel || company.signatureDetails || 'Authorized Signatory'}
          </div>
          <p className="text-[10px] text-gray-600">{company.name}</p>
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
