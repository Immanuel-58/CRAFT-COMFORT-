import React from 'react';
import { QuotationData } from '../../types/quotation';
import { CompanyProfile } from '../../types/company';
import { calculateQuotationTotals, formatIndianCurrency } from '../../utils/calculations';

interface QuotationDocumentProps {
  data: QuotationData;
  company: CompanyProfile;
}

export const QuotationDocument: React.FC<QuotationDocumentProps> = ({ data, company }) => {
  const {
    totalQuantity,
    equipmentSubtotal,
    discountAmount,
    additionalCharges,
    roundOff,
    totalAmount,
  } = calculateQuotationTotals(data);
  const hasAdjustments = discountAmount !== 0 || additionalCharges !== 0 || roundOff !== 0;

  return (
    <div className="a4-page a4-page-screen p-8 text-[12px] leading-tight font-sans text-black bg-white select-text">
      {/* 1. Header Area with Quotation Title & Mitsubishi Electric Branding */}
      <div className="flex justify-between items-start border-b-2 border-[#1f4e78] pb-2 mb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f4e78] uppercase">
            Quotation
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
              {data.customer.address && (
                <div className="text-gray-800 whitespace-pre-line mt-0.5">{data.customer.address}</div>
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
                    <td className="p-1.5 font-medium">{data.paymentTerms}</td>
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
        <p className="whitespace-pre-line text-justify text-gray-800">
          {(data.introText ||
            'We are pleased to submit our quotation for your review and consideration. We look forward to the opportunity of working with you and delivering reliable, high-quality HVAC solutions tailored to your requirements.'
          ).replace(/^dear\s+sir,?\s*/i, '')}
        </p>
      </div>

      {/* 5. Equipment Table (A) */}
      <div className="mb-1">
        <table className="craft-border-table text-[11px]">
          <thead>
            <tr className="bg-[#ffe699] text-gray-950 font-bold text-center">
              <th className="p-1.5 w-12 border border-black">S. No</th>
              <th className="p-1.5 border border-black text-left">Description of Equipment (A)</th>
              <th className="p-1.5 w-14 border border-black text-center">Qty</th>
              <th className="p-1.5 w-24 border border-black text-right">Price</th>
              <th className="p-1.5 w-24 border border-black text-right">Spl. Price</th>
              <th className="p-1.5 w-28 border border-black text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {data.equipmentItems.map((item, idx) => (
              <tr key={item.id || idx} className="hover:bg-gray-50">
                <td className="p-1.5 border border-black text-center font-medium">{item.sNo || idx + 1}</td>
                <td className="p-1.5 border border-black text-left font-medium text-gray-900">
                  {item.description || <span className="text-gray-400 italic">Item description</span>}
                </td>
                <td className="p-1.5 border border-black text-center font-semibold">{item.quantity}</td>
                <td className="p-1.5 border border-black text-right">
                  {item.price ? formatIndianCurrency(item.price, false) : '-'}
                </td>
                <td className="p-1.5 border border-black text-right font-medium">
                  {item.specialPrice ? formatIndianCurrency(item.specialPrice, false) : '-'}
                </td>
                <td className="p-1.5 border border-black text-right font-bold text-gray-950">
                  {item.amount ? formatIndianCurrency(item.amount, false) : formatIndianCurrency(item.quantity * item.specialPrice, false)}
                </td>
              </tr>
            ))}
            {/* Equipment Total Row */}
            <tr className="bg-gray-100 font-bold border border-black">
              <td colSpan={2} className="p-1.5 border border-black text-right uppercase">
                Total Equipment:
              </td>
              <td className="p-1.5 border border-black text-center">{totalQuantity}</td>
              <td colSpan={2} className="p-1.5 border border-black"></td>
              <td className="p-1.5 border border-black text-right text-gray-950">
                {formatIndianCurrency(equipmentSubtotal, false)}
              </td>
            </tr>
            {hasAdjustments && (
              <>
                {discountAmount !== 0 && (
                  <tr className="border border-black text-gray-900">
                    <td colSpan={5} className="p-1.5 border border-black text-right font-medium">
                      Less: Discount
                    </td>
                    <td className="p-1.5 border border-black text-right font-semibold">
                      -{formatIndianCurrency(discountAmount, false)}
                    </td>
                  </tr>
                )}
                {additionalCharges !== 0 && (
                  <tr className="border border-black text-gray-900">
                    <td colSpan={5} className="p-1.5 border border-black text-right font-medium">
                      Add: Additional Charges
                    </td>
                    <td className="p-1.5 border border-black text-right font-semibold">
                      {formatIndianCurrency(additionalCharges, false)}
                    </td>
                  </tr>
                )}
                {roundOff !== 0 && (
                  <tr className="border border-black text-gray-900">
                    <td colSpan={5} className="p-1.5 border border-black text-right font-medium">
                      Round Off
                    </td>
                    <td className="p-1.5 border border-black text-right font-semibold">
                      {roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}
                    </td>
                  </tr>
                )}
                <tr className="bg-[#ffe699]/60 font-bold border border-black">
                  <td colSpan={5} className="p-1.5 border border-black text-right uppercase">
                    Net Quoted Value:
                  </td>
                  <td className="p-1.5 border border-black text-right text-gray-950 font-extrabold">
                    {formatIndianCurrency(totalAmount, false)}
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>
        <div className="text-right text-[10px] italic text-gray-700 py-1 pr-1 font-medium">
          (The quoted prices for the above equipment are inclusive of GST @ {data.gstInclusiveRate || 18}%)
        </div>
      </div>

      {/* 6. Installation & Associated Works Table (Low Side - B) */}
      <div className="mb-2 avoid-break">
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
                <td className="p-1.5 border border-black text-center font-medium">{item.sNo || idx + 1}</td>
                <td className="p-1.5 border border-black text-left font-medium text-gray-900">{item.description}</td>
                <td className="p-1.5 border border-black text-right font-semibold">
                  {typeof item.rate === 'number' ? formatIndianCurrency(item.rate, true) : item.rate}
                </td>
                <td className="p-1.5 border border-black text-center font-medium text-gray-800">{item.unit}</td>
                <td className="p-1.5 border border-black text-center text-gray-700">{item.remarks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
          {/* Bank fields */}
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

          {/* Official Stamp & Sign Area */}
          <div className="col-span-4 p-2 flex flex-col items-center justify-center bg-white relative">
            {company.branding.showStamp && company.branding.stampImageUrl ? (
              <div className="flex flex-col items-center">
                <img
                  src={company.branding.stampImageUrl}
                  alt="Craft Comfort Official Stamp"
                  className="w-24 h-24 object-contain"
                />
                <span className="text-[9px] text-gray-600 font-semibold mt-1">Authorized Seal</span>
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
              <span>{term}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* 11. Sign-off Footer */}
      <div className="flex justify-between items-end pt-2 text-[11px] avoid-break">
        <div>
          <p className="text-gray-600 text-[10px]">Prepared by {company.name || 'Craft Comfort'} HVAC Team</p>
        </div>
        <div className="text-right">
          <div className="h-10"></div>
          <div className="border-t border-black pt-1 font-bold text-gray-950 uppercase">
            {company.signatureDetails || 'Authorized Signatory'}
          </div>
          <p className="text-[10px] text-gray-600">{company.name}</p>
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
