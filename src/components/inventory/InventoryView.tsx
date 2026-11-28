import React, { useEffect, useState, useMemo } from 'react';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  ArrowUpDown,
  Edit3,
  Trash2,
  X,
  History,
  Loader2,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  STOCK_MOVEMENT_TYPES,
  type InventoryItem,
  type InventoryValuation,
  type StockMovement,
  type StockMovementType,
} from '../../types/inventory';
import type { UserRole } from '../../types/auth';
import { formatIndianCurrency } from '../../utils/calculations';

interface InventoryViewProps {
  userRole: UserRole;
  onNotify?: () => void;
}

const INVENTORY_CATEGORIES = [
  'Spare Parts',
  'Refrigerant',
  'Copper & Insulation',
  'Electrical',
  'Units & Equipment',
  'Tools & Consumables',
  'General',
];

export const InventoryView: React.FC<InventoryViewProps> = ({ userRole, onNotify }) => {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [valuation, setValuation] = useState<InventoryValuation>({
    totalItems: 0,
    lowStockCount: 0,
    totalPurchaseValue: 0,
    totalSellingValue: 0,
  });
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [activeTab, setActiveTab] = useState<'items' | 'ledger'>('items');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [itemForm, setItemForm] = useState({
    itemCode: '',
    itemName: '',
    category: 'Spare Parts',
    manufacturer: '',
    model: '',
    unit: 'Nos',
    purchasePrice: '',
    sellingPrice: '',
    gstRate: '18',
    hsnCode: '84159000',
    currentStock: '0',
    minimumStock: '5',
    location: 'Main Warehouse',
  });

  const [movementItem, setMovementItem] = useState<InventoryItem | null>(null);
  const [movementForm, setMovementForm] = useState({
    movementType: 'Stock In' as StockMovementType,
    quantity: '',
    unitCost: '',
    referenceId: '',
    notes: '',
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = userRole === 'Administrator';

  const loadData = async () => {
    setLoading(true);
    try {
      const [invRes, movRes] = await Promise.all([
        api.listInventory(),
        api.listAllMovements(),
      ]);
      setItems(invRes.items);
      setValuation(invRes.valuation);
      setMovements(movRes);
    } catch (err: any) {
      setError(err?.message || 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(i => {
      if (categoryFilter !== 'all' && i.category !== categoryFilter) return false;
      if (lowStockOnly && !i.isLowStock) return false;
      if (!q) return true;
      return (
        i.itemCode.toLowerCase().includes(q) ||
        i.itemName.toLowerCase().includes(q) ||
        i.manufacturer.toLowerCase().includes(q) ||
        i.model.toLowerCase().includes(q) ||
        i.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter, lowStockOnly]);

  const openNewItem = () => {
    setEditingItem(null);
    setError(null);
    setItemForm({
      itemCode: '',
      itemName: '',
      category: 'Spare Parts',
      manufacturer: '',
      model: '',
      unit: 'Nos',
      purchasePrice: '',
      sellingPrice: '',
      gstRate: '18',
      hsnCode: '84159000',
      currentStock: '0',
      minimumStock: '5',
      location: 'Main Warehouse',
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setEditingItem(item);
    setError(null);
    setItemForm({
      itemCode: item.itemCode,
      itemName: item.itemName,
      category: item.category,
      manufacturer: item.manufacturer,
      model: item.model,
      unit: item.unit,
      purchasePrice: String(item.purchasePrice),
      sellingPrice: String(item.sellingPrice),
      gstRate: String(item.gstRate),
      hsnCode: item.hsnCode,
      currentStock: String(item.currentStock),
      minimumStock: String(item.minimumStock),
      location: item.location,
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!itemForm.itemName.trim()) {
      setError('Item name is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        itemCode: itemForm.itemCode.trim().toUpperCase(),
        itemName: itemForm.itemName.trim(),
        category: itemForm.category,
        manufacturer: itemForm.manufacturer.trim(),
        model: itemForm.model.trim(),
        unit: itemForm.unit.trim() || 'Nos',
        purchasePrice: Number(itemForm.purchasePrice) || 0,
        sellingPrice: Number(itemForm.sellingPrice) || 0,
        gstRate: Number(itemForm.gstRate) || 18,
        hsnCode: itemForm.hsnCode.trim() || '84159000',
        currentStock: Number(itemForm.currentStock) || 0,
        minimumStock: Number(itemForm.minimumStock) || 0,
        location: itemForm.location.trim() || 'Main Warehouse',
      };

      if (editingItem) {
        await api.updateInventoryItem(editingItem.id, payload);
      } else {
        await api.createInventoryItem(payload);
      }
      setItemModalOpen(false);
      await loadData();
      onNotify?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to save inventory item.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenMovement = (item: InventoryItem) => {
    setMovementItem(item);
    setError(null);
    setMovementForm({
      movementType: 'Stock In',
      quantity: '1',
      unitCost: String(item.purchasePrice || 0),
      referenceId: '',
      notes: '',
    });
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementItem) return;
    setError(null);
    const qty = Number(movementForm.quantity);
    if (!qty || qty < 0) {
      setError('Enter a valid quantity.');
      return;
    }

    setSaving(true);
    try {
      await api.recordStockMovement(movementItem.id, {
        movementType: movementForm.movementType,
        quantity: qty,
        unitCost: Number(movementForm.unitCost) || 0,
        referenceId: movementForm.referenceId.trim() || undefined,
        notes: movementForm.notes.trim(),
      });
      setMovementItem(null);
      await loadData();
      onNotify?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to update stock.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (item: InventoryItem) => {
    if (!window.confirm(`Remove inventory item "${item.itemName}" (${item.itemCode})?`)) return;
    await api.deleteInventoryItem(item.id);
    await loadData();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* KPI Valuation Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Active SKUs / Parts</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">{valuation.totalItems}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Low Stock Alerts</p>
            <p
              className={`text-2xl font-extrabold mt-1 ${
                valuation.lowStockCount > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {valuation.lowStockCount}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Inventory Cost Valuation</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">
              {formatIndianCurrency(valuation.totalPurchaseValue)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Inventory Selling Valuation</p>
            <p className="text-2xl font-extrabold text-blue-700 mt-1">
              {formatIndianCurrency(valuation.totalSellingValue)}
            </p>
          </div>
        </div>

        {/* Header & Controls */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Package className="w-5 h-5 text-blue-600" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Inventory &amp; HVAC Spare Parts Control
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('items')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    activeTab === 'items'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Stock Register ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ledger')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    activeTab === 'ledger'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Movement Ledger ({movements.length})
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'items' && (
              <>
                <div className="relative w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search code, item, model..."
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
                >
                  <option value="all">All Categories</option>
                  {INVENTORY_CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={e => setLowStockOnly(e.target.checked)}
                  />
                  <span>Low Stock Only</span>
                </label>
              </>
            )}

            <button
              type="button"
              onClick={openNewItem}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Add Part / Item
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
            {error}
          </div>
        )}

        {activeTab === 'items' ? (
          loading ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
              Loading inventory catalog...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-xs">
              <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-800">No inventory items found</h3>
              <p className="text-xs text-slate-500 mt-1">
                Add copper pipes, refrigerants, PCBs, or spare parts to track warehouse stock &amp; valuation.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                      <th className="py-3 px-4">Code &amp; Item</th>
                      <th className="py-3 px-4">Category &amp; HSN</th>
                      <th className="py-3 px-4 text-right">Stock / Min</th>
                      <th className="py-3 px-4 text-right">Purchase / Sell (₹)</th>
                      <th className="py-3 px-4 text-right">Valuation</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredItems.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{item.itemName}</div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                            {item.itemCode}
                            {item.manufacturer ? ` · ${item.manufacturer}` : ''}
                            {item.model ? ` (${item.model})` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {item.category}
                          </span>
                          <span className="block text-[10.5px] font-mono text-slate-500 mt-0.5">
                            HSN: {item.hsnCode} · GST {item.gstRate}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {item.isLowStock && (
                              <span title="Below minimum stock" className="inline-flex">
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                              </span>
                            )}
                            <span
                              className={`font-extrabold text-sm ${
                                item.isLowStock ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {item.currentStock} {item.unit}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-slate-500">Min: {item.minimumStock}</div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div>{formatIndianCurrency(item.purchasePrice)}</div>
                          <div className="text-[11px] text-slate-500">
                            Sell: {formatIndianCurrency(item.sellingPrice)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {formatIndianCurrency(item.stockValuePurchase)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenMovement(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded text-[11px] font-semibold"
                            >
                              <ArrowUpDown className="w-3 h-3" /> Stock +/-
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditItem(item)}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded"
                              title="Edit item"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item)}
                                className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded"
                                title="Delete item (Admin Only)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                  <th className="py-3 px-4">Date &amp; User</th>
                  <th className="py-3 px-4">Part / SKU</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Stock Change</th>
                  <th className="py-3 px-4">Ref / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map(m => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-900">
                        {new Date(m.createdAt).toLocaleString()}
                      </span>
                      <span className="block text-[10.5px] text-slate-500">By {m.createdBy || '-'}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-semibold text-slate-900">{m.itemName}</span>
                      <span className="block font-mono text-[10.5px] text-slate-500">{m.itemCode}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.movementType === 'Stock In' || m.movementType === 'Purchase'
                            ? 'bg-emerald-100 text-emerald-800'
                            : m.movementType === 'Adjustment'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {m.movementType}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold">{m.quantity}</td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {m.previousStock} -&gt; <strong>{m.newStock}</strong>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {m.referenceId ? `[${m.referenceId}] ` : ''}
                      {m.notes || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingItem ? `Edit Part — ${editingItem.itemCode}` : 'Add Spare Part / Inventory SKU'}
              </h3>
              <button onClick={() => setItemModalOpen(false)} className="text-slate-300 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SKU / Code (Auto if blank)</label>
                  <input
                    type="text"
                    disabled={Boolean(editingItem)}
                    value={itemForm.itemCode}
                    onChange={e => setItemForm({ ...itemForm, itemCode: e.target.value })}
                    placeholder="Auto CC-PART-001"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono uppercase disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Item / Part Name *</label>
                  <input
                    type="text"
                    required
                    value={itemForm.itemName}
                    onChange={e => setItemForm({ ...itemForm, itemName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={itemForm.category}
                    onChange={e => setItemForm({ ...itemForm, category: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {INVENTORY_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Brand / Make</label>
                  <input
                    type="text"
                    value={itemForm.manufacturer}
                    onChange={e => setItemForm({ ...itemForm, manufacturer: e.target.value })}
                    placeholder="Mitsubishi Electric"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Model / Spec</label>
                  <input
                    type="text"
                    value={itemForm.model}
                    onChange={e => setItemForm({ ...itemForm, model: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    value={itemForm.unit}
                    onChange={e => setItemForm({ ...itemForm, unit: e.target.value })}
                    placeholder="Nos / Kg / Mtr"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">HSN Code</label>
                  <input
                    type="text"
                    value={itemForm.hsnCode}
                    onChange={e => setItemForm({ ...itemForm, hsnCode: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Purchase Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemForm.purchasePrice}
                    onChange={e => setItemForm({ ...itemForm, purchasePrice: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Selling Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemForm.sellingPrice}
                    onChange={e => setItemForm({ ...itemForm, sellingPrice: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {!editingItem && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Opening Stock</label>
                    <input
                      type="number"
                      step="0.01"
                      value={itemForm.currentStock}
                      onChange={e => setItemForm({ ...itemForm, currentStock: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Alert Stock</label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemForm.minimumStock}
                    onChange={e => setItemForm({ ...itemForm, minimumStock: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className={editingItem ? 'col-span-2' : ''}>
                  <label className="block font-semibold text-slate-700 mb-1">Rack / Location</label>
                  <input
                    type="text"
                    value={itemForm.location}
                    onChange={e => setItemForm({ ...itemForm, location: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="px-4 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold flex items-center gap-1"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save SKU
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Movement Modal */}
      {movementItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Stock Movement — {movementItem.itemCode}</h3>
                <p className="text-[11px] text-slate-400">
                  {movementItem.itemName} (Current: {movementItem.currentStock} {movementItem.unit})
                </p>
              </div>
              <button onClick={() => setMovementItem(null)} className="text-slate-300 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordMovement} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Movement Type</label>
                <select
                  value={movementForm.movementType}
                  onChange={e =>
                    setMovementForm({
                      ...movementForm,
                      movementType: e.target.value as StockMovementType,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  {STOCK_MOVEMENT_TYPES.map(mt => (
                    <option key={mt} value={mt}>{mt}</option>
                  ))}
                </select>
                {movementForm.movementType === 'Adjustment' && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Adjustment sets the exact new stock count directly.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {movementForm.movementType === 'Adjustment' ? 'New Stock Level *' : 'Quantity *'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={movementForm.quantity}
                    onChange={e => setMovementForm({ ...movementForm, quantity: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit Cost (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={movementForm.unitCost}
                    onChange={e => setMovementForm({ ...movementForm, unitCost: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Reference Ticket / PO No (Optional)
                </label>
                <input
                  type="text"
                  value={movementForm.referenceId}
                  onChange={e => setMovementForm({ ...movementForm, referenceId: e.target.value })}
                  placeholder="e.g. CC-SR-001 or PO-123"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={movementForm.notes}
                  onChange={e => setMovementForm({ ...movementForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMovementItem(null)}
                  className="px-4 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold"
                >
                  Confirm Stock Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
