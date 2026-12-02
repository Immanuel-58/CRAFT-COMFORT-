import React from 'react';
import { AmcData } from '../../types/amc';
import { CompanyProfile } from '../../types/company';
import { calculateAmcTotals, formatIndianCurrency } from '../../utils/calculations';
import { CustomSectionsRenderer } from './CustomSectionsRenderer';

interface AmcDocumentProps {
  data: AmcData;
  company: CompanyProfile;
}

export const AmcDocument: React.FC<AmcDocumentProps> = ({ data, company }) => {
  const {
    gstMode,
    isInterState,
    subtotal,
    taxableAmount,
    gstRate,
    totalCgst,
    totalSgst,
    totalIgst,
    grandTotal,
  } = calculateAmcTotals(data);
  const companyDisplay = company.name || 'CRAFT COMFORT';
  const colLabels = data.tableConfig?.columnLabels || {};
  const colWidths = data.tableConfig?.columnWidths || {};
  const customCols = data.tableConfig?.customColumns || [];
  const totalColSpan = 5 + customCols.length;

  return (
    <div className="printable-document-container space-y-6">
      {/* ========================================================================= */}
      {/* PAGE 1: ANNUAL MAINTENANCE CONTRACT (AMC) OFFER */}
      {/* ========================================================================= */}
      <div className="a4-page a4-page-screen p-8 text-[12px] leading-relaxed font-sans text-black bg-white select-text">
        {/* Header with Mitsubishi branding & Date */}
        <div className="flex justify-between items-center border-b-2 border-[#1f4e78] pb-3 mb-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#1f4e78] uppercase">
              {data.documentTitle || 'Annual Maintenance Contract (AMC)'}
            </h1>
            <p className="text-[11px] font-semibold text-gray-700">
              {data.documentSubtitle || company.legalEntityName || 'CRAFT COMFORT HVAC Solutions'}
            </p>
          </div>
          {company.branding.showMitsubishiLogo && company.branding.mitsubishiLogoUrl && (
            <img
              src={company.branding.mitsubishiLogoUrl}
              alt="Mitsubishi Electric"
              className="h-10 object-contain"
            />
          )}
        </div>

        {/* Date, Reference & Customer Address */}
        <div className="flex justify-between items-start mb-4 gap-4">
          <div className="space-y-0.5 text-[11.5px] max-w-[68%] break-words">
            <p className="font-bold text-gray-950">To,</p>
            {data.customer.name ? (
              <p className="font-bold text-sm text-gray-950">{data.customer.name}</p>
            ) : (
              <p className="text-gray-400 italic text-sm">Customer / Organization Name</p>
            )}
            {data.customer.attention && (
              <p className="text-gray-900 font-medium">Attn: {data.customer.attention}</p>
            )}
            {data.customer.address && (
              <p className="text-gray-800 whitespace-pre-wrap">{data.customer.address}</p>
            )}
            {data.plantLocation && data.plantLocation !== data.customer.address && (
              <p className="text-gray-800">
                <span className="font-semibold">Plant Location:</span> {data.plantLocation}
              </p>
            )}
            {data.customer.phone && <p className="text-gray-900 font-medium">Ph: {data.customer.phone}</p>}
            {data.customer.gstin && <p className="font-bold text-gray-950">GSTIN: {data.customer.gstin}</p>}
          </div>
          <div className="text-right text-[11.5px] font-semibold text-gray-900 space-y-0.5 shrink-0">
            {data.amcNumber && (
              <p className="text-xs text-[#1f4e78] font-bold">Ref: {data.amcNumber}</p>
            )}
            <p>Date: <span className="font-bold text-gray-950">{data.date}</span></p>
          </div>
        </div>

        {/* Subject Header */}
        <div className="bg-gray-100 border-l-4 border-[#1f4e78] p-2.5 mb-4 avoid-break">
          <p className="font-bold text-gray-950 text-[12px] uppercase tracking-wide whitespace-pre-wrap">
            {data.subject?.startsWith('SUBJECT:') ? data.subject : `SUBJECT: ${data.subject}`}
          </p>
        </div>

        {/* Formal Letter Body */}
        <div className="mb-4 text-[11.5px] text-gray-900 space-y-2 text-justify">
          <p className="font-semibold">Dear Sir/Madam,</p>
          <p className="whitespace-pre-wrap leading-normal break-words">
            {data.preamble}
          </p>
        </div>

        <CustomSectionsRenderer sections={data.customSections} placement="before_table" />

        {/* AMC Pricing Table */}
        <div className="mb-4">
          <table className="craft-border-table text-[11px]">
            <thead>
              <tr className="bg-gray-200 text-gray-950 font-bold text-center">
                <th className="p-2 w-12 border border-black">S. No.</th>
                <th className="p-2 border border-black text-left">
                  {colLabels.description || 'Product Description (ODU/IDU)'}
                </th>
                <th
                  className="p-2 border border-black"
                  style={{ width: colWidths.typeOfContract ? `${colWidths.typeOfContract}px` : '105px' }}
                >
                  {colLabels.typeOfContract || 'Type of Contract'}
                </th>
                <th
                  className="p-2 border border-black text-right"
                  style={{ width: colWidths.pricePerUnit ? `${colWidths.pricePerUnit}px` : '96px' }}
                >
                  {colLabels.pricePerUnit || `Price (${data.pricingItems[0]?.unitLabel || 'Per HP'})`}
                </th>
                <th
                  className="p-2 border border-black text-center"
                  style={{ width: colWidths.quantity ? `${colWidths.quantity}px` : '72px' }}
                >
                  {colLabels.quantity || 'Quantity'}
                </th>
                {customCols.map(cc => (
                  <th
                    key={cc.id}
                    className="p-2 border border-black text-center"
                    style={{ width: cc.widthPx ? `${cc.widthPx}px` : undefined }}
                  >
                    {cc.label}
                  </th>
                ))}
                <th
                  className="p-2 border border-black text-right"
                  style={{ width: colWidths.amount ? `${colWidths.amount}px` : '112px' }}
                >
                  {colLabels.amount || 'Amount (₹)'}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.pricingItems.map((item, idx) => (
                <tr key={item.id || idx}>
                  <td className="p-2 border border-black text-center font-medium align-top">{item.sNo || idx + 1}</td>
                  <td className="p-2 border border-black text-left font-semibold text-gray-950 whitespace-pre-wrap break-words align-top">
                    {item.description || <span className="text-gray-400 italic">System / HP Capacity</span>}
                    {(item.modelNumber || item.hpCapacity) && (
                      <div className="text-[10px] font-normal text-gray-700 mt-0.5">
                        {item.modelNumber ? `Model: ${item.modelNumber}` : ''}
                        {item.modelNumber && item.hpCapacity ? ' · ' : ''}
                        {item.hpCapacity ? `Capacity: ${item.hpCapacity}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="p-2 border border-black text-center font-bold text-gray-800 align-top">{item.typeOfContract}</td>
                  <td className="p-2 border border-black text-right align-top">{formatIndianCurrency(item.pricePerUnit, false)}</td>
                  <td className="p-2 border border-black text-center font-semibold align-top">{item.quantity}</td>
                  {customCols.map(cc => (
                    <td key={cc.id} className="p-2 border border-black text-center align-top">
                      {item.customFields?.[cc.id] || ''}
                    </td>
                  ))}
                  <td className="p-2 border border-black text-right font-bold text-gray-950 align-top">
                    {formatIndianCurrency(item.amount || item.quantity * item.pricePerUnit, false)}
                  </td>
                </tr>
              ))}

              {/* Subtotal / Taxable Value */}
              <tr className="border-t-2 border-black font-bold">
                <td colSpan={totalColSpan} className="p-2 border border-black text-right uppercase bg-gray-50">
                  {gstMode === 'inclusive' ? 'Subtotal (Inclusive of GST):' : gstMode === 'none' ? 'Total Amount:' : 'Taxable Amount:'}
                </td>
                <td className="p-2 border border-black text-right bg-gray-50 text-gray-950 font-bold">
                  {formatIndianCurrency(subtotal, false)}
                </td>
              </tr>

              {gstMode === 'inclusive' && (
                <tr className="font-semibold text-gray-800">
                  <td colSpan={totalColSpan} className="p-2 border border-black text-right">
                    Taxable Value (Excl. GST):
                  </td>
                  <td className="p-2 border border-black text-right">
                    {formatIndianCurrency(taxableAmount, false)}
                  </td>
                </tr>
              )}

              {gstMode === 'none' ? (
                <tr className="font-semibold text-gray-800">
                  <td colSpan={totalColSpan} className="p-2 border border-black text-right">
                    Tax Treatment:
                  </td>
                  <td className="p-2 border border-black text-right">Without GST (₹0.00)</td>
                </tr>
              ) : isInterState ? (
                <tr className="font-semibold">
                  <td colSpan={totalColSpan} className="p-2 border border-black text-right text-gray-800">
                    {gstMode === 'inclusive' ? `Included IGST @ ${gstRate}%:` : `IGST @ ${gstRate}%:`}
                  </td>
                  <td className="p-2 border border-black text-right text-gray-900">
                    {formatIndianCurrency(totalIgst, false)}
                  </td>
                </tr>
              ) : (
                <>
                  <tr className="font-semibold">
                    <td colSpan={totalColSpan} className="p-2 border border-black text-right text-gray-800">
                      {gstMode === 'inclusive' ? `Included CGST @ ${gstRate / 2}%:` : `CGST @ ${gstRate / 2}%:`}
                    </td>
                    <td className="p-2 border border-black text-right text-gray-900">
                      {formatIndianCurrency(totalCgst, false)}
                    </td>
                  </tr>
                  <tr className="font-semibold">
                    <td colSpan={totalColSpan} className="p-2 border border-black text-right text-gray-800">
                      {gstMode === 'inclusive' ? `Included SGST @ ${gstRate / 2}%:` : `SGST @ ${gstRate / 2}%:`}
                    </td>
                    <td className="p-2 border border-black text-right text-gray-900">
                      {formatIndianCurrency(totalSgst, false)}
                    </td>
                  </tr>
                </>
              )}

              {/* Grand Total Row */}
              <tr className="bg-gray-200 border-2 border-black font-bold text-sm">
                <td colSpan={totalColSpan} className="p-2.5 border border-black text-right uppercase tracking-wider text-black">
                  Grand Total:
                </td>
                <td className="p-2.5 border border-black text-right text-black font-extrabold text-[13px]">
                  {formatIndianCurrency(grandTotal, true)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <CustomSectionsRenderer sections={data.customSections} placement="after_table" />

        {/* Commercial Payment Terms */}
        <div className="bg-blue-50/60 border border-blue-900/40 p-3 mb-4 rounded-sm text-[11px] avoid-break">
          <p className="font-bold text-[#1f4e78] uppercase mb-1">Payment Terms:</p>
          <p className="text-gray-900 leading-snug whitespace-pre-wrap break-words">
            {data.paymentTerms}
          </p>
        </div>

        {/* Mandatory Pre-Inspection Note */}
        <div className="border border-amber-600/50 bg-amber-50/50 p-2.5 mb-6 text-[10.5px] leading-relaxed avoid-break">
          <p className="font-bold text-amber-900 mb-0.5">Please Note:</p>
          <p className="text-gray-900 whitespace-pre-wrap break-words">
            {data.inspectionNote}
          </p>
        </div>

        <CustomSectionsRenderer sections={data.customSections} placement="before_signature" />

        {/* Offer Page Sign-off */}
        <div className="flex justify-end items-end pt-4 border-t border-gray-300 avoid-break">
          <div className="text-center min-w-[210px]">
            <p className="font-bold text-gray-950 text-[11.5px] uppercase">
              {data.authorizedSignatoryText || `For ${company.legalEntityName || companyDisplay}`}
            </p>
            <div className="h-20 flex items-center justify-center my-1">
              {company.branding.showStamp && company.branding.stampImageUrl && (
                <img
                  src={company.branding.stampImageUrl}
                  alt="Craft Comfort Authorized Stamp"
                  className="max-h-20 max-w-24 object-contain"
                />
              )}
            </div>
            <p className="border-t border-black pt-1 font-bold text-[10.5px] uppercase">
              {data.signatoryRoleLabel || '(Authorized Signatory)'}
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* PAGE 2+: AMC AGREEMENT CONTRACT & TERMS */}
      {/* ========================================================================= */}
      <div className="a4-page a4-page-screen page-break p-8 text-[11px] leading-normal font-sans text-black bg-white select-text">
        {/* Agreement Title */}
        <div className="text-center pb-2 mb-3 border-b-2 border-black">
          <h2 className="text-base font-bold uppercase tracking-wider text-black">
            {data.agreementTitle || 'Annual Maintenance Contract'}
          </h2>
          <p className="text-[10.5px] font-medium text-gray-600 mt-0.5">
            {data.agreementSubtitle || 'Maintenance Service Agreement & Standard Terms & Conditions'}
          </p>
        </div>

        {/* Agreement Preamble */}
        <div className="mb-3 text-[11px] leading-relaxed text-gray-900">
          <p className="mb-2">
            This Maintenance Contract Agreement is made as on <span className="font-bold">{data.agreementDate || data.date}</span>, between{' '}
            <span className="font-bold text-gray-950">{data.customer.name || '[Customer Name]'}</span> and{' '}
            <span className="font-bold text-gray-950">M/s {companyDisplay}</span> under the below Terms & Conditions:
          </p>
          <p className="mb-1">
            The term of this Agreement shall be <span className="font-bold">Effective from {data.effectiveFrom} to {data.validTill}</span> {data.validityPeriodText}
          </p>
          <p className="text-gray-800 italic">
            Any renewal terms shall be mutually agreed to by the parties in writing before {data.renewalNoticeDays || 30} days of expiry of contract.
          </p>
        </div>

        {/* Clauses 1 & 2 */}
        <div className="border border-black p-2.5 mb-3 bg-gray-50/50 space-y-1.5 text-[11px] avoid-break">
          <p>
            <span className="font-bold text-gray-950">1. Maintenance Schedule: </span>
            <span>{data.serviceFrequencyText}</span>
          </p>
          <p>
            <span className="font-bold text-gray-950">2. Business Hours: </span>
            <span>{data.businessHoursText}</span>
          </p>
        </div>

        {/* Clause 3: Scope of Work */}
        <div className="mb-3">
          <h3 className="font-bold text-[11.5px] uppercase text-gray-950 bg-gray-100 p-1 border-l-4 border-black mb-1">
            3. Scope of Work:
          </h3>
          <ul className="list-disc pl-5 space-y-1 text-gray-900 text-justify">
            {data.scopeOfWork.map((clause, i) => (
              <li key={i} className="whitespace-pre-wrap break-words">{clause}</li>
            ))}
          </ul>
        </div>

        {/* Clause 4: Exclusions */}
        <div className="mb-3">
          <h3 className="font-bold text-[11.5px] uppercase text-gray-950 bg-gray-100 p-1 border-l-4 border-black mb-1">
            4. Exclusions:
          </h3>
          <ul className="list-disc pl-5 space-y-1 text-gray-900 text-justify">
            {data.exclusions.map((clause, i) => (
              <li key={i} className="whitespace-pre-wrap break-words">{clause}</li>
            ))}
          </ul>
        </div>

        {/* Clause 5: Abnormal Usage / Misuse */}
        <div className="mb-3">
          <h3 className="font-bold text-[11.5px] uppercase text-gray-950 bg-gray-100 p-1 border-l-4 border-black mb-1">
            5. Abnormal Usage / Misuse / Unauthorized attendance:
          </h3>
          <ul className="list-disc pl-5 space-y-1 text-gray-900 text-justify">
            {data.abnormalUsageTerms.map((clause, i) => (
              <li key={i} className="whitespace-pre-wrap break-words">{clause}</li>
            ))}
          </ul>
        </div>

        {/* Clause 6: Limitation of Liability */}
        <div className="mb-3">
          <h3 className="font-bold text-[11.5px] uppercase text-gray-950 bg-gray-100 p-1 border-l-4 border-black mb-1">
            6. Limitation of Liability:
          </h3>
          <ul className="list-disc pl-5 space-y-1 text-gray-900 text-justify">
            {data.limitationOfLiabilityTerms.map((clause, i) => (
              <li key={i} className="whitespace-pre-wrap break-words">{clause}</li>
            ))}
          </ul>
        </div>

        {/* Clauses 7, 8, 9, 10 */}
        <div className="space-y-2 mb-4 text-[11px] text-justify text-gray-900">
          <p className="whitespace-pre-wrap break-words">
            <span className="font-bold text-gray-950">7. Termination for Breach: </span>
            {data.terminationClause}
          </p>
          <p className="whitespace-pre-wrap break-words">
            <span className="font-bold text-gray-950">8. ARBITRATION: </span>
            {data.arbitrationClause} The venue of Arbitration shall be <span className="font-bold">{data.arbitrationVenue}</span>.
          </p>
          <p className="whitespace-pre-wrap break-words">
            <span className="font-bold text-gray-950">9. Terms of Payment: </span>
            {data.termsOfPaymentClause}
          </p>
          <p className="font-semibold text-gray-950">
            Contract Price: The Total Contract value covering the Refrigeration equipment is {formatIndianCurrency(grandTotal, true)}/- per annum ({gstMode === 'none' ? 'without GST' : `inclusive of GST @ ${gstRate}%`}).
          </p>
          <p>
            <span className="font-bold text-gray-950">10. Validity: </span>
            The Agreement is valid for one year from the date of this Contract.
          </p>
        </div>

        {/* Dual Signatures Section */}
        <div className="border border-black p-3 bg-white mt-4 avoid-break">
          <div className="grid grid-cols-2 gap-8 text-[11px]">
            {/* Craft Comfort Signatory */}
            <div className="text-center flex flex-col justify-between min-h-32">
              <p className="font-bold text-gray-950 uppercase">
                {data.authorizedSignatoryText || `For ${companyDisplay}`}
              </p>
              <div className="flex justify-center items-center h-20 my-1">
                {company.branding.showStamp && company.branding.stampImageUrl ? (
                  <img
                    src={company.branding.stampImageUrl}
                    alt="Company Official Stamp"
                    className="max-h-20 max-w-24 object-contain"
                  />
                ) : (
                  <div className="w-16 h-16 border border-dashed border-gray-300 rounded flex items-center justify-center text-[9px] text-gray-400">
                    Seal
                  </div>
                )}
              </div>
              <div className="border-t border-black pt-1">
                <p className="font-bold text-gray-950 uppercase text-[10.5px]">
                  {data.signatoryRoleLabel || '(Authorized Signatory)'}
                </p>
              </div>
            </div>

            {/* Customer Signatory */}
            <div className="text-center flex flex-col justify-between min-h-32 border-l border-black pl-8">
              <div>
                <p className="font-bold text-gray-950 uppercase">
                  {data.customerSignatoryLabel || 'On behalf of Customer'}
                </p>
                {data.customer.name && (
                  <p className="text-[10px] font-semibold text-gray-700 mt-0.5 break-words">
                    {data.customer.name}
                  </p>
                )}
              </div>
              <div className="flex justify-center items-center h-20 my-1">
                <div className="w-20 h-16 border border-dashed border-gray-300 rounded flex items-center justify-center text-[9px] text-gray-400">
                  Customer Seal
                </div>
              </div>
              <div className="border-t border-black pt-1">
                <p className="font-bold text-gray-950 uppercase text-[10.5px]">(Authorized Signatory)</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
