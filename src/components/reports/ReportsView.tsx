import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  FileDown,
  FileSpreadsheet,
  Filter,
  Loader2,
} from 'lucide-react';
import { api } from '../../services/api';
import type { BusinessReportData } from '../../types/operations';
import type { Customer } from '../../types/customer';
import type { CompanyProfile } from '../../types/company';
import { formatIndianCurrency } from '../../utils/calculations';
import { exportBusinessReportToExcel } from '../../utils/excelExport';
import { exportReactElementToPdf } from '../../utils/pdfExport';

interface ReportsViewProps {
  customers: Customer[];
  company: CompanyProfile;
}

const PrintableReportSummary: React.FC<{
  report: BusinessReportData;
  company: CompanyProfile;
  filters: { financialYear: string; dateFrom: string; dateTo: string; customerLabel: string };
}> = ({ report, company, filters }) => (
  <div className="a4-page p-8 text-[11px] bg-white text-black font-sans space-y-5">
    <div className="border-b-2 border-[#1f4e78] pb-2 flex justify-between items-start">
      <div>
        <h1 className="text-xl font-bold text-[#1f4e78] uppercase">
          Business &amp; Financial Reports Summary
        </h1>
        <p className="text-[10.5px] text-gray-700">
          {company.legalEntityName} · GSTIN: {company.gstin}
        </p>
        <p className="text-[10px] text-gray-500 mt-0.5">
          FY: {filters.financialYear} | Date: {filters.dateFrom || 'Any'} to{' '}
          {filters.dateTo || 'Any'} | Customer: {filters.customerLabel}
        </p>
      </div>
      <div className="text-right text-[10px] text-gray-500">
        Generated: {new Date().toLocaleDateString()}
      </div>
    </div>

    <div className="avoid-break">
      <h2 className="font-bold text-xs uppercase bg-gray-100 p-1.5 border border-black">
        1. GST Summary &amp; AMC Revenue
      </h2>
      <table className="craft-border-table text-[10.5px]">
        <tbody>
          <tr>
            <td className="p-1.5 border border-black font-semibold">Taxable Invoice Value</td>
            <td className="p-1.5 border border-black text-right">{formatIndianCurrency(report.gstSummary.totalTaxable)}</td>
            <td className="p-1.5 border border-black font-semibold">CGST + SGST</td>
            <td className="p-1.5 border border-black text-right">
              {formatIndianCurrency(report.gstSummary.totalCgst + report.gstSummary.totalSgst)}
            </td>
          </tr>
          <tr>
            <td className="p-1.5 border border-black font-semibold">IGST</td>
            <td className="p-1.5 border border-black text-right">{formatIndianCurrency(report.gstSummary.totalIgst)}</td>
            <td className="p-1.5 border border-black font-semibold">Total GST</td>
            <td className="p-1.5 border border-black text-right font-bold">{formatIndianCurrency(report.gstSummary.totalGst)}</td>
          </tr>
          <tr>
            <td className="p-1.5 border border-black font-semibold">AMC Active / Total</td>
            <td className="p-1.5 border border-black text-right">
              {report.amcRevenue.activeContracts} / {report.amcRevenue.totalContracts}
            </td>
            <td className="p-1.5 border border-black font-semibold">AMC Contract Value</td>
            <td className="p-1.5 border border-black text-right font-bold">
              {formatIndianCurrency(report.amcRevenue.totalAmcValue)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div className="avoid-break">
      <h2 className="font-bold text-xs uppercase bg-gray-100 p-1.5 border border-black">
        2. Customer-wise Sales &amp; Receivables
      </h2>
      <table className="craft-border-table text-[10px]">
        <thead>
          <tr className="bg-gray-50 font-bold">
            <th className="p-1.5 border border-black text-left">Customer</th>
            <th className="p-1.5 border border-black text-center">Quotes</th>
            <th className="p-1.5 border border-black text-center">Invoices</th>
            <th className="p-1.5 border border-black text-right">Invoiced</th>
            <th className="p-1.5 border border-black text-right">Collected</th>
            <th className="p-1.5 border border-black text-right">Outstanding</th>
          </tr>
        </thead>
        <tbody>
          {report.customerSales.map((c, idx) => (
            <tr key={idx}>
              <td className="p-1.5 border border-black font-semibold">{c.customerName}</td>
              <td className="p-1.5 border border-black text-center">{c.quotationCount}</td>
              <td className="p-1.5 border border-black text-center">{c.invoiceCount}</td>
              <td className="p-1.5 border border-black text-right">{formatIndianCurrency(c.totalInvoiced)}</td>
              <td className="p-1.5 border border-black text-right">{formatIndianCurrency(c.paymentsReceived)}</td>
              <td className="p-1.5 border border-black text-right font-bold">{formatIndianCurrency(c.outstandingAmount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <div className="avoid-break">
      <h2 className="font-bold text-xs uppercase bg-gray-100 p-1.5 border border-black">
        3. Outstanding Payments &amp; Service Summary
      </h2>
      <table className="craft-border-table text-[10px]">
        <thead>
          <tr className="bg-gray-50 font-bold">
            <th className="p-1.5 border border-black text-left">Invoice No</th>
            <th className="p-1.5 border border-black text-left">Customer</th>
            <th className="p-1.5 border border-black text-center">Due Date</th>
            <th className="p-1.5 border border-black text-right">Balance Due</th>
            <th className="p-1.5 border border-black text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {report.outstandingPayments.length === 0 ? (
            <tr>
              <td colSpan={5} className="p-2 text-center border border-black text-gray-500">
                No outstanding receivables in the selected filter range.
              </td>
            </tr>
          ) : (
            report.outstandingPayments.map(o => (
              <tr key={o.id}>
                <td className="p-1.5 border border-black font-bold">{o.invoiceNumber}</td>
                <td className="p-1.5 border border-black">{o.customerName}</td>
                <td className="p-1.5 border border-black text-center">{o.dueDate}</td>
                <td className="p-1.5 border border-black text-right font-bold">{formatIndianCurrency(o.outstandingBalance)}</td>
                <td className="p-1.5 border border-black text-center">{o.paymentStatus}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </div>
);

export const ReportsView: React.FC<ReportsViewProps> = ({ customers, company }) => {
  const [financialYear, setFinancialYear] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [report, setReport] = useState<BusinessReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadReports = async () => {
    setLoading(true);
    try {
      const data = await api.getBusinessReports({
        financialYear,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        customerId: customerId || undefined,
      });
      setReport(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [financialYear, dateFrom, dateTo, customerId]);

  const customerLabel =
    customers.find(c => c.id === customerId)?.name || 'All Customers';

  const handleExportExcel = async () => {
    if (!report) return;
    setExporting(true);
    try {
      await exportBusinessReportToExcel(
        report,
        { financialYear, dateFrom, dateTo, customerLabel },
        company
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!report) return;
    setExporting(true);
    try {
      await exportReactElementToPdf(
        React.createElement(PrintableReportSummary, {
          report,
          company,
          filters: { financialYear, dateFrom, dateTo, customerLabel },
        }),
        `CC-BUSINESS-REPORT-${new Date().toISOString().slice(0, 10)}.pdf`,
        `${company.name} | Business Report`
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* Filter Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-600" />
              Enterprise Business &amp; GST Financial Reports
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              All 9 operational, sales, GST, AMC, service &amp; inventory valuation reports backed by live SQLite data
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={financialYear}
              onChange={e => setFinancialYear(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="all">All Financial Years</option>
              <option value="25-26">FY 2025-26</option>
              <option value="26-27">FY 2026-27</option>
              <option value="27-28">FY 2027-28</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              title="Date From"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              title="Date To"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />

            <select
              value={customerId}
              onChange={e => setCustomerId(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white max-w-[200px]"
            >
              <option value="">All Customers</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            <button
              type="button"
              disabled={exporting || !report}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
              PDF
            </button>

            <button
              type="button"
              disabled={exporting || !report}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-semibold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel (.xlsx)
            </button>
          </div>
        </div>

        {loading || !report ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
            Computing live business reports...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* 5. GST Summary Report */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-bold text-slate-900">5. GST Tax Liability Summary</h2>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10.5px] text-slate-500 block">Taxable</span>
                  <strong className="text-slate-900">{formatIndianCurrency(report.gstSummary.totalTaxable)}</strong>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10.5px] text-slate-500 block">CGST</span>
                  <strong>{formatIndianCurrency(report.gstSummary.totalCgst)}</strong>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10.5px] text-slate-500 block">SGST</span>
                  <strong>{formatIndianCurrency(report.gstSummary.totalSgst)}</strong>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10.5px] text-slate-500 block">IGST</span>
                  <strong>{formatIndianCurrency(report.gstSummary.totalIgst)}</strong>
                </div>
                <div className="p-2.5 bg-blue-50 rounded-lg border border-blue-200">
                  <span className="text-[10.5px] text-blue-700 block font-semibold">Total GST</span>
                  <strong className="text-blue-900">{formatIndianCurrency(report.gstSummary.totalGst)}</strong>
                </div>
              </div>
            </div>

            {/* 6 & 8. AMC Revenue & Service Performance */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                6 &amp; 8. AMC Revenue &amp; Service Call Performance
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-2.5 bg-indigo-50 rounded-lg border border-indigo-200">
                  <span className="text-[10.5px] text-indigo-700 block">Active AMCs</span>
                  <strong className="text-indigo-950 text-base">
                    {report.amcRevenue.activeContracts} / {report.amcRevenue.totalContracts}
                  </strong>
                </div>
                <div className="p-2.5 bg-indigo-50 rounded-lg border border-indigo-200">
                  <span className="text-[10.5px] text-indigo-700 block">AMC Revenue</span>
                  <strong className="text-indigo-950">{formatIndianCurrency(report.amcRevenue.totalAmcValue)}</strong>
                </div>
                <div className="p-2.5 bg-amber-50 rounded-lg border border-amber-200">
                  <span className="text-[10.5px] text-amber-800 block">Open Tickets</span>
                  <strong className="text-amber-950 text-base">{report.servicePerformance.openTickets}</strong>
                </div>
                <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200">
                  <span className="text-[10.5px] text-emerald-700 block">Resolved Tickets</span>
                  <strong className="text-emerald-950 text-base">{report.servicePerformance.resolvedTickets}</strong>
                </div>
              </div>
            </div>

            {/* 1. Monthly Quotations */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900 mb-3">1. Monthly Quotation Report</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">Month</th>
                    <th className="py-2 px-2.5 text-center">Count</th>
                    <th className="py-2 px-2.5 text-center">Approved</th>
                    <th className="py-2 px-2.5 text-right">Quoted Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.monthlyQuotations.length === 0 ? (
                    <tr><td colSpan={4} className="py-4 text-center text-slate-400">No quotations in range</td></tr>
                  ) : (
                    report.monthlyQuotations.map(m => (
                      <tr key={m.month}>
                        <td className="py-2 px-2.5 font-mono font-semibold">{m.month}</td>
                        <td className="py-2 px-2.5 text-center">{m.count}</td>
                        <td className="py-2 px-2.5 text-center text-emerald-700 font-semibold">{m.approved}</td>
                        <td className="py-2 px-2.5 text-right font-bold">{formatIndianCurrency(m.totalValue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* 2. Monthly Invoices */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900 mb-3">2. Monthly Tax Invoice Report</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">Month</th>
                    <th className="py-2 px-2.5 text-center">Count</th>
                    <th className="py-2 px-2.5 text-right">GST</th>
                    <th className="py-2 px-2.5 text-right">Total Billed</th>
                    <th className="py-2 px-2.5 text-right">Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.monthlyInvoices.length === 0 ? (
                    <tr><td colSpan={5} className="py-4 text-center text-slate-400">No invoices in range</td></tr>
                  ) : (
                    report.monthlyInvoices.map(m => (
                      <tr key={m.month}>
                        <td className="py-2 px-2.5 font-mono font-semibold">{m.month}</td>
                        <td className="py-2 px-2.5 text-center">{m.count}</td>
                        <td className="py-2 px-2.5 text-right">{formatIndianCurrency(m.gstAmount)}</td>
                        <td className="py-2 px-2.5 text-right font-bold">{formatIndianCurrency(m.totalValue)}</td>
                        <td className="py-2 px-2.5 text-right text-emerald-700 font-semibold">{formatIndianCurrency(m.collected)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* 3. Customer-wise Sales & Outstanding */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900 mb-3">3. Customer-wise Sales &amp; Receivables</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">Customer</th>
                    <th className="py-2 px-2.5 text-center">Q / Inv</th>
                    <th className="py-2 px-2.5 text-right">Invoiced</th>
                    <th className="py-2 px-2.5 text-right">Received</th>
                    <th className="py-2 px-2.5 text-right">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.customerSales.length === 0 ? (
                    <tr><td colSpan={5} className="py-4 text-center text-slate-400">No customer transactions</td></tr>
                  ) : (
                    report.customerSales.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-2.5 font-semibold text-slate-900">{c.customerName}</td>
                        <td className="py-2 px-2.5 text-center">{c.quotationCount} / {c.invoiceCount}</td>
                        <td className="py-2 px-2.5 text-right font-semibold">{formatIndianCurrency(c.totalInvoiced)}</td>
                        <td className="py-2 px-2.5 text-right text-emerald-700">{formatIndianCurrency(c.paymentsReceived)}</td>
                        <td className="py-2 px-2.5 text-right text-rose-700 font-bold">{formatIndianCurrency(c.outstandingAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* 4. Outstanding Payment Report */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900 mb-3">4. Outstanding Invoice Aging Report</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">Invoice No</th>
                    <th className="py-2 px-2.5">Customer</th>
                    <th className="py-2 px-2.5">Due Date</th>
                    <th className="py-2 px-2.5 text-right">Balance</th>
                    <th className="py-2 px-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.outstandingPayments.length === 0 ? (
                    <tr><td colSpan={5} className="py-4 text-center text-slate-400">All invoices settled!</td></tr>
                  ) : (
                    report.outstandingPayments.map(o => (
                      <tr key={o.id}>
                        <td className="py-2 px-2.5 font-mono font-bold">{o.invoiceNumber}</td>
                        <td className="py-2 px-2.5">{o.customerName}</td>
                        <td className="py-2 px-2.5">{o.dueDate}</td>
                        <td className="py-2 px-2.5 text-right font-bold text-rose-700">{formatIndianCurrency(o.outstandingBalance)}</td>
                        <td className="py-2 px-2.5">
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            {o.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* 7. AMC Expiry Report */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900 mb-3">7. AMC Contract &amp; Expiry Schedule</h2>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">AMC No</th>
                    <th className="py-2 px-2.5">Customer</th>
                    <th className="py-2 px-2.5">Expiry Date</th>
                    <th className="py-2 px-2.5 text-right">Days Left</th>
                    <th className="py-2 px-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.amcExpiryList.length === 0 ? (
                    <tr><td colSpan={5} className="py-4 text-center text-slate-400">No AMC contracts in range</td></tr>
                  ) : (
                    report.amcExpiryList.map(a => (
                      <tr key={a.id}>
                        <td className="py-2 px-2.5 font-mono font-bold">{a.amcNumber}</td>
                        <td className="py-2 px-2.5">{a.customerName}</td>
                        <td className="py-2 px-2.5">{a.expiryDate}</td>
                        <td className="py-2 px-2.5 text-right font-bold">
                          {a.daysRemaining !== null ? `${a.daysRemaining}d` : '-'}
                        </td>
                        <td className="py-2 px-2.5">{a.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* 9. Inventory Valuation Report */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900">9. Inventory Valuation Report</h2>
                <span className="text-xs font-semibold text-blue-700">
                  Cost Value: {formatIndianCurrency(report.inventorySummary.totalPurchaseValuation)}
                </span>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5">Code</th>
                    <th className="py-2 px-2.5">Part / SKU</th>
                    <th className="py-2 px-2.5 text-right">Stock</th>
                    <th className="py-2 px-2.5 text-right">Cost Valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.inventorySummary.items.length === 0 ? (
                    <tr><td colSpan={4} className="py-4 text-center text-slate-400">No inventory SKUs</td></tr>
                  ) : (
                    report.inventorySummary.items.slice(0, 15).map(i => (
                      <tr key={i.itemCode}>
                        <td className="py-2 px-2.5 font-mono">{i.itemCode}</td>
                        <td className="py-2 px-2.5 font-medium">{i.itemName}</td>
                        <td className="py-2 px-2.5 text-right">{i.currentStock} {i.unit}</td>
                        <td className="py-2 px-2.5 text-right font-bold">{formatIndianCurrency(i.purchaseValue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
