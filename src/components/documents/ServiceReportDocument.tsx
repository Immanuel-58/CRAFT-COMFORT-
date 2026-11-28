import React from 'react';
import type { ServiceTicket } from '../../types/service';
import type { CompanyProfile } from '../../types/company';

interface ServiceReportDocumentProps {
  ticket: ServiceTicket;
  company: CompanyProfile;
}

export const ServiceReportDocument: React.FC<ServiceReportDocumentProps> = ({
  ticket,
  company,
}) => {
  return (
    <div className="a4-page a4-page-screen p-8 text-[12px] leading-snug font-sans text-black bg-white select-text">
      {/* Header */}
      <div className="flex justify-between items-start border-b-2 border-[#1f4e78] pb-2.5 mb-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f4e78] uppercase">
            HVAC Service &amp; Field Work Report
          </h1>
          <p className="text-[11px] font-medium text-gray-700 mt-0.5">
            {company.legalEntityName || company.name} · {company.phone}
          </p>
          <p className="text-[10.5px] text-gray-600">{company.address}</p>
        </div>
        {company.branding.showMitsubishiLogo && company.branding.mitsubishiLogoUrl && (
          <img
            src={company.branding.mitsubishiLogoUrl}
            alt="Brand Logo"
            className="h-11 object-contain"
          />
        )}
      </div>

      {/* Ticket Summary Grid */}
      <table className="craft-border-table mb-4 text-[11px]">
        <tbody>
          <tr>
            <td className="p-2 font-bold bg-gray-100 border border-black w-32">Ticket / SR No:</td>
            <td className="p-2 font-bold border border-black text-[#1f4e78]">{ticket.ticketNumber}</td>
            <td className="p-2 font-bold bg-gray-100 border border-black w-32">Complaint Date:</td>
            <td className="p-2 border border-black">{ticket.complaintDate}</td>
          </tr>
          <tr>
            <td className="p-2 font-bold bg-gray-100 border border-black">Customer:</td>
            <td className="p-2 font-bold border border-black">{ticket.customerName}</td>
            <td className="p-2 font-bold bg-gray-100 border border-black">Priority / Status:</td>
            <td className="p-2 border border-black font-semibold">
              {ticket.priority} / {ticket.status}
            </td>
          </tr>
          <tr>
            <td className="p-2 font-bold bg-gray-100 border border-black">Equipment / Unit:</td>
            <td className="p-2 border border-black">{ticket.equipment || '-'}</td>
            <td className="p-2 font-bold bg-gray-100 border border-black">Assigned Engineer:</td>
            <td className="p-2 border border-black font-semibold">
              {ticket.assignedEngineer || 'Unassigned'}
            </td>
          </tr>
          <tr>
            <td className="p-2 font-bold bg-gray-100 border border-black">Site Address:</td>
            <td colSpan={3} className="p-2 border border-black">
              {ticket.siteAddress || '-'}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Structured Sections */}
      <div className="space-y-3 mb-5">
        <div className="border border-black avoid-break">
          <div className="bg-[#1f4e78] text-white font-bold px-3 py-1 text-[11px] uppercase">
            1. Reported Issue / Complaint Description
          </div>
          <div className="p-3 min-h-[56px] whitespace-pre-line text-gray-900">
            {ticket.complaintDescription || '-'}
          </div>
        </div>

        <div className="border border-black avoid-break">
          <div className="bg-gray-100 font-bold px-3 py-1 text-[11px] uppercase border-b border-black">
            2. Engineer Diagnosis &amp; Inspection Findings
          </div>
          <div className="p-3 min-h-[58px] whitespace-pre-line text-gray-900">
            {ticket.diagnosis || 'Pending technical diagnosis.'}
          </div>
        </div>

        <div className="border border-black avoid-break">
          <div className="bg-gray-100 font-bold px-3 py-1 text-[11px] uppercase border-b border-black">
            3. Corrective Action / Work Performed
          </div>
          <div className="p-3 min-h-[68px] whitespace-pre-line text-gray-900">
            {ticket.workPerformed || 'Work details to be updated.'}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 avoid-break">
          <div className="border border-black">
            <div className="bg-gray-100 font-bold px-3 py-1 text-[11px] uppercase border-b border-black">
              4. Materials / Spares Consumed
            </div>
            <div className="p-3 min-h-[60px] whitespace-pre-line text-gray-900">
              {ticket.materialsUsed || 'None'}
            </div>
          </div>
          <div className="border border-black">
            <div className="bg-gray-100 font-bold px-3 py-1 text-[11px] uppercase border-b border-black">
              5. Recommendations / Remarks
            </div>
            <div className="p-3 min-h-[60px] whitespace-pre-line text-gray-900">
              {ticket.recommendations || 'None'}
            </div>
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="border border-black grid grid-cols-12 divide-x divide-black avoid-break mt-6">
        <div className="col-span-5 p-3 flex flex-col justify-between min-h-[110px]">
          <div className="font-bold text-[11px] uppercase">Service Engineer / Technician</div>
          <div className="text-[11px] text-gray-700 mt-4">
            {ticket.technicianSignature || ticket.assignedEngineer || ''}
          </div>
          <div className="border-t border-black pt-1 text-[10px] font-semibold">
            Technician Signature &amp; Date
          </div>
        </div>

        <div className="col-span-4 p-3 flex flex-col justify-between min-h-[110px]">
          <div className="font-bold text-[11px] uppercase">Customer Acknowledgement</div>
          <div className="text-[11px] text-gray-700 mt-4">
            {ticket.customerAcknowledgement || ''}
          </div>
          <div className="border-t border-black pt-1 text-[10px] font-semibold">
            Client Signature &amp; Stamp
          </div>
        </div>

        <div className="col-span-3 p-2 flex flex-col items-center justify-center bg-white">
          {company.branding.showStamp && company.branding.stampImageUrl ? (
            <img
              src={company.branding.stampImageUrl}
              alt="Company Seal"
              className="w-20 h-20 object-contain"
            />
          ) : (
            <div className="text-[10px] text-gray-400">Official Stamp</div>
          )}
        </div>
      </div>

      {company.documentFooter && (
        <div className="mt-3 pt-1.5 border-t border-gray-300 text-center text-[9.5px] text-gray-600">
          {company.documentFooter}
        </div>
      )}
    </div>
  );
};
