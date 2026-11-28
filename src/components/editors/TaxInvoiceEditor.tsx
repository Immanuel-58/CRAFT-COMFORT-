import React from 'react';
import type { TaxInvoiceData, InvoiceProductItem } from '../../types/invoice';
import type { CompanyProfile } from '../../types/company';
import type { Customer } from '../../types/customer';
import { CustomerSelector } from '../customers/CustomerSelector';
import { Plus, Trash2, Copy } from 'lucide-react';
import { calculateInvoiceTotals, formatIndianCurrency } from '../../utils/calculations';
import { numberToIndianWords } from '../../utils/numberToWords';

interface TaxInvoiceEditorProps {
  data: TaxInvoiceData;
  onChange: (updated: TaxInvoiceData) => void;
  company: CompanyProfile;
  onCompanyChange: (updated: CompanyProfile) => void;
  customers: Customer[];
  onCustomerCreated: (customer: Customer) => void;
}

export const TaxInvoiceEditor: React.FC<TaxInvoiceEditorProps> = ({
  data,
  onChange,
  company,
  onCompanyChange,
  customers,
  onCustomerCreated,
}) => {
  const { subtotal, grandTotal } = calculateInvoiceTotals(data);

  const handleSelectCustomer = (cust: Customer) => {
    const isDifferentState = Boolean(
      cust.stateCode && company.stateCode && cust.stateCode.trim() !== company.stateCode.trim()
    );

    onChange({
      ...data,
      customerId: cust.id,
      isInterState: isDifferentState,
      billedTo: {
        name: cust.name,
        address: cust.billingAddress,
        phone: cust.phone,
        city: cust.city,
        state: cust.state,
        stateCode: cust.stateCode,
        gstin: cust.gstin,
      },
      shippedTo: {
        name: cust.name,
        address: cust.shippingAddress || cust.billingAddress,
        phone: cust.phone,
        city: cust.city,
        state: cust.state,
        stateCode: cust.stateCode,
        gstin: cust.gstin,
      },
    });
  };

  const updateBilledTo = (field: string, val: string) => {
    onChange({
      ...data,
      billedTo: {
        ...data.billedTo,
        [field]: val,
      },
    });
  };

  const updateShippedTo = (field: string, val: string) => {
    onChange({
      ...data,
      shippedTo: {
        ...data.shippedTo,
        [field]: val,
      },
    });
  };

  const copyBilledToShipped = () => {
    onChange({
      ...data,
      shippedTo: { ...data.billedTo },
    });
  };

  const updateProductItem = (id: string, field: keyof InvoiceProductItem, val: any) => {
    const updated = data.items.map(item => {
      if (item.id === id) {
        const next = { ...item, [field]: val };
        if (field === 'quantity' || field === 'rate') {
          const qty = field === 'quantity' ? Number(val) || 0 : Number(item.quantity) || 0;
          const rate = field === 'rate' ? Number(val) || 0 : Number(item.rate) || 0;
          next.amount = qty * rate;
        }
        return next;
      }
      return item;
    });
    onChange({ ...data, items: updated });
  };

  const addProductItem = () => {
    const newItem: InvoiceProductItem = {
      id: `item-${Date.now()}`,
      sNo: data.items.length + 1,
      description: '',
      hsn: '84151010',
      gstRate: 18,
      uom: 'Nos',
      quantity: 1,
      rate: 0,
      amount: 0,
    };
    onChange({ ...data, items: [...data.items, newItem] });
  };

  const removeProductItem = (id: string) => {
    if (data.items.length <= 1) return;
    const filtered = data.items
      .filter(item => item.id !== id)
      .map((item, idx) => ({ ...item, sNo: idx + 1 }));
    onChange({ ...data, items: filtered });
  };

  return (
    <div className="space-y-6 text-sm text-slate-700">
      {/* Invoice Meta */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <h3 className="font-semibold text-slate-900 mb-3">Invoice Details & Reference</h3>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Invoice Number</label>
            <input
              type="text"
              value={data.invoiceNumber}
              onChange={e => onChange({ ...data, invoiceNumber: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 font-semibold"
              placeholder="01/CC/2026-27"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Invoice Date</label>
            <input
              type="text"
              value={data.date}
              onChange={e => onChange({ ...data, date: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
              placeholder="DD-MM-YYYY"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">PO Reference</label>
            <input
              type="text"
              value={data.poReference}
              onChange={e => onChange({ ...data, poReference: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
              placeholder="Customer PO number"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Payment Due Date</label>
            <input
              type="date"
              value={data.dueDate || ''}
              onChange={e => onChange({ ...data, dueDate: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* GST Type Selection */}
        <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-700">Tax Type:</span>
            <span className="ml-2 text-xs font-bold text-blue-700">
              {data.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
            </span>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={data.isInterState}
              onChange={e => onChange({ ...data, isInterState: e.target.checked })}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Apply IGST (Inter-State Supply)</span>
          </label>
        </div>
      </div>

      {/* Billed To (Receiver) with Unified Directory Selector */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <div className="flex justify-between items-center mb-3">
          <h3 className="font-semibold text-slate-900">Details of Receiver / Billed to</h3>
          <button
            type="button"
            onClick={copyBilledToShipped}
            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy to Shipped-To
          </button>
        </div>

        <CustomerSelector
          customers={customers}
          selectedCustomerId={data.customerId}
          currentName={data.billedTo.name}
          currentPrefill={{
            name: data.billedTo.name,
            billingAddress: data.billedTo.address,
            shippingAddress: data.shippedTo.address || data.billedTo.address,
            phone: data.billedTo.phone,
            city: data.billedTo.city,
            state: data.billedTo.state || 'Andhra Pradesh',
            stateCode: data.billedTo.stateCode || '37',
            gstin: data.billedTo.gstin || '',
          }}
          onSelectCustomer={handleSelectCustomer}
          onClearCustomerLink={() => onChange({ ...data, customerId: undefined })}
          onCustomerCreated={onCustomerCreated}
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Company / Receiver Name</label>
            <input
              type="text"
              value={data.billedTo.name}
              onChange={e => updateBilledTo('name', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-medium"
              placeholder="Enter customer or company name (e.g. LFC, NFCL, Paytm)"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Billing Address</label>
            <textarea
              rows={2}
              value={data.billedTo.address}
              onChange={e => updateBilledTo('address', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Customer registered billing address"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
            <input
              type="text"
              value={data.billedTo.phone}
              onChange={e => updateBilledTo('phone', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Contact number"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Receiver GSTIN</label>
            <input
              type="text"
              value={data.billedTo.gstin || ''}
              onChange={e => updateBilledTo('gstin', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
              placeholder="37XXXXXXXXXXXXX"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">State</label>
            <input
              type="text"
              value={data.billedTo.state || ''}
              onChange={e => updateBilledTo('state', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Andhra Pradesh"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">State Code</label>
            <input
              type="text"
              value={data.billedTo.stateCode || ''}
              onChange={e => updateBilledTo('stateCode', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="37"
            />
          </div>
        </div>
      </div>

      {/* Shipped To */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <h3 className="font-semibold text-slate-900 mb-3">Shipped to (Delivery Consignee)</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Consignee Name</label>
            <input
              type="text"
              value={data.shippedTo.name}
              onChange={e => updateShippedTo('name', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Consignee or site name"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Shipping Address</label>
            <textarea
              rows={2}
              value={data.shippedTo.address}
              onChange={e => updateShippedTo('address', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Delivery destination address"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Delivery State</label>
            <input
              type="text"
              value={data.shippedTo.state || ''}
              onChange={e => updateShippedTo('state', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Andhra Pradesh"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Consignee GSTIN</label>
            <input
              type="text"
              value={data.shippedTo.gstin || ''}
              onChange={e => updateShippedTo('gstin', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
            />
          </div>
        </div>
      </div>

      {/* Line Items */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
        <div className="flex justify-between items-center mb-3">
          <div>
            <h3 className="font-semibold text-slate-900">Product & Supply Items</h3>
            <p className="text-xs text-slate-500">Products with HSN and GST Rate</p>
          </div>
          <button
            type="button"
            onClick={addProductItem}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product Row
          </button>
        </div>

        <div className="space-y-3">
          {data.items.map((item, index) => (
            <div key={item.id} className="p-3 bg-slate-50 rounded border border-slate-200 relative">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700">Item #{index + 1}</span>
                {data.items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeProductItem(item.id)}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-12">
                  <label className="block text-[11px] font-medium text-slate-500">Product Description</label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={e => updateProductItem(item.id, 'description', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                    placeholder="Product or HVAC service description"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">HSN Code</label>
                  <input
                    type="text"
                    value={item.hsn}
                    onChange={e => updateProductItem(item.id, 'hsn', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-mono"
                    placeholder="84151010"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500">GST %</label>
                  <input
                    type="number"
                    value={item.gstRate}
                    onChange={e => updateProductItem(item.id, 'gstRate', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center"
                    placeholder="18"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500">UOM</label>
                  <input
                    type="text"
                    value={item.uom}
                    onChange={e => updateProductItem(item.id, 'uom', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center"
                    placeholder="Nos"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={e => updateProductItem(item.id, 'quantity', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center font-semibold"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500">Rate (₹)</label>
                  <input
                    type="number"
                    value={item.rate || ''}
                    onChange={e => updateProductItem(item.id, 'rate', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right font-medium"
                    placeholder="0"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Adjustments: Discount, Additional Charges, Round-Off */}
        <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Discount (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={data.discountAmount ?? ''}
              onChange={e => onChange({ ...data, discountAmount: Number(e.target.value) || 0 })}
              className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right"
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
              className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right"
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
              className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-right"
              placeholder="0"
            />
          </div>
        </div>

        {/* Live Calculation Badge */}
        <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded flex justify-between items-center text-xs">
          <div>
            <span className="text-slate-600">Subtotal: </span>
            <span className="font-bold text-slate-900">{formatIndianCurrency(subtotal)}</span>
          </div>
          <div>
            <span className="text-slate-600">Total with GST: </span>
            <span className="font-extrabold text-blue-900 text-sm">{formatIndianCurrency(grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* Amount in words & Stamp toggle */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Amount in Words (Auto-generated from Grand Total; can be overridden if needed)
          </label>
          <input
            type="text"
            value={data.amountInWords ?? numberToIndianWords(grandTotal)}
            onChange={e => onChange({ ...data, amountInWords: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm text-slate-800"
          />
        </div>

        <div className="pt-2 border-t border-slate-200">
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
            <span>Show Craft Comfort Official Stamp on Invoice</span>
          </label>
        </div>
      </div>
    </div>
  );
};
