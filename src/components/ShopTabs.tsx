import React, { useMemo, useState } from 'react';
import {
  Boxes,
  Plus,
  Search,
  Trash2,
  Edit3,
  Truck,
  Phone,
  Mail,
  MapPin,
  Banknote,
  Download,
  FileText,
  Upload,
  Globe,
  ExternalLink,
  CheckCircle2,
  Clock,
  X,
  AlertTriangle,
  Sparkles,
  Store,
  ClipboardList,
  Wallet,
  Lock,
  TrendingUp,
  PackageX,
  Landmark,
  ClipboardCheck,
  DatabaseBackup,
  Crown,
  ArrowRight,
  Users,
  UserCheck,
  CalendarClock
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  BUSINESS_TYPES,
  EXPENSE_CATEGORIES,
  type Business,
  type BusinessType,
  type CashierProfile,
  type Expense,
  type ExpenseCategory,
  type Product,
  type RepaymentMethod,
  type Sale,
  type SaleItem,
  type StockMovement,
  type Supplier,
  type SupplierPayment,
  type SupplierPurchase
} from '../lib/types';
import {
  bulkImportProducts,
  deleteExpense,
  fetchAllWorkspaceForBackup,
  hashCashierPin,
  hashPrivacyPin,
  recordSupplierPayment,
  recordSupplierPurchase,
  restoreBackupToCloud,
  saveExpense,
  saveSupplier,
  updateBusiness,
  type ShopBackupFile
} from '../lib/store';
import {
  formatNaira,
  formatStockDisplay,
  getDaysUntilDate,
  isExpiredDate,
  isExpiringSoonDate,
  toLocalDateKey,
  toLocalMonthKey
} from '../lib/whatsapp';
import { extractFirebaseErrorMessage } from '../lib/firebase';
import {
  getEffectivePlan,
  hasPlanAccess,
  isTrialEligible,
  maxCashiersForPlan,
  PLAN_MAP,
  STARTER_TRIAL_DAYS,
  type FeatureGateKey
} from '../lib/plans';
import { PWAInstallButton, CheckUpdatesButton } from './PWAInstall';
import { PinUnlockGate } from './PrivacyPinModal';
import FaqSection from './FaqSection';

const EXPENSE_COLORS = ['#16A34A', '#0EA5E9', '#D97706', '#DC2626', '#6366F1', '#0D9488', '#64748B'];

// ==================== INVENTORY TAB ====================
export function InventoryTab({
  products,
  stockMovements,
  canStockCount = true,
  canWhatsappRestock = true,
  canTrackExpiry = true,
  onRequireUpgrade,
  onAdjustProduct,
  onOpenQuickAdjust,
  onOpenRestockOrder,
  onOpenStockCount
}: {
  products: Product[];
  stockMovements: StockMovement[];
  canStockCount?: boolean;
  canWhatsappRestock?: boolean;
  canTrackExpiry?: boolean;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onAdjustProduct: (product: Product) => void;
  onOpenQuickAdjust: () => void;
  onOpenRestockOrder?: () => void;
  onOpenStockCount?: () => void;
}) {
  const [filterType, setFilterType] = useState('all');
  const [search, setSearch] = useState('');

  const totalUnits = products.reduce((sum, p) => sum + p.quantity, 0);
  const lowStockCount = products.filter((p) => p.quantity > 0 && p.quantity <= p.minStockLevel).length;
  const outOfStockCount = products.filter((p) => p.quantity === 0).length;
  const totalValuation = products.reduce((sum, p) => sum + p.quantity * p.purchaseCost, 0);
  const expiryWatchlist = useMemo(() => {
    if (!canTrackExpiry) return [];
    return products
      .filter((p) => p.quantity > 0 && (isExpiredDate(p.expiryDate) || isExpiringSoonDate(p.expiryDate, 30)))
      .sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));
  }, [products, canTrackExpiry]);

  const filteredMovements = useMemo(() => {
    return stockMovements.filter((m) => {
      if (filterType !== 'all' && m.type !== filterType) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return m.productName.toLowerCase().includes(q) || m.note.toLowerCase().includes(q);
    });
  }, [stockMovements, filterType, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Inventory Control</h3>
          <p className="text-xs text-slate-500">Live stock counts, restocks, damaged items, and audit history</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onOpenStockCount && (
            <button
              type="button"
              onClick={() => {
                if (!canStockCount) {
                  onRequireUpgrade?.('stock_count');
                  return;
                }
                onOpenStockCount();
              }}
              disabled={canStockCount && products.length === 0}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 ${
                canStockCount
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {canStockCount ? <ClipboardCheck className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5 text-amber-600" />}
              Stock Count
              {!canStockCount && <span className="text-[10px] text-amber-700 font-bold">(Business)</span>}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenQuickAdjust}
            disabled={products.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Adjust / Restock
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Units in Stock</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {totalUnits.toLocaleString('en-NG')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Low Stock Items</p>
          <p className="text-xl sm:text-2xl font-bold text-amber-600 tabular-nums mt-1">{lowStockCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Out of Stock</p>
          <p className="text-xl sm:text-2xl font-bold text-red-600 tabular-nums mt-1">{outOfStockCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Stock Value (Cost)</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {formatNaira(totalValuation)}
          </p>
        </div>
      </div>

      {/* Low Stock Quick Restock */}
      {products.some((p) => p.quantity <= p.minStockLevel) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Items Needing Restock
            </div>
            {onOpenRestockOrder && (
              <button
                type="button"
                onClick={() => {
                  if (!canWhatsappRestock) {
                    onRequireUpgrade?.('whatsapp_share');
                    return;
                  }
                  onOpenRestockOrder();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  canWhatsappRestock
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
                }`}
              >
                {canWhatsappRestock ? (
                  <ClipboardList className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                )}
                Send WhatsApp Order List
                {!canWhatsappRestock && <span className="text-[10px]">(Starter)</span>}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {products
              .filter((p) => p.quantity <= p.minStockLevel)
              .slice(0, 6)
              .map((p) => (
                <div
                  key={p.id}
                  className="bg-white border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                    <p className="text-[11px] text-amber-700">
                      {formatStockDisplay(p)} (min {p.minStockLevel})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAdjustProduct(p)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 shrink-0"
                  >
                    Restock
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Expiry Watchlist (Starter+) */}
      {canTrackExpiry && expiryWatchlist.length > 0 && (
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-900 font-bold text-sm">
              <CalendarClock className="w-4 h-4 text-red-600" />
              Shelf-Life Watchlist ({expiryWatchlist.length})
            </div>
            <span className="text-[11px] font-medium text-red-700">Expired or within 30 days</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {expiryWatchlist.slice(0, 6).map((p) => {
              const days = getDaysUntilDate(p.expiryDate);
              const expired = days !== null && days < 0;
              return (
                <div
                  key={p.id}
                  className="bg-white border border-red-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                    <p className={`text-[11px] font-semibold ${expired ? 'text-red-600' : 'text-amber-700'}`}>
                      {expired ? `Expired (${p.expiryDate})` : days === 0 ? 'Expires today' : `Expires in ${days}d (${p.expiryDate})`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAdjustProduct(p)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50 shrink-0"
                  >
                    Write Off
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Movement History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">Stock Movement History</h4>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product or note..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Types</option>
              <option value="purchase">Purchase / Restock</option>
              <option value="sale">Sale</option>
              <option value="damaged">Damaged</option>
              <option value="returned">Returned</option>
              <option value="adjustment">Adjustment</option>
            </select>
          </div>
        </div>

        {filteredMovements.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            <Boxes className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            No stock movements recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Product</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Change</th>
                  <th className="py-3 px-4 font-semibold">Qty Flow</th>
                  <th className="py-3 px-4 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleString('en-NG', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{m.productName}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wide ${
                          m.type === 'purchase' || m.type === 'returned'
                            ? 'text-emerald-700'
                            : m.type === 'damaged'
                            ? 'text-red-600'
                            : m.type === 'sale'
                            ? 'text-sky-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {m.type}
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 font-bold tabular-nums ${
                        m.quantityChange >= 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                      {m.previousQty} → {m.newQty}
                    </td>
                    <td className="py-3 px-4 text-slate-500 max-w-[200px] truncate">{m.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ==================== EXPENSES TAB ====================
export function ExpensesTab({
  expenses,
  businessId,
  onSaved,
  onDeleteClick,
  showToast
}: {
  expenses: Expense[];
  businessId: string;
  onSaved: () => Promise<void>;
  onDeleteClick: (title: string, msg: string, fn: () => Promise<void>) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('all');

  const todayStr = toLocalDateKey();
  const monthPrefix = toLocalMonthKey();

  const todaysTotal = expenses
    .filter((e) => e.expenseDate === todayStr)
    .reduce((sum, e) => sum + e.amount, 0);
  const monthlyTotal = expenses
    .filter((e) => e.expenseDate.startsWith(monthPrefix))
    .reduce((sum, e) => sum + e.amount, 0);
  const totalAll = expenses.reduce((sum, e) => sum + e.amount, 0);

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return expenses;
    return expenses.filter((e) => e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Operating Expenses</h3>
          <p className="text-xs text-slate-500">Track shop costs deducted from gross profit to calculate real net profit</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
        >
          <Plus className="w-4 h-4" />
          Record Expense
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Today&apos;s Expenses</p>
          <p className="text-2xl font-bold text-red-600 tabular-nums mt-1">{formatNaira(todaysTotal)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">This Month</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{formatNaira(monthlyTotal)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">All-Time Expenses</p>
          <p className="text-2xl font-bold text-slate-700 tabular-nums mt-1">{formatNaira(totalAll)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h4 className="text-sm font-bold text-slate-900">Expense Log</h4>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No expenses recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((exp) => (
              <div key={exp.id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{exp.category}</span>
                    <span>·</span>
                    <span className="tabular-nums">{exp.expenseDate}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-1 truncate">
                    {exp.description || exp.category}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <p className="text-sm font-bold text-red-600 tabular-nums">{formatNaira(exp.amount)}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(exp);
                      setModalOpen(true);
                    }}
                    className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onDeleteClick('Delete Expense', `Delete ${exp.category} expense of ${formatNaira(exp.amount)}?`, async () => {
                        await deleteExpense(businessId, exp.id);
                        await onSaved();
                        showToast('Expense deleted', 'success');
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalOpen && (
        <ExpenseModal
          businessId={businessId}
          expense={editing}
          onClose={() => setModalOpen(false)}
          onSaved={async () => {
            setModalOpen(false);
            await onSaved();
            showToast(editing ? 'Expense updated' : 'Expense recorded', 'success');
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}

function ExpenseModal({
  businessId,
  expense,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  expense: Expense | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category || 'Transportation');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [description, setDescription] = useState(expense?.description || '');
  const [expenseDate, setExpenseDate] = useState(expense?.expenseDate || toLocalDateKey());
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveExpense(businessId, {
        id: expense?.id,
        category,
        amount: Number(amount),
        description,
        expenseDate
      });
      await onSaved();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h4 className="text-base font-bold text-slate-900">{expense ? 'Edit Expense' : 'Record Expense'}</h4>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₦) *</label>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-bold tabular-nums border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Fuel for shop generator"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==================== SUPPLIERS TAB ====================
export function SuppliersTab({
  suppliers,
  supplierPurchases,
  supplierPayments,
  products,
  businessId,
  onDataChanged,
  showToast
}: {
  suppliers: Supplier[];
  supplierPurchases: SupplierPurchase[];
  supplierPayments: SupplierPayment[];
  products: Product[];
  businessId: string;
  onDataChanged: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [purchaseSupplier, setPurchaseSupplier] = useState<Supplier | null>(null);
  const [paySupplier, setPaySupplier] = useState<Supplier | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);

  const selected = suppliers.find((s) => s.id === selectedSupplierId) || null;
  const totalPayable = suppliers.reduce((sum, s) => sum + s.outstandingBalance, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Suppliers & Payables</h3>
          <p className="text-xs text-slate-500">Manage wholesale contacts, restock invoices, and balances you owe</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingSupplier(null);
            setShowSupplierForm(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
        >
          <Plus className="w-4 h-4" />
          Add Supplier
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Suppliers</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{suppliers.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Outstanding Payables</p>
          <p className="text-2xl font-bold text-amber-600 tabular-nums mt-1">{formatNaira(totalPayable)}</p>
        </div>
      </div>

      {suppliers.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
          <Truck className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-900">No suppliers added yet</p>
          <p className="text-xs text-slate-500">Add your distributors or wholesalers to log restocks and track credit balances.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {suppliers.map((sup) => (
            <div key={sup.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSupplierId(sup.id)}
                  className="text-left min-w-0 flex-1"
                >
                  <h4 className="text-sm font-bold text-slate-900 truncate">{sup.name}</h4>
                  <div className="flex flex-wrap gap-3 text-xs text-slate-500 mt-1">
                    {sup.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {sup.phone}
                      </span>
                    )}
                    {sup.email && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                        <Mail className="w-3 h-3" />
                        {sup.email}
                      </span>
                    )}
                    {sup.address && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                        <MapPin className="w-3 h-3" />
                        {sup.address}
                      </span>
                    )}
                  </div>
                </button>
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-slate-500">Balance Due</p>
                  <p
                    className={`text-base font-bold tabular-nums ${
                      sup.outstandingBalance > 0 ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {formatNaira(sup.outstandingBalance)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPurchaseSupplier(sup)}
                  className="flex-1 py-2 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Log Purchase
                </button>
                {sup.outstandingBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => setPaySupplier(sup)}
                    className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    Pay Balance
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingSupplier(sup);
                    setShowSupplierForm(true);
                  }}
                  className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Supplier History Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full overflow-y-auto shadow-2xl p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900">{selected.name}</h4>
                <p className="text-xs text-slate-500">Outstanding: {formatNaira(selected.outstandingBalance)}</p>
              </div>
              <button type="button" onClick={() => setSelectedSupplierId(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Purchases</h5>
              <div className="space-y-2">
                {supplierPurchases.filter((p) => p.supplierId === selected.id).map((p) => (
                  <div key={p.id} className="p-3 border border-slate-200 rounded-xl flex justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{p.note || 'Restock invoice'}</p>
                      <p className="text-slate-400">{p.purchaseDate}</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-bold text-slate-900">{formatNaira(p.totalAmount)}</p>
                      <p className="text-red-600">Due: {formatNaira(p.balanceDue)}</p>
                    </div>
                  </div>
                ))}
                {supplierPurchases.filter((p) => p.supplierId === selected.id).length === 0 && (
                  <p className="text-xs text-slate-500">No purchases logged yet.</p>
                )}
              </div>
            </div>
            <div>
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Payments</h5>
              <div className="space-y-2">
                {supplierPayments.filter((p) => p.supplierId === selected.id).map((p) => (
                  <div key={p.id} className="p-3 border border-slate-200 rounded-xl flex justify-between text-xs">
                    <div>
                      <p className="font-semibold text-emerald-700">+{formatNaira(p.amount)}</p>
                      <p className="text-slate-400">{p.paymentMethod} • {p.paymentDate}</p>
                    </div>
                    <Banknote className="w-4 h-4 text-emerald-500" />
                  </div>
                ))}
                {supplierPayments.filter((p) => p.supplierId === selected.id).length === 0 && (
                  <p className="text-xs text-slate-500">No payments logged yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showSupplierForm && (
        <SupplierFormModal
          businessId={businessId}
          supplier={editingSupplier}
          onClose={() => setShowSupplierForm(false)}
          onSaved={async () => {
            setShowSupplierForm(false);
            await onDataChanged();
            showToast(editingSupplier ? 'Supplier updated' : 'Supplier added', 'success');
          }}
          showToast={showToast}
        />
      )}

      {purchaseSupplier && (
        <SupplierPurchaseModal
          businessId={businessId}
          supplier={purchaseSupplier}
          products={products}
          onClose={() => setPurchaseSupplier(null)}
          onSaved={async () => {
            setPurchaseSupplier(null);
            await onDataChanged();
            showToast('Purchase recorded', 'success');
          }}
          showToast={showToast}
        />
      )}

      {paySupplier && (
        <SupplierPaymentModal
          businessId={businessId}
          supplier={paySupplier}
          onClose={() => setPaySupplier(null)}
          onSaved={async () => {
            setPaySupplier(null);
            await onDataChanged();
            showToast('Supplier payment recorded', 'success');
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}

function SupplierFormModal({
  businessId,
  supplier,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  supplier: Supplier | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [name, setName] = useState(supplier?.name || '');
  const [phone, setPhone] = useState(supplier?.phone || '');
  const [email, setEmail] = useState(supplier?.email || '');
  const [address, setAddress] = useState(supplier?.address || '');
  const [outstandingBalance, setOutstandingBalance] = useState(String(supplier?.outstandingBalance ?? 0));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSupplier(businessId, {
        id: supplier?.id,
        name,
        phone,
        email,
        address,
        outstandingBalance: Number(outstandingBalance || 0)
      });
      await onSaved();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h4 className="text-base font-bold text-slate-900">{supplier ? 'Edit Supplier' : 'Add Supplier'}</h4>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Supplier Name *" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone Number" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Address" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Market / Warehouse Address" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Opening Balance Owed (₦)</label>
            <input type="number" min="0" step="any" value={outstandingBalance} onChange={(e) => setOutstandingBalance(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          </div>
          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              {saving ? 'Saving…' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SupplierPurchaseModal({
  businessId,
  supplier,
  products,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  supplier: Supplier;
  products: Product[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [totalAmount, setTotalAmount] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [productId, setProductId] = useState('');
  const [restockQty, setRestockQty] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const product = products.find((p) => p.id === productId) || null;
      await recordSupplierPurchase(businessId, {
        supplier,
        totalAmount: Number(totalAmount),
        amountPaid: Number(amountPaid || 0),
        note,
        product,
        restockQty: Number(restockQty || 0)
      });
      await onSaved();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h4 className="text-base font-bold text-slate-900">Purchase from {supplier.name}</h4>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Total Invoice (₦) *</label>
              <input type="number" required min="1" step="any" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Amount Paid (₦)</label>
              <input type="number" min="0" step="any" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
            </div>
          </div>
          {products.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Link Product (Optional)</label>
                <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full px-2.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white">
                  <option value="">No restock link</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Qty</label>
                <input type="number" min="0" value={restockQty} onChange={(e) => setRestockQty(e.target.value)} placeholder="0" className="w-full px-3 py-2.5 text-xs border border-slate-300 rounded-xl" />
              </div>
            </div>
          )}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note / Invoice ref" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              {saving ? 'Saving…' : 'Log Purchase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SupplierPaymentModal({
  businessId,
  supplier,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  supplier: Supplier;
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [amount, setAmount] = useState(String(supplier.outstandingBalance));
  const [method, setMethod] = useState<RepaymentMethod>('Bank Transfer');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await recordSupplierPayment(businessId, {
        supplier,
        amount: Number(amount),
        paymentMethod: method,
        note
      });
      await onSaved();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h4 className="text-base font-bold text-slate-900">Pay {supplier.name}</h4>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Amount (₦) — Owed {formatNaira(supplier.outstandingBalance)}</label>
            <input type="number" required min="1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2.5 text-sm font-bold border border-slate-300 rounded-xl" />
          </div>
          <select value={method} onChange={(e) => setMethod(e.target.value as RepaymentMethod)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white">
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Cash">Cash</option>
            <option value="POS">POS</option>
          </select>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Payment note" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              {saving ? 'Paying…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==================== REPORTS TAB ====================
export function ReportsTab({
  business,
  sales,
  saleItems,
  expenses,
  products,
  privacyLocked = false,
  onUnlocked,
  onOpenDailyClosing,
  onAdjustProduct
}: {
  business: Business;
  sales: Sale[];
  saleItems: SaleItem[];
  expenses: Expense[];
  products: Product[];
  privacyLocked?: boolean;
  onUnlocked?: () => void;
  onOpenDailyClosing?: () => void;
  onAdjustProduct?: (p: Product) => void;
}) {
  const [dateRange, setDateRange] = useState<'today' | '7days' | 'month' | 'all'>('month');

  const isInRange = (iso: string) => {
    if (dateRange === 'all') return true;
    const itemKey = toLocalDateKey(iso);
    const todayKey = toLocalDateKey();
    if (dateRange === 'today') return itemKey === todayKey;
    if (dateRange === '7days') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 6);
      return itemKey >= toLocalDateKey(start);
    }
    return toLocalMonthKey(iso) === toLocalMonthKey();
  };

  const activeSales = useMemo(() => sales.filter((s) => s.status !== 'voided'), [sales]);
  const activeSaleIds = useMemo(() => new Set(activeSales.map((s) => s.id)), [activeSales]);

  const filteredSales = useMemo(() => activeSales.filter((s) => isInRange(s.createdAt)), [activeSales, dateRange]);
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isInRange(e.expenseDate || e.createdAt)),
    [expenses, dateRange]
  );
  const filteredSaleIds = useMemo(() => new Set(filteredSales.map((s) => s.id)), [filteredSales]);

  const revenue = filteredSales.reduce((sum, s) => sum + s.totalAmount, 0);
  const cogs = saleItems
    .filter((i) => filteredSaleIds.has(i.saleId))
    .reduce((sum, i) => sum + i.unitCostSnapshot * i.quantity, 0);
  const grossProfit = revenue - cogs;
  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = grossProfit - totalExpenses;
  const inventoryValuation = products.reduce((sum, p) => sum + p.quantity * p.purchaseCost, 0);

  // 30-day Dead Stock insights (in-stock items with zero active sales in last 30 days)
  const deadStockProducts = useMemo(() => {
    const cutoff = Date.now() - 30 * 86400000;
    const saleDateById = new Map<string, number>();
    for (const s of activeSales) {
      saleDateById.set(s.id, new Date(s.createdAt).getTime());
    }
    const lastSaleByProduct = new Map<string, number>();
    for (const item of saleItems) {
      if (!activeSaleIds.has(item.saleId)) continue;
      const t = saleDateById.get(item.saleId) || 0;
      if (t > (lastSaleByProduct.get(item.productId) || 0)) {
        lastSaleByProduct.set(item.productId, t);
      }
    }
    return products
      .filter((p) => p.quantity > 0 && (lastSaleByProduct.get(p.id) || 0) < cutoff)
      .map((p) => {
        const lastSoldAt = lastSaleByProduct.get(p.id) || 0;
        const daysSince = lastSoldAt ? Math.floor((Date.now() - lastSoldAt) / 86400000) : null;
        return {
          product: p,
          cashTiedUp: p.quantity * p.purchaseCost,
          daysSince
        };
      })
      .sort((a, b) => b.cashTiedUp - a.cashTiedUp);
  }, [products, activeSales, activeSaleIds, saleItems]);

  // Top Profit Margin products
  const topMarginProducts = useMemo(() => {
    return products
      .filter((p) => p.sellingPrice > 0)
      .map((p) => {
        const unitProfit = p.sellingPrice - p.purchaseCost;
        const marginPct = (unitProfit / p.sellingPrice) * 100;
        return {
          product: p,
          unitProfit,
          marginPct,
          potentialProfit: unitProfit * Math.max(0, p.quantity)
        };
      })
      .sort((a, b) => b.marginPct - a.marginPct)
      .slice(0, 6);
  }, [products]);

  const barData = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; profit: number }>();
    for (const s of filteredSales) {
      const key = toLocalDateKey(s.createdAt);
      const prev = map.get(key) || { label: key.slice(5), revenue: 0, profit: 0 };
      prev.revenue += s.totalAmount;
      prev.profit += s.totalAmount - s.totalCost;
      map.set(key, prev);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => val);
  }, [filteredSales]);

  const expensePieData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filteredExpenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.amount);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredExpenses]);

  const staffBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    for (const s of filteredSales) {
      const name = (s.cashierName || business.ownerName || 'Owner').trim();
      const prev = map.get(name) || { name, count: 0, total: 0 };
      prev.count += 1;
      prev.total += s.totalAmount;
      map.set(name, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredSales, business.ownerName]);

  const exportCsv = () => {
    const rows: (string | number)[][] = [
      ['Receipt Number', 'Served By', 'Customer Name', 'Payment Method', 'Revenue (NGN)', 'COGS (NGN)', 'Gross Profit (NGN)', 'Balance Due (NGN)', 'Date'],
      ...filteredSales.map((s) => [
        s.receiptNumber,
        s.cashierName || business.ownerName || 'Owner',
        s.customerName,
        s.paymentMethod,
        s.totalAmount,
        s.totalCost,
        s.totalAmount - s.totalCost,
        s.balanceDue,
        s.createdAt
      ])
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smstocks_report_${dateRange}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (privacyLocked && business.privacyPinHash) {
    return (
      <PinUnlockGate
        title="Financial Reports Locked"
        description="Enter your 4-digit owner PIN to view profits, expenses, dead stock, and margin reports."
        businessId={business.id}
        pinHash={business.privacyPinHash}
        onUnlocked={() => onUnlocked?.()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Financial Reports</h3>
          <p className="text-xs text-slate-500">Exact profit formulas computed from your live cloud sales and expenses</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: 'today', label: 'Today' },
              { id: '7days', label: '7D' },
              { id: 'month', label: 'Month' },
              { id: 'all', label: 'All' }
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateRange(opt.id as 'today' | '7days' | 'month' | 'all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  dateRange === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {onOpenDailyClosing && (
            <button
              type="button"
              onClick={onOpenDailyClosing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              <Wallet className="w-3.5 h-3.5" />
              Daily Close (WA)
            </button>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Revenue</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">{formatNaira(revenue)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">COGS</p>
          <p className="text-xl font-bold text-slate-700 tabular-nums mt-1">{formatNaira(cogs)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Gross Profit</p>
          <p className="text-xl font-bold text-emerald-700 tabular-nums mt-1">{formatNaira(grossProfit)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Expenses</p>
          <p className="text-xl font-bold text-red-600 tabular-nums mt-1">{formatNaira(totalExpenses)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Net Profit</p>
          <p className={`text-xl font-bold tabular-nums mt-1 ${netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {formatNaira(netProfit)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Stock Valuation</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">{formatNaira(inventoryValuation)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Revenue vs Gross Profit</h4>
          {barData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              Record sales to view performance chart.
            </div>
          ) : (
            <div className="h-56 min-w-0 min-h-[224px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown) => formatNaira(Number(val))} />
                  <Bar dataKey="revenue" name="Revenue" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name="Gross Profit" fill="#16A34A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Expenses Breakdown</h4>
          {expensePieData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No expenses in this period.
            </div>
          ) : (
            <div className="h-56 min-w-0 min-h-[224px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={expensePieData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={72} paddingAngle={2}>
                    {expensePieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={EXPENSE_COLORS[idx % EXPENSE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: unknown) => formatNaira(Number(val))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Sales by Staff / Cashier */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-700" />
            <h4 className="text-sm font-bold text-slate-900">Sales by Staff / Cashier</h4>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
            {staffBreakdown.length} active seller{staffBreakdown.length === 1 ? '' : 's'}
          </span>
        </div>
        {staffBreakdown.length === 0 ? (
          <p className="p-4 text-xs text-slate-500 text-center">No sales recorded in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-semibold">Staff / Cashier</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Sales</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Avg Ticket</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Total Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffBreakdown.map((st) => (
                  <tr key={st.name} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-900">{st.name}</td>
                    <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">{st.count}</td>
                    <td className="py-2.5 px-4 text-right text-slate-600 tabular-nums">
                      {formatNaira(st.count > 0 ? st.total / st.count : 0)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-extrabold text-emerald-700 tabular-nums">
                      {formatNaira(st.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 30-Day Dead Stock & Top Margin Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <PackageX className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">30-Day Dead Stock</h4>
                <p className="text-[11px] text-slate-500">In-stock items with zero sales in the last 30 days</p>
              </div>
            </div>
            <span className="text-xs font-extrabold text-amber-700 tabular-nums shrink-0">
              {deadStockProducts.length}
            </span>
          </div>
          {deadStockProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No slow-moving stock — every product sold recently or is empty.</p>
          ) : (
            <>
              <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between text-xs">
                <span className="text-amber-800 font-medium">Cash tied up in dead stock</span>
                <span className="font-extrabold text-amber-900 tabular-nums">
                  {formatNaira(deadStockProducts.reduce((s, d) => s + d.cashTiedUp, 0))}
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {deadStockProducts.slice(0, 8).map((d) => (
                  <div key={d.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{d.product.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatStockDisplay(d.product)} • {d.daysSince !== null ? `Last sold ${d.daysSince}d ago` : 'Never sold yet'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-amber-700 tabular-nums">{formatNaira(d.cashTiedUp)}</span>
                      {onAdjustProduct && (
                        <button
                          type="button"
                          onClick={() => onAdjustProduct(d.product)}
                          className="px-2 py-1 rounded-md border border-slate-200 text-[10px] font-semibold hover:bg-slate-50"
                        >
                          Adjust
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Top Profit Margin Products</h4>
              <p className="text-[11px] text-slate-500">Highest % profit per item sold</p>
            </div>
          </div>
          {topMarginProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Add products with cost &amp; selling prices to see margins.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {topMarginProducts.map((m) => (
                <div key={m.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{m.product.name}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Cost {formatNaira(m.product.purchaseCost)} → Sell {formatNaira(m.product.sellingPrice)}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className={`font-extrabold ${m.marginPct >= 25 ? 'text-emerald-700' : m.marginPct >= 0 ? 'text-slate-900' : 'text-red-600'}`}>
                      {m.marginPct.toFixed(1)}%
                    </p>
                    <p className="text-[10px] text-slate-500">+{formatNaira(m.unitProfit)} / pc</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ==================== DOCS & RESEARCH TAB ====================
export function AiAdvisorTab({
  businessId,
  onProductsImported,
  showToast
}: {
  businessId: string;
  onProductsImported: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('Extract every product with purchase cost, selling price, and quantity.');
  const [docLoading, setDocLoading] = useState(false);
  const [docResult, setDocResult] = useState<string | null>(null);
  const [extractedProducts, setExtractedProducts] = useState<any[]>([]);
  const [importing, setImporting] = useState(false);

  const [researchQuery, setResearchQuery] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchStatus, setResearchStatus] = useState('');
  const [researchReport, setResearchReport] = useState('');
  const [citations, setCitations] = useState<any[]>([]);

  const handleAnalyze = async (extractMode: boolean) => {
    if (!selectedFile) {
      showToast('Please select a file first.', 'error');
      return;
    }
    setDocLoading(true);
    setDocResult(null);
    setExtractedProducts([]);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(selectedFile);
      });

      const res = await fetch('/api/gemini/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'application/octet-stream',
          fileData: base64,
          prompt,
          extractProducts: extractMode
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Document analysis failed');
      if (!data) throw new Error('Unexpected response from document analyzer.');
      if (extractMode && Array.isArray(data.extractedProducts)) {
        setExtractedProducts(data.extractedProducts);
        setDocResult(
          data.analysis ||
            `Extracted ${data.extractedProducts.length} products ready to import into your cloud inventory.`
        );
      } else {
        setDocResult(data.analysis || 'Analysis complete.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error analyzing file', 'error');
    } finally {
      setDocLoading(false);
    }
  };

  const handleImportExtracted = async () => {
    if (!extractedProducts.length) return;
    setImporting(true);
    try {
      const count = await bulkImportProducts(businessId, extractedProducts);
      setExtractedProducts([]);
      await onProductsImported();
      showToast(`Saved ${count} products to your cloud inventory!`, 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleDeepResearch = async () => {
    if (!researchQuery.trim()) return;
    setResearchLoading(true);
    setResearchReport('');
    setCitations([]);
    setResearchStatus('Starting market research…');
    try {
      const res = await fetch('/api/gemini/deep-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: researchQuery })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Unable to start research');
      const id = data?.interactionId;
      if (!id) throw new Error('Could not obtain research job ID.');
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const pollRes = await fetch(`/api/gemini/deep-research/${encodeURIComponent(id)}`);
        const pollData = await pollRes.json().catch(() => null);
        if (!pollRes.ok) throw new Error(pollData?.error || 'Research failed');
        if (!pollData) continue;
        if (pollData.status === 'failed') {
          throw new Error(pollData.error?.message || 'Research agent failed');
        }
        if (pollData.status === 'completed' || pollData.research) {
          setResearchReport(pollData.research || 'No findings returned.');
          setCitations(pollData.citations || []);
          setResearchStatus('');
          break;
        }
        const latestStep =
          Array.isArray(pollData.progressSteps) && pollData.progressSteps.length > 0
            ? pollData.progressSteps[pollData.progressSteps.length - 1]
            : `Researching… (${i * 3}s)`;
        setResearchStatus(latestStep);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Research failed', 'error');
      setResearchStatus('');
    } finally {
      setResearchLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Upload Supplier Invoice or Stock Sheet</h3>
            <p className="text-xs text-slate-500">PDF, Excel, Word, CSV, or photo — extract products directly into inventory</p>
          </div>
        </div>

        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-6 cursor-pointer hover:border-emerald-400 bg-slate-50/50 transition-colors">
          <Upload className="w-6 h-6 text-slate-400 mb-2" />
          <span className="text-xs font-semibold text-slate-700">
            {selectedFile ? selectedFile.name : 'Tap to choose file or take invoice photo'}
          </span>
          <input
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt,image/*"
            className="hidden"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
          />
        </label>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={docLoading || !selectedFile}
            onClick={() => handleAnalyze(true)}
            className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {docLoading ? 'Reading file…' : 'Extract Products'}
          </button>
          <button
            type="button"
            disabled={docLoading || !selectedFile}
            onClick={() => handleAnalyze(false)}
            className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
          >
            Summarize Only
          </button>
        </div>

        {docResult && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap">
            {docResult}
          </div>
        )}

        {extractedProducts.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">{extractedProducts.length} Products Ready</p>
              <button
                type="button"
                disabled={importing}
                onClick={handleImportExtracted}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                {importing ? 'Importing…' : 'Import All to Cloud'}
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {extractedProducts.map((p, i) => (
                <div key={i} className="px-3 py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">{p.name}</span>
                  <span className="text-slate-500 tabular-nums">
                    Qty: {p.quantity || 0} • Cost: {formatNaira(p.purchaseCost || 0)} • Sell: {formatNaira(p.sellingPrice || 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Wholesale Market Research</h3>
            <p className="text-xs text-slate-500">Research Nigerian supplier pricing, trends, and restock strategies</p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={researchQuery}
            onChange={(e) => setResearchQuery(e.target.value)}
            placeholder="e.g. Current wholesale price of Indomie carton in Lagos"
            className="flex-1 px-3 py-2.5 text-sm border border-slate-300 rounded-xl"
          />
          <button
            type="button"
            disabled={researchLoading || !researchQuery.trim()}
            onClick={handleDeepResearch}
            className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            {researchLoading ? 'Researching…' : 'Run Research'}
          </button>
        </div>
        {researchStatus && (
          <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 animate-pulse" />
            {researchStatus}
          </p>
        )}
        {researchReport && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap space-y-3">
            <div>{researchReport}</div>
            {citations.length > 0 && (
              <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
                {citations
                  .filter((c: any) => {
                    const rawUrl = typeof c === 'string' ? c : c?.url;
                    return (
                      typeof rawUrl === 'string' &&
                      (rawUrl.startsWith('https://') || rawUrl.startsWith('http://'))
                    );
                  })
                  .map((c: any, idx: number) => (
                    <a
                      key={idx}
                      href={typeof c === 'string' ? c : c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {c?.title || `Source ${idx + 1}`}
                    </a>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ==================== SETTINGS TAB ====================
export function SettingsTab({
  business,
  privacyLocked = false,
  onUnlocked,
  onLockNow,
  onProfileUpdated,
  onDataRestored,
  onRequireUpgrade,
  onGoToUpgrade,
  onStartTrial,
  showToast
}: {
  business: Business;
  privacyLocked?: boolean;
  onUnlocked?: () => void;
  onLockNow?: () => void;
  onProfileUpdated: (next: Business) => void;
  onDataRestored?: () => Promise<void>;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onGoToUpgrade?: () => void;
  onStartTrial?: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const effectivePlan = getEffectivePlan(business);
  const canPrivacyPin = hasPlanAccess(effectivePlan, 'business');
  const canJsonBackup = hasPlanAccess(effectivePlan, 'business');
  const canReceiptFooter = hasPlanAccess(effectivePlan, 'premium');
  const trialEligible = isTrialEligible(business);

  const [ownerName, setOwnerName] = useState(business.ownerName);
  const [name, setName] = useState(business.name);
  const [businessType, setBusinessType] = useState<BusinessType>(business.businessType);
  const [phone, setPhone] = useState(business.phone);
  const [address, setAddress] = useState(business.address);
  const [bankName, setBankName] = useState(business.bankName || '');
  const [accountNumber, setAccountNumber] = useState(business.accountNumber || '');
  const [accountName, setAccountName] = useState(business.accountName || '');
  const [receiptFooter, setReceiptFooter] = useState(business.receiptFooter || '');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setOwnerName(business.ownerName);
    setName(business.name);
    setBusinessType(business.businessType);
    setPhone(business.phone);
    setAddress(business.address);
    setBankName(business.bankName || '');
    setAccountNumber(business.accountNumber || '');
    setAccountName(business.accountName || '');
    setReceiptFooter(business.receiptFooter || '');
  }, [
    business.id,
    business.ownerName,
    business.name,
    business.businessType,
    business.phone,
    business.address,
    business.bankName,
    business.accountNumber,
    business.accountName,
    business.receiptFooter
  ]);

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const [cashierNameInput, setCashierNameInput] = useState('');
  const [cashierPinInput, setCashierPinInput] = useState('');
  const [cashierBusy, setCashierBusy] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);

  const [exportingBackup, setExportingBackup] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<ShopBackupFile | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);

  const handleExportBackup = async () => {
    setExportingBackup(true);
    try {
      const payload = await fetchAllWorkspaceForBackup(business);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = toLocalDateKey();
      a.download = `smstocks-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Full shop backup downloaded!', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setExportingBackup(false);
    }
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as ShopBackupFile;
        if (
          !parsed ||
          (parsed.app !== 'SM-STOCKS' && parsed.app !== 'StockPilot') ||
          !parsed.data ||
          typeof parsed.data !== 'object'
        ) {
          showToast('That file is not a valid SM-STOCKS JSON backup.', 'error');
          return;
        }
        setPendingBackup(parsed);
      } catch {
        showToast('Could not read JSON backup file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setRestoringBackup(true);
    try {
      const counts = await restoreBackupToCloud(business.id, pendingBackup);
      setPendingBackup(null);
      if (pendingBackup.business) {
        onProfileUpdated({
          ...business,
          ...(pendingBackup.business.name ? { name: pendingBackup.business.name } : {}),
          ...(pendingBackup.business.ownerName ? { ownerName: pendingBackup.business.ownerName } : {}),
          ...(pendingBackup.business.businessType ? { businessType: pendingBackup.business.businessType } : {}),
          ...(pendingBackup.business.phone !== undefined ? { phone: pendingBackup.business.phone } : {}),
          ...(pendingBackup.business.address !== undefined ? { address: pendingBackup.business.address } : {}),
          ...(pendingBackup.business.bankName !== undefined ? { bankName: pendingBackup.business.bankName } : {}),
          ...(pendingBackup.business.accountNumber !== undefined ? { accountNumber: pendingBackup.business.accountNumber } : {}),
          ...(pendingBackup.business.accountName !== undefined ? { accountName: pendingBackup.business.accountName } : {}),
          ...(pendingBackup.business.receiptFooter !== undefined ? { receiptFooter: pendingBackup.business.receiptFooter } : {})
        });
      }
      await onDataRestored?.();
      showToast(
        `Restored ${counts.products} products, ${counts.customers} customers, ${counts.sales} new sales!`,
        'success'
      );
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updates = {
        ownerName,
        name,
        businessType,
        phone,
        address,
        bankName,
        accountNumber,
        accountName,
        receiptFooter: canReceiptFooter ? receiptFooter : business.receiptFooter || ''
      };
      await updateBusiness(business.id, updates);
      onProfileUpdated({ ...business, ...updates });
      showToast('Shop profile & bank details saved', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.length !== 4 || newPin !== confirmPin) {
      showToast('Enter matching 4-digit PIN numbers.', 'error');
      return;
    }
    setPinBusy(true);
    try {
      const pinHash = await hashPrivacyPin(business.id, newPin);
      await updateBusiness(business.id, { privacyPinHash: pinHash });
      onProfileUpdated({ ...business, privacyPinHash: pinHash });
      setNewPin('');
      setConfirmPin('');
      showToast('Owner privacy PIN saved! Tap Lock anytime to hide costs & profits.', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setPinBusy(true);
    try {
      await updateBusiness(business.id, { privacyPinHash: '' });
      onProfileUpdated({ ...business, privacyPinHash: '' });
      showToast('Owner PIN lock turned off.', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setPinBusy(false);
    }
  };

  const cashiers = business.cashiers || [];
  const maxCashiers = maxCashiersForPlan(effectivePlan);

  const handleAddCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (maxCashiers === 0) {
      onRequireUpgrade?.('cashier_pins');
      return;
    }
    const cleanName = cashierNameInput.trim().slice(0, 80);
    if (!cleanName) {
      showToast('Enter a cashier name.', 'error');
      return;
    }
    if (cashierPinInput.length !== 4) {
      showToast('Enter a 4-digit PIN for the cashier.', 'error');
      return;
    }
    if (cashiers.length >= maxCashiers) {
      if (effectivePlan === 'starter') {
        onRequireUpgrade?.('cashier_pins');
      } else {
        showToast(`Maximum of ${maxCashiers} cashier profiles reached.`, 'error');
      }
      return;
    }
    setCashierBusy(true);
    try {
      const id = `csh_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const pinHash = await hashCashierPin(business.id, id, cashierPinInput);
      const next: CashierProfile[] = [
        ...cashiers,
        {
          id,
          name: cleanName,
          pinHash,
          active: true,
          createdAt: new Date().toISOString()
        }
      ];
      await updateBusiness(business.id, { cashiers: next });
      onProfileUpdated({ ...business, cashiers: next });
      setCashierNameInput('');
      setCashierPinInput('');
      showToast(`Added cashier "${cleanName}"!`, 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setCashierBusy(false);
    }
  };

  const handleToggleCashier = async (cashierId: string) => {
    setCashierBusy(true);
    try {
      const next = cashiers.map((c) => (c.id === cashierId ? { ...c, active: !c.active } : c));
      await updateBusiness(business.id, { cashiers: next });
      onProfileUpdated({ ...business, cashiers: next });
      showToast('Cashier status updated', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setCashierBusy(false);
    }
  };

  const handleRemoveCashier = async (cashierId: string) => {
    setCashierBusy(true);
    try {
      const next = cashiers.filter((c) => c.id !== cashierId);
      await updateBusiness(business.id, { cashiers: next });
      onProfileUpdated({ ...business, cashiers: next });
      showToast('Cashier profile removed', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setCashierBusy(false);
    }
  };

  if (privacyLocked && business.privacyPinHash) {
    return (
      <PinUnlockGate
        title="Settings Locked"
        description="Enter your 4-digit owner PIN to edit bank account details, shop info, or PIN lock."
        businessId={business.id}
        pinHash={business.privacyPinHash}
        onUnlocked={() => onUnlocked?.()}
      />
    );
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Business Profile &amp; Bank Details</h3>
            <p className="text-xs text-slate-500">Signed in as {business.ownerEmail} • Single-owner workspace</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Name</label>
              <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop / Business Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Business Type</label>
              <select value={businessType} onChange={(e) => setBusinessType(e.target.value as BusinessType)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white">
                {BUSINESS_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Phone (printed on receipts)</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 0803 000 0000" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street address, area, city" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-700" />
              <div>
                <p className="text-xs font-bold text-slate-900">Bank Account for Transfers</p>
                <p className="text-[11px] text-slate-500">Shown on printed receipts, WhatsApp messages &amp; debt reminders</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Bank (e.g. Moniepoint)"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="10-digit Account No."
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg tabular-nums"
              />
              <input
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Account Name"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Custom Receipt Footer / Thank-You Note
              </label>
              {!canReceiptFooter && (
                <span className="text-[10px] font-bold text-amber-700">Premium Feature</span>
              )}
            </div>
            {canReceiptFooter ? (
              <>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  placeholder="e.g. Thank you for patronizing us! Goods sold in good condition are not returnable."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl resize-none"
                />
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Printed at the bottom of receipts and included on WhatsApp receipt messages.
                </p>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onRequireUpgrade?.('custom_receipt_footer')}
                className="w-full p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-between gap-2 text-left hover:bg-slate-100"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800">Add a custom receipt thank-you &amp; return policy</p>
                  <p className="text-[11px] text-slate-500">Available on Premium (₦10,000/month)</p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-700 shrink-0">
                  <Lock className="w-3 h-3 text-amber-600" />
                  Unlock
                </span>
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </form>
      </div>

      {/* Direct Link to OPay Upgrade Screen */}
      <div className="bg-white border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">
              Current Plan: {PLAN_MAP[effectivePlan].name}
            </p>
            <p className="text-xs text-slate-500">
              Transfer via OPay, submit payment requests, and view your subscription validity.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {trialEligible && onStartTrial && (
            <button
              type="button"
              disabled={startingTrial}
              onClick={async () => {
                setStartingTrial(true);
                try {
                  await onStartTrial();
                } finally {
                  setStartingTrial(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              {startingTrial ? 'Starting…' : `${STARTER_TRIAL_DAYS}-Day Free Trial`}
            </button>
          )}
          <button
            type="button"
            onClick={() => onGoToUpgrade?.()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shrink-0"
          >
            Open OPay Upgrade
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Owner Privacy PIN Lock */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Owner Privacy PIN {!canPrivacyPin && <span className="text-[11px] font-bold text-amber-700">• Business</span>}
              </h3>
              <p className="text-xs text-slate-500">
                {business.privacyPinHash
                  ? 'Active — hides cost prices, profits, reports & settings when locked'
                  : 'Protect cost prices, profits & settings when handing your phone to someone'}
              </p>
            </div>
          </div>
          {business.privacyPinHash && onLockNow && (
            <button
              type="button"
              onClick={onLockNow}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold shrink-0"
            >
              Lock Now
            </button>
          )}
        </div>

        {canPrivacyPin ? (
          <>
            <form onSubmit={handleSavePin} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={business.privacyPinHash ? 'New 4-digit PIN' : 'Set 4-digit PIN'}
                className="px-3 py-2 text-xs border border-slate-300 rounded-xl tracking-widest font-bold"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Confirm PIN"
                className="px-3 py-2 text-xs border border-slate-300 rounded-xl tracking-widest font-bold"
              />
              <button
                type="submit"
                disabled={pinBusy || newPin.length !== 4 || newPin !== confirmPin}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                {pinBusy ? 'Saving…' : business.privacyPinHash ? 'Update PIN' : 'Enable PIN'}
              </button>
            </form>

            {business.privacyPinHash && (
              <button
                type="button"
                disabled={pinBusy}
                onClick={handleDisablePin}
                className="text-xs font-semibold text-red-600 hover:underline"
              >
                Turn off PIN lock
              </button>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-xs text-slate-600">
              Upgrade to Business (₦5,000/mo) to lock cost prices and profits behind your 4-digit PIN.
            </span>
            <div className="flex items-center gap-2">
              {business.privacyPinHash && (
                <button
                  type="button"
                  disabled={pinBusy}
                  onClick={handleDisablePin}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Turn off PIN
                </button>
              )}
              <button
                type="button"
                onClick={() => onRequireUpgrade?.('privacy_pin')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                <Lock className="w-3 h-3" />
                Unlock PIN Lock
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Counter Cashier PIN Profiles */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Counter Cashiers (4-Digit Staff PINs)
                {maxCashiers === 0 && <span className="text-[11px] font-bold text-amber-700"> • Starter+</span>}
              </h3>
              <p className="text-xs text-slate-500">
                Let staff check out customers &amp; track per-cashier sales while hiding cost prices &amp; owner profits.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold text-slate-500 tabular-nums shrink-0">
            {cashiers.length}/{maxCashiers}
          </span>
        </div>

        {maxCashiers === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-xs text-slate-600">
              Upgrade to Starter (₦2,000/mo) for 2 counter cashiers, or Business (₦5,000/mo) for up to 10 staff PINs.
            </span>
            <button
              type="button"
              onClick={() => onRequireUpgrade?.('cashier_pins')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Unlock Cashier PINs
            </button>
          </div>
        ) : (
          <>
            {!business.privacyPinHash && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Set an Owner Privacy PIN above so cashiers cannot switch back to Owner Mode without your PIN.
              </div>
            )}

            {cashiers.length >= maxCashiers && effectivePlan === 'starter' && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <span>Starter allows up to 2 cashiers. Need up to 10 staff profiles?</span>
                <button
                  type="button"
                  onClick={() => onRequireUpgrade?.('cashier_pins')}
                  className="font-bold text-emerald-700 hover:underline"
                >
                  Upgrade to Business →
                </button>
              </div>
            )}

            <form onSubmit={handleAddCashier} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                maxLength={80}
                value={cashierNameInput}
                onChange={(e) => setCashierNameInput(e.target.value)}
                placeholder="Cashier name (e.g. Tunde)"
                className="px-3 py-2 text-xs border border-slate-300 rounded-xl"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={cashierPinInput}
                onChange={(e) => setCashierPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4-digit PIN"
                className="px-3 py-2 text-xs border border-slate-300 rounded-xl tracking-widest font-bold"
              />
              <button
                type="submit"
                disabled={cashierBusy || !cashierNameInput.trim() || cashierPinInput.length !== 4 || cashiers.length >= maxCashiers}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {cashierBusy ? 'Saving…' : 'Add Cashier'}
              </button>
            </form>
          </>
        )}

        {cashiers.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {cashiers.map((c) => (
              <div key={c.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <UserCheck className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {c.active ? 'Active • Can sign in at counter' : 'Paused • Sign-in disabled'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={cashierBusy}
                    onClick={() => handleToggleCashier(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                      c.active
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {c.active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    disabled={cashierBusy}
                    onClick={() => handleRemoveCashier(c.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                    title="Remove cashier"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full Shop Backup & Restore (JSON) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <DatabaseBackup className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Full Shop Backup &amp; Restore {!canJsonBackup && <span className="text-[11px] font-bold text-amber-700">• Business</span>}
            </h3>
            <p className="text-xs text-slate-500">
              Download all products, sales, customers, suppliers, and expenses as one JSON file, or restore anytime.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exportingBackup}
            onClick={() => {
              if (!canJsonBackup) {
                onRequireUpgrade?.('json_backup');
                return;
              }
              void handleExportBackup();
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50"
          >
            {canJsonBackup ? <Download className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
            {exportingBackup ? 'Preparing Backup…' : 'Export Full Backup (.json)'}
          </button>
          {canJsonBackup ? (
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4" />
              Restore from Backup (.json)
              <input type="file" accept=".json,application/json" className="hidden" onChange={handleSelectBackupFile} />
            </label>
          ) : (
            <button
              type="button"
              onClick={() => onRequireUpgrade?.('json_backup')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50"
            >
              <Lock className="w-3.5 h-3.5 text-amber-600" />
              Restore from Backup (.json)
            </button>
          )}
        </div>

        {pendingBackup && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
            <div>
              <p className="text-xs font-bold text-amber-900">
                Ready to restore backup from{' '}
                {pendingBackup.exportedAt ? new Date(pendingBackup.exportedAt).toLocaleString('en-NG') : 'file'}
              </p>
              <p className="text-[11px] text-amber-800 mt-1">
                {pendingBackup.data.products?.length || 0} products • {pendingBackup.data.sales?.length || 0} sales •{' '}
                {pendingBackup.data.customers?.length || 0} customers • {pendingBackup.data.suppliers?.length || 0} suppliers •{' '}
                {pendingBackup.data.expenses?.length || 0} expenses. Existing records are safely merged without deleting history.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingBackup(null)}
                className="flex-1 py-2 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoringBackup}
                onClick={handleConfirmRestore}
                className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                {restoringBackup ? 'Restoring…' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Install Phone App, Offline Mode &amp; Auto-Updates</h3>
        <p className="text-xs text-slate-600">
          Add SM-STOCKS to your phone home screen so it opens full-screen like a native app. New updates are checked automatically in the background and refreshed for you whenever you&apos;re online.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-full sm:w-auto sm:min-w-[180px]">
            <PWAInstallButton />
          </div>
          <CheckUpdatesButton />
        </div>
      </div>

      <FaqSection compact />
    </div>
  );
}
