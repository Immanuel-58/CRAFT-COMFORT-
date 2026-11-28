import React, { useState, useMemo, useRef, useEffect } from 'react';
import type { Customer, CustomerInput } from '../../types/customer';
import { Search, UserPlus, CheckCircle2, ChevronDown, X, Save } from 'lucide-react';
import { CustomerFormModal } from './CustomerFormModal';

interface CustomerSelectorProps {
  customers: Customer[];
  selectedCustomerId?: string;
  currentName?: string;
  currentPrefill?: Partial<CustomerInput>;
  onSelectCustomer: (customer: Customer) => void;
  onClearCustomerLink?: () => void;
  onCustomerCreated: (customer: Customer) => void;
}

export const CustomerSelector: React.FC<CustomerSelectorProps> = ({
  customers,
  selectedCustomerId,
  currentName,
  currentPrefill,
  onSelectCustomer,
  onClearCustomerLink,
  onCustomerCreated,
}) => {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPrefill, setModalPrefill] = useState<Partial<CustomerInput> | undefined>(undefined);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedCustomer = useMemo(
    () => customers.find(c => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }, [customers, query]);

  const openNewCustomerModal = (withPrefill: boolean) => {
    setModalPrefill(withPrefill ? currentPrefill : undefined);
    setModalOpen(true);
    setDropdownOpen(false);
  };

  return (
    <div
      ref={wrapperRef}
      className="bg-blue-50/70 border border-blue-200 rounded-lg p-3 mb-4 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-blue-950 uppercase tracking-wide">
            Customer Directory Link
          </span>
          {selectedCustomer && (
            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" />
              Linked: {selectedCustomer.id}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!selectedCustomer && currentName?.trim() && (
            <button
              type="button"
              onClick={() => openNewCustomerModal(true)}
              className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 rounded text-[11px] font-semibold transition"
              title="Save typed customer details into Customer Directory"
            >
              <Save className="w-3 h-3" />
              Save to Directory
            </button>
          )}

          <button
            type="button"
            onClick={() => openNewCustomerModal(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-semibold shadow-xs transition"
          >
            <UserPlus className="w-3 h-3" />
            New Customer
          </button>
        </div>
      </div>

      {/* Searchable Dropdown */}
      <div className="relative">
        <div className="flex items-center">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={e => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={
                selectedCustomer
                  ? `Selected: ${selectedCustomer.name} (click to switch customer...)`
                  : customers.length > 0
                  ? `Search ${customers.length} saved customer(s) to auto-fill...`
                  : 'No saved customers yet — click "+ New Customer" to create one'
              }
              className="w-full pl-8 pr-8 py-1.5 bg-white border border-blue-200 rounded text-xs text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
            {selectedCustomer && onClearCustomerLink ? (
              <button
                type="button"
                onClick={() => {
                  onClearCustomerLink();
                  setQuery('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                title="Unlink customer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDropdownOpen(o => !o)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {dropdownOpen && (
          <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
            {filteredCustomers.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-500 space-y-2">
                <p>No matching customers found.</p>
                <button
                  type="button"
                  onClick={() => openNewCustomerModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-semibold"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Create "{query || currentName || 'New Customer'}"
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredCustomers.map(cust => (
                  <li key={cust.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCustomer(cust);
                        setQuery('');
                        setDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 hover:bg-blue-50 transition flex items-center justify-between gap-2 ${
                        cust.id === selectedCustomerId ? 'bg-blue-50/80' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-slate-900 truncate">
                          {cust.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {[cust.city, cust.phone, cust.gstin].filter(Boolean).join(' • ') ||
                            cust.billingAddress ||
                            'No address specified'}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {cust.id}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <CustomerFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        prefill={modalPrefill}
        onSaved={newCust => {
          onCustomerCreated(newCust);
          onSelectCustomer(newCust);
          setQuery('');
        }}
      />
    </div>
  );
};
