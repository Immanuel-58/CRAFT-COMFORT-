import React from 'react';
import type { QuotationData, QuotationEquipmentItem, QuotationInstallationItem } from '../../types/quotation';
import type { CompanyProfile } from '../../types/company';
import type { Customer } from '../../types/customer';
import { CustomerSelector } from '../customers/CustomerSelector';
import { Plus, Trash2 } from 'lucide-react';

interface QuotationEditorProps {
  data: QuotationData;
  onChange: (updated: QuotationData) => void;
  company: CompanyProfile;
  onCompanyChange: (updated: CompanyProfile) => void;
  customers: Customer[];
  onCustomerCreated: (customer: Customer) => void;
}

export const QuotationEditor: React.FC<QuotationEditorProps> = ({
  data,
  onChange,
  company,
  onCompanyChange,
  customers,
  onCustomerCreated,
}) => {
  const handleSelectCustomer = (cust: Customer) => {
    onChange({
      ...data,
      customerId: cust.id,
      customer: {
        ...data.customer,
        name: cust.name,
        attention: cust.contactPerson || data.customer.attention || '',
        phone: cust.phone,
        city: cust.city,
        address: cust.billingAddress || cust.shippingAddress,
        gstin: cust.gstin,
        state: cust.state,
        stateCode: cust.stateCode,
      },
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

  const updateEquipmentItem = (id: string, field: keyof QuotationEquipmentItem, val: any) => {
    const updated = data.equipmentItems.map(item => {
      if (item.id === id) {
        const next = { ...item, [field]: val };
        if (field === 'quantity' || field === 'specialPrice') {
          const qty = field === 'quantity' ? Number(val) || 0 : Number(item.quantity) || 0;
          const spl = field === 'specialPrice' ? Number(val) || 0 : Number(item.specialPrice) || 0;
          next.amount = qty * spl;
        }
        return next;
      }
      return item;
    });
    onChange({ ...data, equipmentItems: updated });
  };

  const addEquipmentItem = () => {
    const newItem: QuotationEquipmentItem = {
      id: `eq-${Date.now()}`,
      sNo: data.equipmentItems.length + 1,
      description: '',
      quantity: 1,
      price: 0,
      specialPrice: 0,
      amount: 0,
    };
    onChange({
      ...data,
      equipmentItems: [...data.equipmentItems, newItem],
    });
  };

  const removeEquipmentItem = (id: string) => {
    if (data.equipmentItems.length <= 1) return;
    const filtered = data.equipmentItems
      .filter(item => item.id !== id)
      .map((item, idx) => ({ ...item, sNo: idx + 1 }));
    onChange({ ...data, equipmentItems: filtered });
  };

  const updateInstallationItem = (id: string, field: keyof QuotationInstallationItem, val: any) => {
    const updated = data.installationItems.map(item => {
      if (item.id === id) {
        return { ...item, [field]: val };
      }
      return item;
    });
    onChange({ ...data, installationItems: updated });
  };

  const addInstallationItem = () => {
    const newItem: QuotationInstallationItem = {
      id: `inst-${Date.now()}`,
      sNo: data.installationItems.length + 1,
      description: 'Additional Work / Supply',
      rate: 0,
      unit: 'PER UNIT',
      remarks: 'As per actuals',
    };
    onChange({
      ...data,
      installationItems: [...data.installationItems, newItem],
    });
  };

  const removeInstallationItem = (id: string) => {
    const filtered = data.installationItems
      .filter(item => item.id !== id)
      .map((item, idx) => ({ ...item, sNo: idx + 1 }));
    onChange({ ...data, installationItems: filtered });
  };

  const updateTerm = (index: number, val: string) => {
    const next = [...data.standardTerms];
    next[index] = val;
    onChange({ ...data, standardTerms: next });
  };

  const addTerm = () => {
    onChange({ ...data, standardTerms: [...data.standardTerms, ''] });
  };

  const removeTerm = (index: number) => {
    onChange({
      ...data,
      standardTerms: data.standardTerms.filter((_, i) => i !== index),
    });
  };

  return (
    <div className="space-y-6 text-sm text-slate-700">
      {/* Document Identifiers */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <h3 className="font-semibold text-slate-900 mb-3 flex items-center justify-between">
          <span>Quotation Reference & Meta</span>
          <span className="text-xs font-normal text-slate-500">Header info</span>
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Quotation Number</label>
            <input
              type="text"
              value={data.quotationNumber}
              onChange={e => onChange({ ...data, quotationNumber: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="CC 26-27/001"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Quotation Date</label>
            <input
              type="text"
              value={data.date}
              onChange={e => onChange({ ...data, date: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="DD MMM YYYY"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Validity / Reference</label>
            <input
              type="text"
              value={data.reference}
              onChange={e => onChange({ ...data, reference: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="Immediate Confirmation"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Payment Terms</label>
            <input
              type="text"
              value={data.paymentTerms}
              onChange={e => onChange({ ...data, paymentTerms: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="Advance 100% for goods"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Valid Until Date</label>
            <input
              type="date"
              value={data.validUntil || ''}
              onChange={e => onChange({ ...data, validUntil: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Revision</label>
            <div className="px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded text-sm font-semibold text-slate-700">
              Rev {data.revisionNumber || 1}
            </div>
          </div>
        </div>
      </div>

      {/* Customer Information with Unified Directory Selector */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <h3 className="font-semibold text-slate-900 mb-3">Customer Details</h3>

        <CustomerSelector
          customers={customers}
          selectedCustomerId={data.customerId}
          currentName={data.customer.name}
          currentPrefill={{
            name: data.customer.name,
            phone: data.customer.phone,
            city: data.customer.city,
            billingAddress: data.customer.address,
            shippingAddress: data.customer.address,
            gstin: data.customer.gstin || '',
            contactPerson: data.customer.attention || '',
          }}
          onSelectCustomer={handleSelectCustomer}
          onClearCustomerLink={() => onChange({ ...data, customerId: undefined })}
          onCustomerCreated={onCustomerCreated}
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer / Organization Name</label>
            <input
              type="text"
              value={data.customer.name}
              onChange={e => updateCustomer('name', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none font-medium"
              placeholder="Enter customer or company name (e.g. LFC, NFCL, Paytm)"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number</label>
            <input
              type="text"
              value={data.customer.phone}
              onChange={e => updateCustomer('phone', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="Mobile or office phone"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">City / Region</label>
            <input
              type="text"
              value={data.customer.city}
              onChange={e => updateCustomer('city', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="City"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Address / Site Location</label>
            <textarea
              rows={2}
              value={data.customer.address}
              onChange={e => updateCustomer('address', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              placeholder="Customer site or billing address"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Customer GSTIN (Optional)</label>
            <input
              type="text"
              value={data.customer.gstin || ''}
              onChange={e => updateCustomer('gstin', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none uppercase font-mono"
              placeholder="37XXXXXXXXXXXXX"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">GST Inclusive Rate (%)</label>
            <input
              type="number"
              value={data.gstInclusiveRate}
              onChange={e => onChange({ ...data, gstInclusiveRate: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Equipment Table (A) */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <div className="flex justify-between items-center mb-3">
          <div>
            <h3 className="font-semibold text-slate-900">Equipment Items (Table A)</h3>
            <p className="text-xs text-slate-500">AC Units and Major Systems</p>
          </div>
          <button
            type="button"
            onClick={addEquipmentItem}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Row
          </button>
        </div>

        <div className="space-y-3">
          {data.equipmentItems.map((item, index) => (
            <div key={item.id} className="p-3 bg-slate-50 rounded border border-slate-200 relative">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700">Row #{index + 1}</span>
                {data.equipmentItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeEquipmentItem(item.id)}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-12">
                  <label className="block text-[11px] font-medium text-slate-500">Description of Equipment</label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={e => updateEquipmentItem(item.id, 'description', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                    placeholder="Model / Tonnage / System description"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={e => updateEquipmentItem(item.id, 'quantity', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">List Price (₹)</label>
                  <input
                    type="number"
                    value={item.price || ''}
                    onChange={e => updateEquipmentItem(item.id, 'price', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right"
                    placeholder="0"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">Special Price (₹)</label>
                  <input
                    type="number"
                    value={item.specialPrice || ''}
                    onChange={e => updateEquipmentItem(item.id, 'specialPrice', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right font-medium"
                    placeholder="0"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">Total Amount</label>
                  <div className="px-2 py-1 bg-white border border-slate-200 rounded text-xs text-right font-bold text-slate-900">
                    ₹{(Number(item.quantity) * Number(item.specialPrice)).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Commercial Adjustments: Discount, Additional Charges, Round-Off */}
        <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Discount (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={data.discountAmount ?? ''}
              onChange={e => onChange({ ...data, discountAmount: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1 border border-slate-300 rounded text-xs text-right"
              placeholder="0"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Additional Charges (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={data.additionalCharges ?? ''}
              onChange={e => onChange({ ...data, additionalCharges: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1 border border-slate-300 rounded text-xs text-right"
              placeholder="0"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Round Off (₹)</label>
            <input
              type="number"
              step="0.01"
              value={data.roundOff ?? ''}
              onChange={e => onChange({ ...data, roundOff: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1 border border-slate-300 rounded text-xs text-right"
              placeholder="0"
            />
          </div>
        </div>
      </div>

      {/* Installation & Associated Works (Table B) */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <div className="flex justify-between items-center mb-3">
          <div>
            <h3 className="font-semibold text-slate-900">Installation & Associated Works (Low Side)</h3>
            <p className="text-xs text-slate-500">Standard rates per unit/meter</p>
          </div>
          <button
            type="button"
            onClick={addInstallationItem}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Row
          </button>
        </div>

        <div className="space-y-2">
          {data.installationItems.map((item, idx) => (
            <div key={item.id} className="flex items-center gap-2 p-2 bg-slate-50 rounded border border-slate-200 text-xs">
              <span className="w-6 text-center text-slate-400 font-bold">{idx + 1}</span>
              <input
                type="text"
                value={item.description}
                onChange={e => updateInstallationItem(item.id, 'description', e.target.value)}
                className="flex-1 px-2 py-1 border border-slate-300 rounded"
                placeholder="Description"
              />
              <input
                type="text"
                value={item.rate}
                onChange={e => updateInstallationItem(item.id, 'rate', e.target.value)}
                className="w-24 px-2 py-1 border border-slate-300 rounded text-right font-medium"
                placeholder="Rate"
              />
              <input
                type="text"
                value={item.unit}
                onChange={e => updateInstallationItem(item.id, 'unit', e.target.value)}
                className="w-24 px-2 py-1 border border-slate-300 rounded text-center uppercase"
                placeholder="Unit"
              />
              <input
                type="text"
                value={item.remarks}
                onChange={e => updateInstallationItem(item.id, 'remarks', e.target.value)}
                className="w-28 px-2 py-1 border border-slate-300 rounded text-center"
                placeholder="Remarks"
              />
              <button
                type="button"
                onClick={() => removeInstallationItem(item.id)}
                className="text-red-500 hover:text-red-700 p-1"
                title="Remove work row"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Intro, Terms, Stock, Branding & Stamp Toggles */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <h3 className="font-semibold text-slate-900">Intro, Terms, Branding & Seal</h3>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Greeting & Introduction</label>
          <textarea
            rows={2}
            value={data.introText}
            onChange={e => onChange({ ...data, introText: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Stock Availability Statement</label>
            <input
              type="text"
              value={data.stockAvailability}
              onChange={e => onChange({ ...data, stockAvailability: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Signatory Title</label>
            <input
              type="text"
              value={data.authorizedSignatoryText}
              onChange={e => onChange({ ...data, authorizedSignatoryText: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-medium text-slate-600">Standard Terms & Conditions</label>
            <button
              type="button"
              onClick={addTerm}
              className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" /> Add Term
            </button>
          </div>
          <div className="space-y-1.5">
            {data.standardTerms.map((term, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={term}
                  onChange={e => updateTerm(i, e.target.value)}
                  className="flex-1 px-2 py-1 border border-slate-300 rounded text-xs"
                />
                <button
                  type="button"
                  onClick={() => removeTerm(i)}
                  className="text-red-500 hover:text-red-700 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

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
            <span>Include Official Craft Comfort Stamp</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={company.branding.showMitsubishiLogo}
              onChange={e =>
                onCompanyChange({
                  ...company,
                  branding: { ...company.branding, showMitsubishiLogo: e.target.checked },
                })
              }
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Include Mitsubishi Electric Brand Logo</span>
          </label>
        </div>
      </div>
    </div>
  );
};
