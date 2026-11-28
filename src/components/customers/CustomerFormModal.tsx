import React, { useState, useEffect } from 'react';
import { CUSTOMER_CATEGORIES, type Customer, type CustomerInput } from '../../types/customer';
import { api } from '../../services/api';
import { X, Check, UserPlus, Building2 } from 'lucide-react';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
  initialCustomer?: Customer | null;
  prefill?: Partial<CustomerInput>;
}

const EMPTY_FORM: CustomerInput = {
  name: '',
  category: 'Commercial',
  billingAddress: '',
  shippingAddress: '',
  gstin: '',
  pan: '',
  state: 'Andhra Pradesh',
  stateCode: '37',
  contactPerson: '',
  designation: '',
  phone: '',
  email: '',
  secondaryContact: '',
  city: '',
  notes: '',
};

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  initialCustomer,
  prefill,
}) => {
  const [form, setForm] = useState<CustomerInput>(EMPTY_FORM);
  const [sameAsBilling, setSameAsBilling] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (initialCustomer) {
      const same =
        !initialCustomer.shippingAddress ||
        initialCustomer.shippingAddress === initialCustomer.billingAddress;
      setSameAsBilling(same);
      setForm({
        name: initialCustomer.name,
        category: initialCustomer.category || 'Commercial',
        billingAddress: initialCustomer.billingAddress,
        shippingAddress: initialCustomer.shippingAddress,
        gstin: initialCustomer.gstin,
        pan: initialCustomer.pan || '',
        state: initialCustomer.state,
        stateCode: initialCustomer.stateCode,
        contactPerson: initialCustomer.contactPerson,
        designation: initialCustomer.designation || '',
        phone: initialCustomer.phone,
        email: initialCustomer.email,
        secondaryContact: initialCustomer.secondaryContact || '',
        city: initialCustomer.city,
        notes: initialCustomer.notes,
      });
    } else {
      const billing = prefill?.billingAddress || '';
      const shipping = prefill?.shippingAddress || '';
      const same = !shipping || shipping === billing;
      setSameAsBilling(same);
      setForm({
        ...EMPTY_FORM,
        ...prefill,
        shippingAddress: same ? billing : shipping,
      });
    }
  }, [isOpen, initialCustomer, prefill]);

  if (!isOpen) return null;

  const handleBillingChange = (val: string) => {
    setForm(prev => ({
      ...prev,
      billingAddress: val,
      shippingAddress: sameAsBilling ? val : prev.shippingAddress,
    }));
  };

  const handleToggleSame = (checked: boolean) => {
    setSameAsBilling(checked);
    if (checked) {
      setForm(prev => ({ ...prev, shippingAddress: prev.billingAddress }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Customer / Company name is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload: CustomerInput = {
        ...form,
        shippingAddress: sameAsBilling ? form.billingAddress : form.shippingAddress,
      };
      const saved = initialCustomer
        ? await api.updateCustomer(initialCustomer.id, payload)
        : await api.createCustomer(payload);
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto no-print">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {initialCustomer ? (
              <Building2 className="w-5 h-5 text-blue-400" />
            ) : (
              <UserPlus className="w-5 h-5 text-blue-400" />
            )}
            <div>
              <h2 className="text-base font-bold">
                {initialCustomer ? 'Edit Customer Record' : 'Add New Customer'}
              </h2>
              <p className="text-xs text-slate-400">
                Centralized customer profile shared across Quotations, Invoices & AMCs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="p-6 max-h-[68vh] overflow-y-auto space-y-4 text-sm text-slate-700">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-medium">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer / Company Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  placeholder="e.g. LFC, NFCL, Paytm, or Company Pvt. Ltd."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Category
                </label>
                <select
                  value={form.category}
                  onChange={e => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {CUSTOMER_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Contact Person</label>
                <input
                  type="text"
                  value={form.contactPerson}
                  onChange={e => setForm({ ...form, contactPerson: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="Primary contact name"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Designation</label>
                <input
                  type="text"
                  value={form.designation}
                  onChange={e => setForm({ ...form, designation: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="e.g. Facility Manager / Procurement"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Mobile / Phone Number</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="e.g. 9849xxxxxx"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Secondary Contact / Alt Phone</label>
                <input
                  type="text"
                  value={form.secondaryContact}
                  onChange={e => setForm({ ...form, secondaryContact: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="Alternate name or number"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Email Address</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="accounts@company.com"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={form.gstin}
                    onChange={e => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
                    placeholder="37XXXXXXXXXXXXX"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">PAN Number</label>
                  <input
                    type="text"
                    value={form.pan}
                    onChange={e => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
                    placeholder="ABCDE1234F"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">City / Location</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={e => setForm({ ...form, city: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="e.g. Kakinada, Hyderabad, Vijayawada"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">State</label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={e => setForm({ ...form, state: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
                  <input
                    type="text"
                    value={form.stateCode}
                    onChange={e => setForm({ ...form, stateCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
              </div>

              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Billing Address</label>
                <textarea
                  rows={2}
                  value={form.billingAddress}
                  onChange={e => handleBillingChange(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="Full registered billing address"
                />
              </div>

              <div className="col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600">Shipping / Site Address</label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-blue-700 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sameAsBilling}
                      onChange={e => handleToggleSame(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Same as billing address</span>
                  </label>
                </div>
                <textarea
                  rows={2}
                  disabled={sameAsBilling}
                  value={sameAsBilling ? form.billingAddress : form.shippingAddress}
                  onChange={e => setForm({ ...form, shippingAddress: e.target.value })}
                  className={`w-full px-3 py-1.5 border border-slate-300 rounded text-sm ${
                    sameAsBilling ? 'bg-slate-100 text-slate-500' : 'bg-white'
                  }`}
                  placeholder="Site or delivery address if different from billing"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Customer Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={e => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  placeholder="Site access info, HVAC unit notes, payment preferences..."
                />
              </div>
            </div>
          </div>

          <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : initialCustomer ? 'Update Customer' : 'Save Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
