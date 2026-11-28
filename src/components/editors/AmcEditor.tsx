import React, { useState } from 'react';
import type { AmcData, AmcPriceItem } from '../../types/amc';
import type { CompanyProfile } from '../../types/company';
import type { Customer } from '../../types/customer';
import { CustomerSelector } from '../customers/CustomerSelector';
import { Plus, Trash2, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { calculateAmcTotals, formatIndianCurrency } from '../../utils/calculations';
import {
  STANDARD_AMC_ABNORMAL_USAGE,
  STANDARD_AMC_EXCLUSIONS,
  STANDARD_AMC_LIABILITY,
  STANDARD_AMC_SCOPE,
} from '../../config/defaultAmc';

interface AmcEditorProps {
  data: AmcData;
  onChange: (updated: AmcData) => void;
  company: CompanyProfile;
  onCompanyChange: (updated: CompanyProfile) => void;
  customers: Customer[];
  onCustomerCreated: (customer: Customer) => void;
}

interface ClauseListEditorProps {
  title: string;
  items: string[];
  onUpdate: (items: string[]) => void;
  onReset?: () => void;
}

const ClauseListEditor: React.FC<ClauseListEditorProps> = ({ title, items, onUpdate, onReset }) => {
  const handleItemChange = (index: number, val: string) => {
    const next = [...items];
    next[index] = val;
    onUpdate(next);
  };

  const handleAdd = () => {
    onUpdate([...items, '']);
  };

  const handleRemove = (index: number) => {
    onUpdate(items.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-2 pt-2 border-t border-slate-200">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800">{title}</span>
        <div className="flex items-center gap-2">
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 font-medium"
              title="Reset to standard template clauses"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-semibold"
          >
            <Plus className="w-3 h-3" /> Add Clause
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {items.map((clause, idx) => (
          <div key={idx} className="flex items-start gap-1.5">
            <span className="text-[11px] text-slate-400 font-mono mt-1.5 w-4">{idx + 1}.</span>
            <textarea
              rows={2}
              value={clause}
              onChange={e => handleItemChange(idx, e.target.value)}
              className="flex-1 px-2 py-1 border border-slate-300 rounded text-xs leading-snug"
            />
            <button
              type="button"
              onClick={() => handleRemove(idx)}
              className="text-red-500 hover:text-red-700 p-1 mt-1"
              title="Remove clause"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AmcEditor: React.FC<AmcEditorProps> = ({
  data,
  onChange,
  company,
  onCompanyChange,
  customers,
  onCustomerCreated,
}) => {
  const { subtotal, gstRate, gstAmount, grandTotal } = calculateAmcTotals(data);
  const [showAllClauses, setShowAllClauses] = useState(false);

  const handleSelectCustomer = (cust: Customer) => {
    onChange({
      ...data,
      customerId: cust.id,
      customer: {
        name: cust.name,
        address: cust.shippingAddress || cust.billingAddress,
        phone: cust.phone,
        city: cust.city,
        state: cust.state,
        stateCode: cust.stateCode,
        gstin: cust.gstin,
      },
      customerSignatoryLabel: `On behalf of ${cust.name}`,
    });
  };

  const updateCustomer = (field: string, val: string) => {
    onChange({
      ...data,
      customer: {
        ...data.customer,
        [field]: val,
      },
    });
  };

  const updatePricingItem = (id: string, field: keyof AmcPriceItem, val: any) => {
    const updated = data.pricingItems.map(item => {
      if (item.id === id) {
        const next = { ...item, [field]: val };
        if (field === 'quantity' || field === 'pricePerUnit') {
          const qty = field === 'quantity' ? Number(val) || 0 : Number(item.quantity) || 0;
          const rate = field === 'pricePerUnit' ? Number(val) || 0 : Number(item.pricePerUnit) || 0;
          next.amount = qty * rate;
        }
        return next;
      }
      return item;
    });
    onChange({ ...data, pricingItems: updated });
  };

  const addPricingItem = () => {
    const newItem: AmcPriceItem = {
      id: `amc-p-${Date.now()}`,
      sNo: data.pricingItems.length + 1,
      description: 'VRF Airconditioning Unit',
      typeOfContract: 'COMP',
      pricePerUnit: 3600,
      unitLabel: 'Per HP',
      quantity: 10,
      amount: 36000,
    };
    onChange({ ...data, pricingItems: [...data.pricingItems, newItem] });
  };

  const removePricingItem = (id: string) => {
    if (data.pricingItems.length <= 1) return;
    const filtered = data.pricingItems
      .filter(item => item.id !== id)
      .map((item, idx) => ({ ...item, sNo: idx + 1 }));
    onChange({ ...data, pricingItems: filtered });
  };

  return (
    <div className="space-y-6 text-sm text-slate-700">
      {/* 1. Proposal Dates & Customer Info */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <h3 className="font-semibold text-slate-900 mb-3">Commercial Offer & Customer Details (Page 1)</h3>

        <CustomerSelector
          customers={customers}
          selectedCustomerId={data.customerId}
          currentName={data.customer.name}
          currentPrefill={{
            name: data.customer.name,
            billingAddress: data.customer.address,
            shippingAddress: data.customer.address,
            phone: data.customer.phone,
            city: data.customer.city,
            state: data.customer.state || 'Andhra Pradesh',
            stateCode: data.customer.stateCode || '37',
            gstin: data.customer.gstin || '',
          }}
          onSelectCustomer={handleSelectCustomer}
          onClearCustomerLink={() => onChange({ ...data, customerId: undefined })}
          onCustomerCreated={onCustomerCreated}
        />

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">AMC Reference Number</label>
            <input
              type="text"
              value={data.amcNumber || ''}
              onChange={e => onChange({ ...data, amcNumber: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-semibold focus:ring-2 focus:ring-blue-500"
              placeholder="CC-AMC-26-27/001"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Offer Date</label>
            <input
              type="text"
              value={data.date}
              onChange={e => onChange({ ...data, date: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
              placeholder="DD-MM-YYYY"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer / Organization Name</label>
            <input
              type="text"
              value={data.customer.name}
              onChange={e => updateCustomer('name', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-medium"
              placeholder="Enter customer or company name (e.g. LFC, NFCL, Paytm)"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number</label>
            <input
              type="text"
              value={data.customer.phone}
              onChange={e => updateCustomer('phone', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Contact phone"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer GSTIN</label>
            <input
              type="text"
              value={data.customer.gstin || ''}
              onChange={e => updateCustomer('gstin', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
              placeholder="37XXXXXXXXXXXXX"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer Address / Plant Location</label>
            <textarea
              rows={2}
              value={data.customer.address}
              onChange={e => updateCustomer('address', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Site / installation address"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Subject Header</label>
            <input
              type="text"
              value={data.subject}
              onChange={e => onChange({ ...data, subject: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-semibold text-slate-900"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Formal Letter Preamble Text</label>
            <textarea
              rows={3}
              value={data.preamble}
              onChange={e => onChange({ ...data, preamble: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs leading-relaxed"
            />
          </div>
        </div>
      </div>

      {/* 2. Equipment & Capacity Pricing Table */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <div className="flex justify-between items-center mb-3">
          <div>
            <h3 className="font-semibold text-slate-900">AMC Pricing & HP Capacity</h3>
            <p className="text-xs text-slate-500">Comprehensive (COMP) or Non-Comprehensive (NON-COMP)</p>
          </div>
          <button
            type="button"
            onClick={addPricingItem}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Row
          </button>
        </div>

        <div className="space-y-3">
          {data.pricingItems.map((item, index) => (
            <div key={item.id} className="p-3 bg-slate-50 rounded border border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700">Equipment Row #{index + 1}</span>
                {data.pricingItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removePricingItem(item.id)}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-6">
                  <label className="block text-[11px] font-medium text-slate-500">Product / System Description</label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={e => updatePricingItem(item.id, 'description', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                    placeholder="e.g. 230 HP VRF System or Split AC Units"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">Contract Type</label>
                  <select
                    value={item.typeOfContract}
                    onChange={e => updatePricingItem(item.id, 'typeOfContract', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs bg-white font-medium"
                  >
                    <option value="COMP">COMP (Comprehensive)</option>
                    <option value="NON-COMP">NON-COMP (Non-Comprehensive)</option>
                  </select>
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">Unit Label</label>
                  <input
                    type="text"
                    value={item.unitLabel}
                    onChange={e => updatePricingItem(item.id, 'unitLabel', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                    placeholder="Per HP / Per Unit"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-[11px] font-medium text-slate-500">Rate per Unit (₹)</label>
                  <input
                    type="number"
                    value={item.pricePerUnit || ''}
                    onChange={e => updatePricingItem(item.id, 'pricePerUnit', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right font-medium"
                    placeholder="0"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-[11px] font-medium text-slate-500">Quantity (e.g. HP / Units)</label>
                  <input
                    type="number"
                    value={item.quantity}
                    onChange={e => updatePricingItem(item.id, 'quantity', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center font-semibold"
                    placeholder="1"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-[11px] font-medium text-slate-500">Row Total (₹)</label>
                  <div className="px-2 py-1 bg-white border border-slate-200 rounded text-xs text-right font-bold text-slate-900">
                    ₹{(Number(item.quantity) * Number(item.pricePerUnit)).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* GST Rate & Commercial Terms */}
        <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-slate-200">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">GST Rate (%)</label>
            <input
              type="number"
              value={data.gstRate}
              onChange={e => onChange({ ...data, gstRate: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs font-semibold"
            />
          </div>
          <div className="col-span-2 flex items-end">
            <div className="w-full p-2.5 bg-blue-50 border border-blue-200 rounded flex justify-between items-center text-xs">
              <span>
                Sub: <strong>{formatIndianCurrency(subtotal)}</strong> + GST ({gstRate}%):{' '}
                <strong>{formatIndianCurrency(gstAmount)}</strong>
              </span>
              <span className="font-extrabold text-blue-900 text-sm">
                Total: {formatIndianCurrency(grandTotal)}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 mt-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Commercial Payment Terms (Page 1)</label>
            <textarea
              rows={2}
              value={data.paymentTerms}
              onChange={e => onChange({ ...data, paymentTerms: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Pre-Inspection Note</label>
            <textarea
              rows={2}
              value={data.inspectionNote}
              onChange={e => onChange({ ...data, inspectionNote: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
        </div>
      </div>

      {/* 3. Agreement Dates, Schedule & Clauses (Pages 2+) */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <h3 className="font-semibold text-slate-900">Agreement Contract Schedule & Signature (Pages 2+)</h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Agreement Made Date</label>
            <input
              type="text"
              value={data.agreementDate}
              onChange={e => onChange({ ...data, agreementDate: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Arbitration Venue</label>
            <input
              type="text"
              value={data.arbitrationVenue}
              onChange={e => onChange({ ...data, arbitrationVenue: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Effective From</label>
            <input
              type="text"
              value={data.effectiveFrom}
              onChange={e => onChange({ ...data, effectiveFrom: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Valid Till</label>
            <input
              type="text"
              value={data.validTill}
              onChange={e => onChange({ ...data, validTill: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Validity Period Phrase</label>
            <input
              type="text"
              value={data.validityPeriodText}
              onChange={e => onChange({ ...data, validityPeriodText: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer Signatory Title</label>
            <input
              type="text"
              value={data.customerSignatoryLabel || 'On behalf of Customer'}
              onChange={e => onChange({ ...data, customerSignatoryLabel: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Service Visits Frequency Statement</label>
            <input
              type="text"
              value={data.serviceFrequencyText}
              onChange={e => onChange({ ...data, serviceFrequencyText: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Service Business Hours</label>
            <input
              type="text"
              value={data.businessHoursText}
              onChange={e => onChange({ ...data, businessHoursText: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
        </div>

        {/* Toggleable Detailed Legal Clauses */}
        <div className="pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowAllClauses(prev => !prev)}
            className="w-full flex items-center justify-between py-2 px-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 transition"
          >
            <span>Edit Scope of Work, Exclusions, Misuse & Legal Clauses</span>
            {showAllClauses ? (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showAllClauses && (
            <div className="mt-3 space-y-4">
              <ClauseListEditor
                title="3. Scope of Work (Inclusions)"
                items={data.scopeOfWork}
                onUpdate={items => onChange({ ...data, scopeOfWork: items })}
                onReset={() => onChange({ ...data, scopeOfWork: STANDARD_AMC_SCOPE })}
              />

              <ClauseListEditor
                title="4. Exclusions"
                items={data.exclusions}
                onUpdate={items => onChange({ ...data, exclusions: items })}
                onReset={() => onChange({ ...data, exclusions: STANDARD_AMC_EXCLUSIONS })}
              />

              <ClauseListEditor
                title="5. Abnormal Usage / Misuse Conditions"
                items={data.abnormalUsageTerms}
                onUpdate={items => onChange({ ...data, abnormalUsageTerms: items })}
                onReset={() => onChange({ ...data, abnormalUsageTerms: STANDARD_AMC_ABNORMAL_USAGE })}
              />

              <ClauseListEditor
                title="6. Limitation of Liability"
                items={data.limitationOfLiabilityTerms}
                onUpdate={items => onChange({ ...data, limitationOfLiabilityTerms: items })}
                onReset={() => onChange({ ...data, limitationOfLiabilityTerms: STANDARD_AMC_LIABILITY })}
              />

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">7. Termination for Breach</label>
                  <textarea
                    rows={2}
                    value={data.terminationClause}
                    onChange={e => onChange({ ...data, terminationClause: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">8. Arbitration Clause</label>
                  <textarea
                    rows={2}
                    value={data.arbitrationClause}
                    onChange={e => onChange({ ...data, arbitrationClause: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">9. Terms of Payment Clause</label>
                  <textarea
                    rows={2}
                    value={data.termsOfPaymentClause}
                    onChange={e => onChange({ ...data, termsOfPaymentClause: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Branding & Stamp Options */}
        <div className="flex gap-4 pt-2 border-t border-slate-200">
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={company.branding.showStamp}
              onChange={e =>
                onCompanyChange({
                  ...company,
                  branding: { ...company.branding, showStamp: e.target.checked },
                })
              }
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Show Craft Comfort Official Stamp on AMC Pages</span>
          </label>
        </div>
      </div>
    </div>
  );
};
