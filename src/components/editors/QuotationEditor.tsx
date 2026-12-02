import React from 'react';
import type { QuotationData, QuotationEquipmentItem, QuotationInstallationItem } from '../../types/quotation';
import type { CompanyProfile } from '../../types/company';
import type { Customer } from '../../types/customer';
import { CustomerSelector } from '../customers/CustomerSelector';
import { GstConfigPanel } from './GstConfigPanel';
import { RowActionsBar } from './RowActionsBar';
import { TableConfigBar } from './TableConfigBar';
import { CustomSectionsEditor } from './CustomSectionsEditor';
import { calculateQuotationTotals } from '../../utils/calculations';
import { deleteRowAt, duplicateRowAt, insertRowAt, moveRow } from '../../utils/tableOps';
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
  const totals = calculateQuotationTotals(data);
  const customCols = data.tableConfig?.customColumns || [];

  const handleSelectCustomer = (cust: Customer) => {
    const isDifferentState = Boolean(
      cust.stateCode && company.stateCode && cust.stateCode.trim() !== company.stateCode.trim()
    );
    onChange({
      ...data,
      customerId: cust.id,
      isInterState: isDifferentState,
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

  const makeBlankEquipmentRow = (): QuotationEquipmentItem => ({
    id: `eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sNo: data.equipmentItems.length + 1,
    description: '',
    hsn: '84151010',
    gstRate: data.gstInclusiveRate ?? 18,
    quantity: 1,
    price: 0,
    specialPrice: 0,
    amount: 0,
  });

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

  const updateEquipmentCustomField = (id: string, colId: string, val: string) => {
    onChange({
      ...data,
      equipmentItems: data.equipmentItems.map(item =>
        item.id === id
          ? { ...item, customFields: { ...(item.customFields || {}), [colId]: val } }
          : item
      ),
    });
  };

  const makeBlankInstallationRow = (): QuotationInstallationItem => ({
    id: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sNo: data.installationItems.length + 1,
    description: 'Additional Work / Supply',
    rate: 0,
    unit: 'PER UNIT',
    remarks: 'As per actuals',
  });

  const updateInstallationItem = (id: string, field: keyof QuotationInstallationItem, val: any) => {
    const updated = data.installationItems.map(item =>
      item.id === id ? { ...item, [field]: val } : item
    );
    onChange({ ...data, installationItems: updated });
  };

  const updateTerm = (index: number, val: string) => {
    const next = [...data.standardTerms];
    next[index] = val;
    onChange({ ...data, standardTerms: next });
  };

  return (
    <div className="space-y-5 text-sm text-slate-700">
      {/* Document Identifiers & Editable Heading */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-slate-900">Quotation Heading, Reference & Meta</h3>
          <span className="text-xs text-slate-500">All fields editable</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Document Heading</label>
            <input
              type="text"
              value={data.documentTitle ?? 'Quotation'}
              onChange={e => onChange({ ...data, documentTitle: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-bold text-slate-900"
              placeholder="Quotation"
            />
          </div>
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
              placeholder="DD-MM-YYYY"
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

      {/* Customer Information */}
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
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm font-medium"
              placeholder="Enter customer or company name"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Contact Person / Attention</label>
            <input
              type="text"
              value={data.customer.attention || ''}
              onChange={e => updateCustomer('attention', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Attn: Name"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number</label>
            <input
              type="text"
              value={data.customer.phone}
              onChange={e => updateCustomer('phone', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="Mobile or office phone"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">City / Region</label>
            <input
              type="text"
              value={data.customer.city}
              onChange={e => updateCustomer('city', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
              placeholder="City"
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
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Address / Site Location (Resizable)</label>
            <textarea
              rows={2}
              value={data.customer.address}
              onChange={e => updateCustomer('address', e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm resize-y"
              placeholder="Customer site or billing address"
            />
          </div>
        </div>
      </div>

      {/* GST Configuration */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <h3 className="font-semibold text-slate-900">GST Options & Tax Breakdown</h3>
        <GstConfigPanel
          gstMode={totals.gstMode}
          onGstModeChange={mode => onChange({ ...data, gstMode: mode })}
          gstRate={data.gstInclusiveRate ?? 18}
          onGstRateChange={rate =>
            onChange({
              ...data,
              gstInclusiveRate: rate,
            })
          }
          isInterState={Boolean(data.isInterState)}
          onInterStateChange={isInterState => onChange({ ...data, isInterState })}
          taxableAmount={totals.taxableAmount}
          totalCgst={totals.totalCgst}
          totalSgst={totals.totalSgst}
          totalIgst={totals.totalIgst}
          totalGst={totals.totalGst}
          grandTotal={totals.totalAmount}
          rateLabel="Document Default GST Rate (%)"
        />
      </div>

      {/* Equipment Table (A) */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-semibold text-slate-900">Equipment Items (Table A)</h3>
            <p className="text-xs text-slate-500">Supports multiline descriptions, per-item GST rates & custom columns</p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...data,
                equipmentItems: insertRowAt(data.equipmentItems, data.equipmentItems.length, makeBlankEquipmentRow()),
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" /> Add Row
          </button>
        </div>

        <TableConfigBar
          title="Equipment Table Columns & Headings"
          config={data.tableConfig || {}}
          onChange={tableConfig => onChange({ ...data, tableConfig })}
          editableColumns={[
            { key: 'description', defaultLabel: 'Description of Equipment (A)' },
            { key: 'qty', defaultLabel: 'Qty', defaultWidthPx: 56 },
            { key: 'price', defaultLabel: 'Price', defaultWidthPx: 92 },
            { key: 'specialPrice', defaultLabel: 'Spl. Price', defaultWidthPx: 92 },
            { key: 'amount', defaultLabel: 'Amount', defaultWidthPx: 108 },
          ]}
        />

        <div className="space-y-3">
          {data.equipmentItems.map((item, index) => (
            <div key={item.id} className="p-3 bg-slate-50 rounded border border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700">Row #{index + 1}</span>
                <RowActionsBar
                  index={index}
                  totalRows={data.equipmentItems.length}
                  onInsertAbove={() =>
                    onChange({
                      ...data,
                      equipmentItems: insertRowAt(data.equipmentItems, index, makeBlankEquipmentRow()),
                    })
                  }
                  onInsertBelow={() =>
                    onChange({
                      ...data,
                      equipmentItems: insertRowAt(data.equipmentItems, index + 1, makeBlankEquipmentRow()),
                    })
                  }
                  onDuplicate={() =>
                    onChange({
                      ...data,
                      equipmentItems: duplicateRowAt(data.equipmentItems, index, 'eq'),
                    })
                  }
                  onMoveUp={() =>
                    onChange({
                      ...data,
                      equipmentItems: moveRow(data.equipmentItems, index, -1),
                    })
                  }
                  onMoveDown={() =>
                    onChange({
                      ...data,
                      equipmentItems: moveRow(data.equipmentItems, index, 1),
                    })
                  }
                  onDelete={() =>
                    onChange({
                      ...data,
                      equipmentItems: deleteRowAt(data.equipmentItems, item.id, 1),
                    })
                  }
                />
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-12">
                  <label className="block text-[11px] font-medium text-slate-500">Description of Equipment (Multiline / Resizable)</label>
                  <textarea
                    rows={2}
                    value={item.description}
                    onChange={e => updateEquipmentItem(item.id, 'description', e.target.value)}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs resize-y leading-snug"
                    placeholder="Model / Tonnage / System specifications"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500">Qty</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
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
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500">Item GST %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={item.gstRate ?? data.gstInclusiveRate ?? 18}
                    onChange={e => updateEquipmentItem(item.id, 'gstRate', Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs text-center"
                    disabled={totals.gstMode === 'none'}
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500">Amount</label>
                  <div className="px-2 py-1 bg-white border border-slate-200 rounded text-xs text-right font-bold text-slate-900">
                    ₹{(Number(item.quantity) * Number(item.specialPrice)).toLocaleString('en-IN')}
                  </div>
                </div>

                {customCols.map(cc => (
                  <div key={cc.id} className="col-span-6">
                    <label className="block text-[11px] font-medium text-slate-500">{cc.label}</label>
                    <input
                      type="text"
                      value={item.customFields?.[cc.id] || ''}
                      onChange={e => updateEquipmentCustomField(item.id, cc.id, e.target.value)}
                      className="w-full px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Commercial Adjustments */}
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
            onClick={() =>
              onChange({
                ...data,
                installationItems: insertRowAt(
                  data.installationItems,
                  data.installationItems.length,
                  makeBlankInstallationRow()
                ),
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" /> Add Row
          </button>
        </div>

        <div className="space-y-2">
          {data.installationItems.map((item, idx) => (
            <div key={item.id} className="p-2.5 bg-slate-50 rounded border border-slate-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-600">Work Row #{idx + 1}</span>
                <RowActionsBar
                  index={idx}
                  totalRows={data.installationItems.length}
                  minRows={0}
                  onInsertAbove={() =>
                    onChange({
                      ...data,
                      installationItems: insertRowAt(data.installationItems, idx, makeBlankInstallationRow()),
                    })
                  }
                  onInsertBelow={() =>
                    onChange({
                      ...data,
                      installationItems: insertRowAt(data.installationItems, idx + 1, makeBlankInstallationRow()),
                    })
                  }
                  onDuplicate={() =>
                    onChange({
                      ...data,
                      installationItems: duplicateRowAt(data.installationItems, idx, 'inst'),
                    })
                  }
                  onMoveUp={() =>
                    onChange({
                      ...data,
                      installationItems: moveRow(data.installationItems, idx, -1),
                    })
                  }
                  onMoveDown={() =>
                    onChange({
                      ...data,
                      installationItems: moveRow(data.installationItems, idx, 1),
                    })
                  }
                  onDelete={() =>
                    onChange({
                      ...data,
                      installationItems: deleteRowAt(data.installationItems, item.id, 0),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-12 gap-2">
                <textarea
                  rows={2}
                  value={item.description}
                  onChange={e => updateInstallationItem(item.id, 'description', e.target.value)}
                  className="col-span-12 px-2 py-1 border border-slate-300 rounded resize-y"
                  placeholder="Work Description"
                />
                <input
                  type="text"
                  value={item.rate}
                  onChange={e => updateInstallationItem(item.id, 'rate', e.target.value)}
                  className="col-span-4 px-2 py-1 border border-slate-300 rounded text-right font-medium"
                  placeholder="Rate"
                />
                <input
                  type="text"
                  value={item.unit}
                  onChange={e => updateInstallationItem(item.id, 'unit', e.target.value)}
                  className="col-span-4 px-2 py-1 border border-slate-300 rounded text-center uppercase"
                  placeholder="Unit"
                />
                <input
                  type="text"
                  value={item.remarks}
                  onChange={e => updateInstallationItem(item.id, 'remarks', e.target.value)}
                  className="col-span-4 px-2 py-1 border border-slate-300 rounded text-center"
                  placeholder="Remarks"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Custom Sections / Text Boxes */}
      <CustomSectionsEditor
        sections={data.customSections || []}
        onChange={customSections => onChange({ ...data, customSections })}
      />

      {/* Intro, Terms, Stock, Branding & Stamp Toggles */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
        <h3 className="font-semibold text-slate-900">Intro, Terms, Notes, Branding & Seal</h3>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Greeting & Introduction (Resizable)</label>
          <textarea
            rows={3}
            value={data.introText}
            onChange={e => onChange({ ...data, introText: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs resize-y"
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
            <label className="block text-xs font-medium text-slate-600 mb-1">Company Signatory Heading</label>
            <input
              type="text"
              value={data.authorizedSignatoryText}
              onChange={e => onChange({ ...data, authorizedSignatoryText: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Signatory Role Label</label>
            <input
              type="text"
              value={data.signatoryRoleLabel ?? company.signatureDetails ?? 'Authorized Signatory'}
              onChange={e => onChange({ ...data, signatoryRoleLabel: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Bank Note</label>
            <input
              type="text"
              value={data.bankNote}
              onChange={e => onChange({ ...data, bankNote: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-sm"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-medium text-slate-600">Standard Terms & Conditions</label>
            <button
              type="button"
              onClick={() => onChange({ ...data, standardTerms: [...data.standardTerms, ''] })}
              className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" /> Add Term
            </button>
          </div>
          <div className="space-y-1.5">
            {data.standardTerms.map((term, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <textarea
                  rows={2}
                  value={term}
                  onChange={e => updateTerm(i, e.target.value)}
                  className="flex-1 px-2 py-1 border border-slate-300 rounded text-xs resize-y"
                />
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...data,
                      standardTerms: data.standardTerms.filter((_, idx) => idx !== i),
                    })
                  }
                  className="text-red-500 hover:text-red-700 p-1 mt-1"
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
