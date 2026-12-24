import React, { useMemo, useState } from 'react';
import {
  X,
  MessageCircle,
  Copy,
  Check,
  ClipboardList,
  Wallet,
  Lock
} from 'lucide-react';
import type {
  Business,
  CustomerPayment,
  Expense,
  Product,
  Sale,
  Supplier
} from '../lib/types';
import { getEffectivePlan, hasPlanAccess, type FeatureGateKey } from '../lib/plans';
import { updateBusiness } from '../lib/store';
import { extractFirebaseErrorMessage } from '../lib/firebase';
import {
  buildDailyClosingMessage,
  buildRestockOrderMessage,
  buildWhatsAppUrl,
  formatNaira,
  formatStockDisplay,
  toLocalDateKey,
  type DailyClosingSummary
} from '../lib/whatsapp';

// ==================== DAILY CLOSING SUMMARY MODAL ====================
export function DailyClosingModal({
  business,
  sales,
  expenses,
  customerPayments,
  products,
  privacyLocked = false,
  onBusinessUpdated,
  onRequireUpgrade,
  onClose
}: {
  business: Business;
  sales: Sale[];
  expenses: Expense[];
  customerPayments: CustomerPayment[];
  products: Product[];
  privacyLocked?: boolean;
  onBusinessUpdated?: (next: Business) => void;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onClose: () => void;
}) {
  const effectivePlan = getEffectivePlan(business);
  const canCashDrawer = hasPlanAccess(effectivePlan, 'premium');
  const canWhatsappShare = hasPlanAccess(effectivePlan, 'starter');
  const todayStr = toLocalDateKey();
  const savedTodayFloat =
    business.openingCashFloatDate === todayStr ? Number(business.openingCashFloat || 0) : 0;
  const [floatInput, setFloatInput] = useState(savedTodayFloat > 0 ? String(savedTodayFloat) : '');
  const [actualCashInput, setActualCashInput] = useState('');
  const [savingFloat, setSavingFloat] = useState(false);
  const [floatSavedMsg, setFloatSavedMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const openingFloat = Math.max(0, Number(floatInput || 0) || 0);
  const actualCashCounted =
    actualCashInput.trim() === '' ? null : Math.max(0, Number(actualCashInput) || 0);

  const handleSaveFloat = async () => {
    setSavingFloat(true);
    setFloatSavedMsg('');
    try {
      await updateBusiness(business.id, {
        openingCashFloat: openingFloat,
        openingCashFloatDate: todayStr
      });
      onBusinessUpdated?.({
        ...business,
        openingCashFloat: openingFloat,
        openingCashFloatDate: todayStr
      });
      setFloatSavedMsg('Saved');
      setTimeout(() => setFloatSavedMsg(''), 2000);
    } catch (err) {
      setFloatSavedMsg(extractFirebaseErrorMessage(err));
    } finally {
      setSavingFloat(false);
    }
  };

  const summary: DailyClosingSummary = useMemo(() => {
    const todaySales = sales.filter(
      (s) => s.status !== 'voided' && toLocalDateKey(s.createdAt) === todayStr
    );
    const todayExpenses = expenses.filter(
      (e) => (e.expenseDate || toLocalDateKey(e.createdAt)) === todayStr
    );
    const todayRepayments = customerPayments.filter(
      (p) =>
        (p.paymentDate || toLocalDateKey(p.createdAt)) === todayStr &&
        !p.note.startsWith('Deposit on credit receipt')
    );

    let cashTotal = 0;
    let transferTotal = 0;
    let posTotal = 0;
    let creditBalance = 0;
    let discounts = 0;
    let revenue = 0;
    let totalCost = 0;

    for (const s of todaySales) {
      revenue += s.totalAmount;
      totalCost += s.totalCost;
      discounts += Number(s.discountAmount || 0);
      if (s.paymentMethod === 'Cash') cashTotal += s.amountPaid;
      else if (s.paymentMethod === 'Bank Transfer') transferTotal += s.amountPaid;
      else if (s.paymentMethod === 'POS') posTotal += s.amountPaid;
      else if (s.paymentMethod === 'Split') {
        cashTotal += Number(s.splitCash || 0);
        transferTotal += Number(s.splitTransfer || 0);
        posTotal += Number(s.splitPos || 0);
      } else if (s.paymentMethod === 'Credit') {
        cashTotal += s.amountPaid;
        creditBalance += s.balanceDue;
      }
    }

    const debtCashToday = todayRepayments
      .filter((p) => p.paymentMethod === 'Cash')
      .reduce((sum, p) => sum + p.amount, 0);
    const debtCollectedToday = todayRepayments.reduce((sum, p) => sum + p.amount, 0);
    const expTotal = todayExpenses.reduce((sum, e) => sum + e.amount, 0);
    const grossProfit = revenue - totalCost;
    const netProfit = grossProfit - expTotal;
    const lowStockCount = products.filter((p) => p.quantity <= p.minStockLevel).length;

    const staffMap = new Map<string, { name: string; count: number; total: number }>();
    for (const s of todaySales) {
      const staffName = (s.cashierName || business.ownerName || 'Owner').trim();
      const prev = staffMap.get(staffName) || { name: staffName, count: 0, total: 0 };
      prev.count += 1;
      prev.total += s.totalAmount;
      staffMap.set(staffName, prev);
    }
    const staffBreakdown = Array.from(staffMap.values()).sort((a, b) => b.total - a.total);

    return {
      dateLabel: new Date().toLocaleDateString('en-NG', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }),
      salesCount: todaySales.length,
      revenue,
      discounts,
      openingFloat,
      cashTotal,
      transferTotal,
      posTotal,
      creditBalance,
      expenses: expTotal,
      estimatedDrawerCash: Math.max(0, openingFloat + cashTotal + debtCashToday - expTotal),
      actualCashCounted,
      grossProfit,
      netProfit,
      debtCollectedToday,
      debtCashToday,
      lowStockCount,
      staffBreakdown,
      privacyLocked
    };
  }, [sales, expenses, customerPayments, products, todayStr, openingFloat, actualCashCounted, business.ownerName, privacyLocked]);

  const drawerVariance =
    actualCashCounted !== null ? actualCashCounted - summary.estimatedDrawerCash : null;

  const message = buildDailyClosingMessage(business, summary);
  const waUrl = buildWhatsAppUrl(business.phone || '', message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">End-of-Day Closing Report</h3>
              <p className="text-[11px] text-slate-500">{summary.dateLabel}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] text-slate-500">Total Sales ({summary.salesCount})</p>
              <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">{formatNaira(summary.revenue)}</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <p className="text-[11px] text-emerald-700">Expected Drawer Cash</p>
              <p className="text-lg font-extrabold text-emerald-800 tabular-nums mt-0.5">
                {formatNaira(summary.estimatedDrawerCash)}
              </p>
            </div>
          </div>

          {/* Cash Drawer Float & Reconciliation (Premium) */}
          {canCashDrawer ? (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-700">Opening Cash Float (₦)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    value={floatInput}
                    onChange={(e) => setFloatInput(e.target.value)}
                    placeholder="0"
                    className="w-28 px-2.5 py-1.5 text-xs font-bold text-right bg-white border border-slate-300 rounded-lg tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={savingFloat}
                    onClick={handleSaveFloat}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[10px] font-bold hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingFloat ? '…' : floatSavedMsg === 'Saved' ? 'Saved' : 'Save'}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-700">Actual Cash Counted (₦)</label>
                <input
                  type="number"
                  min="0"
                  value={actualCashInput}
                  onChange={(e) => setActualCashInput(e.target.value)}
                  placeholder="Optional"
                  className="w-28 px-2.5 py-1.5 text-xs font-bold text-right bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              {drawerVariance !== null && (
                <div
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between tabular-nums ${
                    drawerVariance === 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : drawerVariance > 0
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  <span>Drawer Variance</span>
                  <span>
                    {drawerVariance === 0
                      ? 'Balanced (₦0)'
                      : drawerVariance > 0
                      ? `Over +${formatNaira(drawerVariance)}`
                      : `Short -${formatNaira(Math.abs(drawerVariance))}`}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onRequireUpgrade?.('cash_drawer')}
              className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-left hover:bg-slate-100"
            >
              <div>
                <p className="text-xs font-bold text-slate-900">Opening Cash Float &amp; Drawer Variance</p>
                <p className="text-[11px] text-slate-500">Count actual drawer cash and spot shortages automatically</p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-bold shrink-0">
                <Lock className="w-3 h-3" />
                Premium
              </span>
            </button>
          )}

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
            <div className="px-3.5 py-2.5 flex justify-between">
              <span className="text-slate-600">Opening Cash Float</span>
              <span className="font-bold tabular-nums">{formatNaira(summary.openingFloat)}</span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between">
              <span className="text-slate-600">Cash Sales</span>
              <span className="font-bold tabular-nums">{formatNaira(summary.cashTotal)}</span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between">
              <span className="text-slate-600">Bank Transfer</span>
              <span className="font-bold tabular-nums">{formatNaira(summary.transferTotal)}</span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between">
              <span className="text-slate-600">POS</span>
              <span className="font-bold tabular-nums">{formatNaira(summary.posTotal)}</span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between">
              <span className="text-slate-600">New Credit Issued</span>
              <span className="font-bold text-red-600 tabular-nums">{formatNaira(summary.creditBalance)}</span>
            </div>
            {summary.discounts > 0 && (
              <div className="px-3.5 py-2.5 flex justify-between">
                <span className="text-slate-600">Discounts Given</span>
                <span className="font-bold text-amber-600 tabular-nums">-{formatNaira(summary.discounts)}</span>
              </div>
            )}
            {summary.debtCollectedToday > 0 && (
              <div className="px-3.5 py-2.5 flex justify-between">
                <span className="text-slate-600">Debt Repayments Collected</span>
                <span className="font-bold text-emerald-700 tabular-nums">+{formatNaira(summary.debtCollectedToday)}</span>
              </div>
            )}
            <div className="px-3.5 py-2.5 flex justify-between">
              <span className="text-slate-600">Expenses Today</span>
              <span className="font-bold text-red-600 tabular-nums">-{formatNaira(summary.expenses)}</span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between bg-slate-50">
              <span className="font-bold text-slate-900">Net Profit Today</span>
              <span className={`font-extrabold tabular-nums ${privacyLocked ? 'text-slate-400' : summary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {privacyLocked ? '••••' : formatNaira(summary.netProfit)}
              </span>
            </div>
          </div>

          {summary.staffBreakdown && summary.staffBreakdown.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                Sales by Staff / Cashier
              </div>
              <div className="divide-y divide-slate-100">
                {summary.staffBreakdown.map((st) => (
                  <div key={st.name} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-700 truncate">
                      {st.name}{' '}
                      <span className="text-[11px] text-slate-400">
                        ({st.count} sale{st.count === 1 ? '' : 's'})
                      </span>
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums shrink-0">
                      {formatNaira(st.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2 pt-1">
            {canWhatsappShare ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                <MessageCircle className="w-4 h-4" />
                Send Closing Summary on WhatsApp
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onRequireUpgrade?.('whatsapp_share')}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                <Lock className="w-4 h-4" />
                Send Closing Summary on WhatsApp (Starter)
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Summary Copied!' : 'Copy Report Text'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== WHATSAPP RESTOCK ORDER LIST MODAL ====================
export function RestockOrderModal({
  business,
  products,
  suppliers,
  onClose
}: {
  business: Business;
  products: Product[];
  suppliers: Supplier[];
  onClose: () => void;
}) {
  const lowItems = useMemo(() => products.filter((p) => p.quantity <= p.minStockLevel), [products]);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [customPhone, setCustomPhone] = useState('');
  const [copied, setCopied] = useState(false);

  const [orderQtys, setOrderQtys] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of lowItems) {
      const perPack = Number(p.unitsPerPack || 0);
      const targetUnits = Math.max(p.minStockLevel * 2 - p.quantity, perPack > 1 ? perPack : 10);
      init[p.id] = perPack > 1 ? Math.max(1, Math.ceil(targetUnits / perPack)) : Math.max(1, targetUnits);
    }
    return init;
  });

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(lowItems.map((p) => p.id)));

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);
  const chosenItems = lowItems
    .filter((p) => selectedIds.has(p.id))
    .map((product) => {
      const perPack = Number(product.unitsPerPack || 0);
      return {
        product,
        orderQty: Math.max(1, Number(orderQtys[product.id] || 1)),
        unitLabel: perPack > 1 ? product.packName || 'Carton' : 'pc'
      };
    });

  const message = buildRestockOrderMessage(business, selectedSupplier?.name || '', chosenItems);
  const targetPhone = selectedSupplier?.phone || customPhone;
  const waUrl = buildWhatsAppUrl(targetPhone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">WhatsApp Restock Order</h3>
              <p className="text-[11px] text-slate-500">{lowItems.length} low / out-of-stock items detected</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {lowItems.length === 0 ? (
            <p className="text-sm text-slate-600 text-center py-6">
              All products are currently above their minimum stock level. Nothing to reorder right now!
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {suppliers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Choose Supplier</label>
                    <select
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="">Other / Manual Phone</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} {s.phone ? `(${s.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {!supplierId && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier WhatsApp #</label>
                    <input
                      type="tel"
                      value={customPhone}
                      onChange={(e) => setCustomPhone(e.target.value)}
                      placeholder="e.g. 0803 123 4567"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                    />
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {lowItems.map((p) => {
                  const perPack = Number(p.unitsPerPack || 0);
                  const unitLabel = perPack > 1 ? p.packName || 'Carton' : 'pcs';
                  const checked = selectedIds.has(p.id);
                  return (
                    <div key={p.id} className="p-3 flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(p.id)}
                        className="w-4 h-4 accent-emerald-600 rounded"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] text-amber-700">Now: {formatStockDisplay(p)}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="1"
                          disabled={!checked}
                          value={orderQtys[p.id] ?? 1}
                          onChange={(e) =>
                            setOrderQtys((prev) => ({ ...prev, [p.id]: Math.max(1, Number(e.target.value || 1)) }))
                          }
                          className="w-16 px-2 py-1.5 text-xs font-bold text-center border border-slate-300 rounded-lg tabular-nums disabled:opacity-40"
                        />
                        <span className="text-[11px] text-slate-500 w-12 truncate">{unitLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                {chosenItems.length > 0 ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Send Order ({chosenItems.length} items) on WhatsApp
                  </a>
                ) : (
                  <p className="text-xs text-center text-slate-500">Select at least 1 product above.</p>
                )}
                <button
                  type="button"
                  disabled={!chosenItems.length}
                  onClick={handleCopy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Order List Copied!' : 'Copy Order List'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
