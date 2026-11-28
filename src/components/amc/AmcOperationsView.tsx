import React, { useEffect, useState, useMemo } from 'react';
import {
  ShieldAlert,
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
  Wrench,
  Edit3,
  Trash2,
  X,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { api } from '../../services/api';
import type { AmcContract, AmcContractStatus, AmcVisit, AmcVisitStatus } from '../../types/amc';
import type { Customer } from '../../types/customer';
import type { UserRole } from '../../types/auth';
import { formatIndianCurrency } from '../../utils/calculations';

interface AmcOperationsViewProps {
  userRole: UserRole;
  customers: Customer[];
  onNotify?: () => void;
}

const CONTRACT_STATUSES: AmcContractStatus[] = [
  'Draft',
  'Active',
  'Pending Renewal',
  'Expired',
  'Cancelled',
];

const VISIT_STATUSES: AmcVisitStatus[] = ['Scheduled', 'Completed', 'Overdue', 'Cancelled'];

export const AmcOperationsView: React.FC<AmcOperationsViewProps> = ({
  userRole,
  customers,
  onNotify,
}) => {
  const [contracts, setContracts] = useState<AmcContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<AmcContract | null>(null);
  const [formState, setFormState] = useState({
    customerId: '',
    customerName: '',
    equipmentDetails: '',
    equipmentLocation: '',
    capacityLabel: '',
    serialNumbers: '',
    installationDate: '',
    startDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    contractValue: '',
    gstAmount: '',
    paymentTerms: '100% advance along with Work Order',
    status: 'Active' as AmcContractStatus,
    visitsCount: '4',
    notes: '',
  });

  const [visitModal, setVisitModal] = useState<{ contractId: string; visit: AmcVisit } | null>(null);
  const [visitForm, setVisitForm] = useState({
    scheduledDate: '',
    actualVisitDate: '',
    serviceEngineer: '',
    equipmentCondition: 'Good / Operating Normal',
    workPerformed: '',
    sparePartsUsed: '',
    observations: '',
    customerAcknowledgement: '',
    nextServiceDate: '',
    status: 'Scheduled' as AmcVisitStatus,
  });

  const [renewModalContract, setRenewModalContract] = useState<AmcContract | null>(null);
  const [renewForm, setRenewForm] = useState({
    startDate: '',
    expiryDate: '',
    contractValue: '',
    gstAmount: '',
    paymentTerms: '',
    notes: '',
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = userRole === 'Administrator';
  const canManage = userRole === 'Administrator' || userRole === 'Manager';

  const loadContracts = async () => {
    setLoading(true);
    try {
      const list = await api.listAmcContracts();
      setContracts(list);
    } catch (err: any) {
      setError(err?.message || 'Failed to load AMC contracts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContracts();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter(c => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.amcNumber.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.equipmentDetails.toLowerCase().includes(q) ||
        c.capacityLabel.toLowerCase().includes(q) ||
        c.serialNumbers.toLowerCase().includes(q)
      );
    });
  }, [contracts, search, statusFilter]);

  const expiringAlerts = useMemo(
    () =>
      contracts.filter(
        c =>
          c.alertLevel === 'expiring_15' ||
          c.alertLevel === 'expiring_30' ||
          c.alertLevel === 'expired'
      ),
    [contracts]
  );

  const openNewModal = () => {
    setEditingContract(null);
    setError(null);
    setFormState({
      customerId: '',
      customerName: '',
      equipmentDetails: '',
      equipmentLocation: '',
      capacityLabel: '',
      serialNumbers: '',
      installationDate: '',
      startDate: new Date().toISOString().slice(0, 10),
      expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      contractValue: '',
      gstAmount: '',
      paymentTerms: '100% advance along with Work Order',
      status: 'Active',
      visitsCount: '4',
      notes: '',
    });
    setContractModalOpen(true);
  };

  const openEditModal = (c: AmcContract) => {
    setEditingContract(c);
    setError(null);
    setFormState({
      customerId: c.customerId || '',
      customerName: c.customerName,
      equipmentDetails: c.equipmentDetails,
      equipmentLocation: c.equipmentLocation,
      capacityLabel: c.capacityLabel,
      serialNumbers: c.serialNumbers,
      installationDate: c.installationDate || '',
      startDate: c.startDate,
      expiryDate: c.expiryDate,
      contractValue: String(c.contractValue),
      gstAmount: String(c.gstAmount),
      paymentTerms: c.paymentTerms,
      status: c.status,
      visitsCount: '4',
      notes: c.notes,
    });
    setContractModalOpen(true);
  };

  const handleCustomerPick = (cid: string) => {
    const cust = customers.find(c => c.id === cid);
    if (cust) {
      setFormState(prev => ({
        ...prev,
        customerId: cust.id,
        customerName: cust.name,
        equipmentLocation: prev.equipmentLocation || cust.shippingAddress || cust.billingAddress,
      }));
    } else {
      setFormState(prev => ({ ...prev, customerId: '' }));
    }
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!formState.customerName.trim() || !formState.startDate || !formState.expiryDate) {
      setError('Customer name, start date, and expiry date are required.');
      return;
    }

    setSaving(true);
    try {
      const val = Number(formState.contractValue) || 0;
      const gst = formState.gstAmount ? Number(formState.gstAmount) : Number((val * 0.18).toFixed(2));
      const payload = {
        customerId: formState.customerId || null,
        customerName: formState.customerName.trim(),
        equipmentDetails: formState.equipmentDetails.trim(),
        equipmentLocation: formState.equipmentLocation.trim(),
        capacityLabel: formState.capacityLabel.trim(),
        serialNumbers: formState.serialNumbers.trim(),
        installationDate: formState.installationDate || null,
        startDate: formState.startDate,
        expiryDate: formState.expiryDate,
        contractValue: val,
        gstAmount: gst,
        totalValue: Number((val + gst).toFixed(2)),
        paymentTerms: formState.paymentTerms.trim(),
        status: formState.status,
        notes: formState.notes.trim(),
        visitsCount: Number(formState.visitsCount) || 4,
      };

      if (editingContract) {
        await api.updateAmcContract(editingContract.id, payload);
      } else {
        const created = await api.createAmcContract(payload);
        setExpandedId(created.id);
      }
      setContractModalOpen(false);
      await loadContracts();
      onNotify?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to save AMC contract.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenVisitModal = (contractId: string, visit: AmcVisit) => {
    setVisitModal({ contractId, visit });
    setVisitForm({
      scheduledDate: visit.scheduledDate,
      actualVisitDate: visit.actualVisitDate || new Date().toISOString().slice(0, 10),
      serviceEngineer: visit.serviceEngineer || '',
      equipmentCondition: visit.equipmentCondition || 'Operating Normal',
      workPerformed: visit.workPerformed || '',
      sparePartsUsed: visit.sparePartsUsed || '',
      observations: visit.observations || '',
      customerAcknowledgement: visit.customerAcknowledgement || '',
      nextServiceDate: visit.nextServiceDate || '',
      status: visit.status,
    });
  };

  const handleSaveVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitModal) return;
    setSaving(true);
    try {
      await api.updateAmcVisit(visitModal.visit.id, visitForm);
      setVisitModal(null);
      await loadContracts();
      onNotify?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to update service visit.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRenew = (c: AmcContract) => {
    const exp = new Date(c.expiryDate);
    const nextStart = isNaN(exp.getTime())
      ? new Date().toISOString().slice(0, 10)
      : new Date(exp.getTime() + 86400000).toISOString().slice(0, 10);
    const nextExp = isNaN(exp.getTime())
      ? new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
      : new Date(exp.getTime() + 366 * 86400000).toISOString().slice(0, 10);

    setRenewModalContract(c);
    setRenewForm({
      startDate: nextStart,
      expiryDate: nextExp,
      contractValue: String(c.contractValue),
      gstAmount: String(c.gstAmount),
      paymentTerms: c.paymentTerms,
      notes: `Renewed from ${c.amcNumber}`,
    });
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewModalContract) return;
    setSaving(true);
    try {
      const val = Number(renewForm.contractValue) || 0;
      const gst = Number(renewForm.gstAmount) || 0;
      const created = await api.renewAmcContract(renewModalContract.id, {
        startDate: renewForm.startDate,
        expiryDate: renewForm.expiryDate,
        contractValue: val,
        gstAmount: gst,
        totalValue: Number((val + gst).toFixed(2)),
        paymentTerms: renewForm.paymentTerms,
        notes: renewForm.notes,
      });
      setRenewModalContract(null);
      setExpandedId(created.id);
      await loadContracts();
      onNotify?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to renew contract.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteContract = async (c: AmcContract) => {
    if (!window.confirm(`Delete AMC Contract "${c.amcNumber}" for ${c.customerName}?`)) return;
    await api.deleteAmcContract(c.id);
    await loadContracts();
  };

  const alertBadge = (c: AmcContract) => {
    if (c.alertLevel === 'expired') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">
          Expired
        </span>
      );
    }
    if (c.alertLevel === 'expiring_15') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold">
          Due in {c.daysRemaining}d
        </span>
      );
    }
    if (c.alertLevel === 'expiring_30') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
          Expiring in {c.daysRemaining}d
        </span>
      );
    }
    return null;
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-indigo-600" />
              AMC Contracts &amp; Preventive Maintenance Schedule
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Track active customer AMCs, quarterly maintenance visits, equipment serials, expiry reminders &amp; renewals
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search AMC no, customer, serial..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            >
              <option value="all">All Statuses</option>
              {CONTRACT_STATUSES.map(st => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Plus className="w-4 h-4" />
              New AMC Contract
            </button>
          </div>
        </div>

        {/* Expiry Alert Strip */}
        {expiringAlerts.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>{expiringAlerts.length} AMC contract(s)</strong> require attention (expiring within 30 days or already expired).
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Contracts List */}
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
            Loading AMC contracts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-xs">
            <ShieldAlert className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-800">No AMC contracts found</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Register an operational AMC contract directly or click &ldquo;Activate Contract&rdquo; inside any saved AMC document.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(c => {
              const isExpanded = expandedId === c.id;
              return (
                <div
                  key={c.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
                >
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-slate-900 text-sm">{c.amcNumber}</span>
                        <span className="font-bold text-indigo-700 text-sm">{c.customerName}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                            c.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'Pending Renewal'
                              ? 'bg-amber-100 text-amber-800'
                              : c.status === 'Expired'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {c.status}
                        </span>
                        {alertBadge(c)}
                      </div>
                      <p className="text-xs text-slate-600">
                        {c.equipmentDetails || 'Equipment Schedule'} {c.capacityLabel ? `· ${c.capacityLabel}` : ''}
                        {c.serialNumbers ? ` · S/N: ${c.serialNumbers}` : ''}
                      </p>
                      <div className="flex flex-wrap gap-4 text-[11px] text-slate-500">
                        <span>
                          Period: <strong className="text-slate-700">{c.startDate}</strong> to{' '}
                          <strong className="text-slate-700">{c.expiryDate}</strong>
                        </span>
                        <span>
                          Contract Value: <strong className="text-slate-900">{formatIndianCurrency(c.totalValue)}</strong>
                        </span>
                        <span>
                          PM Visits:{' '}
                          <strong className="text-emerald-700">
                            {c.visitStats.completed}/{c.visitStats.total} Completed
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : c.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
                      >
                        <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                        Visits ({c.visits.length})
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleOpenRenew(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Renew
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                        title="Edit AMC Contract"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteContract(c)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          title="Delete AMC Contract (Admin Only)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-indigo-600" />
                          Annual Preventive Maintenance Visits
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.addAmcVisit(c.id, new Date().toISOString().slice(0, 10));
                            await loadContracts();
                          }}
                          className="text-xs font-semibold text-indigo-700 hover:underline flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Ad-Hoc Visit
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                        {c.visits.map(v => (
                          <div
                            key={v.id}
                            className="bg-white border border-slate-200 rounded-xl p-3 space-y-2 flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-slate-900">
                                  Visit #{v.visitNumber}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                                    v.status === 'Completed'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : v.status === 'Overdue'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-blue-100 text-blue-800'
                                  }`}
                                >
                                  {v.status === 'Completed' ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                  ) : (
                                    <Clock className="w-3 h-3" />
                                  )}
                                  {v.status}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 mt-1">
                                Scheduled: <strong>{v.scheduledDate}</strong>
                              </p>
                              {v.actualVisitDate && (
                                <p className="text-[11px] text-emerald-700">
                                  Done: <strong>{v.actualVisitDate}</strong>
                                </p>
                              )}
                              {v.serviceEngineer && (
                                <p className="text-[11px] text-slate-700 mt-0.5">
                                  Eng: {v.serviceEngineer}
                                </p>
                              )}
                              {v.workPerformed && (
                                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                                  {v.workPerformed}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleOpenVisitModal(c.id, v)}
                              className="w-full py-1.5 text-[11px] font-semibold bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 rounded-lg text-slate-700 transition"
                            >
                              {v.status === 'Completed' ? 'Edit Visit Log' : 'Log Service Visit'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Contract Modal */}
      {contractModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingContract ? `Edit Contract ${editingContract.amcNumber}` : 'Create Operational AMC Contract'}
              </h3>
              <button onClick={() => setContractModalOpen(false)} className="text-slate-300 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveContract} className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Link Customer Directory</label>
                  <select
                    value={formState.customerId}
                    onChange={e => handleCustomerPick(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Customer --</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.city ? `(${c.city})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={formState.customerName}
                    onChange={e => setFormState({ ...formState, customerName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Equipment Details</label>
                  <input
                    type="text"
                    value={formState.equipmentDetails}
                    onChange={e => setFormState({ ...formState, equipmentDetails: e.target.value })}
                    placeholder="e.g. Mitsubishi VRF City Multi Outdoor + Indoor Units"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Capacity / TR / HP</label>
                  <input
                    type="text"
                    value={formState.capacityLabel}
                    onChange={e => setFormState({ ...formState, capacityLabel: e.target.value })}
                    placeholder="e.g. 48 HP / 36 TR"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site Location</label>
                  <input
                    type="text"
                    value={formState.equipmentLocation}
                    onChange={e => setFormState({ ...formState, equipmentLocation: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit Serial Numbers</label>
                  <input
                    type="text"
                    value={formState.serialNumbers}
                    onChange={e => setFormState({ ...formState, serialNumbers: e.target.value })}
                    placeholder="S/N list"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={formState.startDate}
                    onChange={e => setFormState({ ...formState, startDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={formState.expiryDate}
                    onChange={e => setFormState({ ...formState, expiryDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contract Value (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formState.contractValue}
                    onChange={e => setFormState({ ...formState, contractValue: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST (Blank = 18%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formState.gstAmount}
                    onChange={e => setFormState({ ...formState, gstAmount: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={formState.status}
                    onChange={e => setFormState({ ...formState, status: e.target.value as AmcContractStatus })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {CONTRACT_STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                {!editingContract && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Annual PM Visits</label>
                    <input
                      type="number"
                      min="1"
                      max="12"
                      value={formState.visitsCount}
                      onChange={e => setFormState({ ...formState, visitsCount: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div className={editingContract ? 'sm:col-span-2' : ''}>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Terms</label>
                  <input
                    type="text"
                    value={formState.paymentTerms}
                    onChange={e => setFormState({ ...formState, paymentTerms: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={e => setFormState({ ...formState, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContractModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold flex items-center gap-1.5"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingContract ? 'Save Changes' : 'Create AMC Contract'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log PM Visit Modal */}
      {visitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Preventive Maintenance Visit #{visitModal.visit.visitNumber} Log
              </h3>
              <button onClick={() => setVisitModal(null)} className="text-slate-300 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveVisit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Scheduled Date</label>
                  <input
                    type="date"
                    value={visitForm.scheduledDate}
                    onChange={e => setVisitForm({ ...visitForm, scheduledDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Actual Visit Date</label>
                  <input
                    type="date"
                    value={visitForm.actualVisitDate}
                    onChange={e => setVisitForm({ ...visitForm, actualVisitDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Visit Status</label>
                  <select
                    value={visitForm.status}
                    onChange={e => setVisitForm({ ...visitForm, status: e.target.value as AmcVisitStatus })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    {VISIT_STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Service Engineer</label>
                  <input
                    type="text"
                    value={visitForm.serviceEngineer}
                    onChange={e => setVisitForm({ ...visitForm, serviceEngineer: e.target.value })}
                    placeholder="Technician name"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Equipment Condition</label>
                  <input
                    type="text"
                    value={visitForm.equipmentCondition}
                    onChange={e => setVisitForm({ ...visitForm, equipmentCondition: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Work Performed</label>
                <textarea
                  rows={2}
                  value={visitForm.workPerformed}
                  onChange={e => setVisitForm({ ...visitForm, workPerformed: e.target.value })}
                  placeholder="Coil cleaning, pressure check, filter wash, drain flush..."
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Spare Parts Used</label>
                  <input
                    type="text"
                    value={visitForm.sparePartsUsed}
                    onChange={e => setVisitForm({ ...visitForm, sparePartsUsed: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer Acknowledgement</label>
                  <input
                    type="text"
                    value={visitForm.customerAcknowledgement}
                    onChange={e => setVisitForm({ ...visitForm, customerAcknowledgement: e.target.value })}
                    placeholder="Client rep name"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVisitModal(null)}
                  className="px-4 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                >
                  Save Visit Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Renew Contract Modal */}
      {renewModalContract && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Renew AMC — {renewModalContract.amcNumber}</h3>
              <button onClick={() => setRenewModalContract(null)} className="text-slate-300 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmRenew} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">New Start Date *</label>
                  <input
                    type="date"
                    required
                    value={renewForm.startDate}
                    onChange={e => setRenewForm({ ...renewForm, startDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">New Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={renewForm.expiryDate}
                    onChange={e => setRenewForm({ ...renewForm, expiryDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contract Value (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={renewForm.contractValue}
                    onChange={e => setRenewForm({ ...renewForm, contractValue: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={renewForm.gstAmount}
                    onChange={e => setRenewForm({ ...renewForm, gstAmount: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRenewModalContract(null)}
                  className="px-4 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                >
                  Create Renewal Contract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
