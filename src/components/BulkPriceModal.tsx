import React, { useMemo, useState } from 'react';
import { Percent, X, Check } from 'lucide-react';
import type { Product } from '../lib/types';
import { batchUpdateProductPrices } from '../lib/store';
import { formatNaira } from '../lib/whatsapp';
import { extractFirebaseErrorMessage } from '../lib/firebase';

export default function BulkPriceModal({
  businessId,
  products,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  products: Product[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products]
  );

  const [scope, setScope] = useState<'all' | 'category' | 'custom'>('all');
  const [category, setCategory] = useState(categories[0] || '');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(products.map((p) => p.id)));
  const [mode, setMode] = useState<'percent' | 'fixed'>('percent');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('increase');
  const [amountInput, setAmountInput] = useState('10');
  const [roundTo, setRoundTo] = useState<0 | 10 | 50 | 100>(50);
  const [applyToPack, setApplyToPack] = useState(true);
  const [applyToCost, setApplyToCost] = useState(false);
  const [saving, setSaving] = useState(false);

  const targetProducts = useMemo(() => {
    if (scope === 'category') return products.filter((p) => p.category === category);
    if (scope === 'custom') return products.filter((p) => selectedIds.has(p.id));
    return products;
  }, [products, scope, category, selectedIds]);

  const parsedAmount = Number(amountInput);
  const numericValue = Number.isFinite(parsedAmount)
    ? Math.min(100_000_000, Math.max(0, parsedAmount))
    : 0;
  const signedValue = direction === 'increase' ? numericValue : -numericValue;

  const calcNewPrice = (oldVal: number): number => {
    if (numericValue === 0) return oldVal;
    const raw = mode === 'percent' ? oldVal * (1 + signedValue / 100) : oldVal + signedValue;
    const clamped = Math.max(0, raw);
    if (roundTo > 0) return Math.max(0, Math.round(clamped / roundTo) * roundTo);
    return Math.max(0, Math.round(clamped));
  };

  const previewRows = useMemo(() => {
    return targetProducts.map((p) => {
      const hasPack = Number(p.unitsPerPack || 0) > 1 && Number(p.packPrice || 0) > 0;
      const newSelling = calcNewPrice(p.sellingPrice);
      const newCost = applyToCost ? calcNewPrice(p.purchaseCost) : p.purchaseCost;
      const newPack = hasPack && applyToPack ? calcNewPrice(Number(p.packPrice || 0)) : p.packPrice;
      const changed =
        newSelling !== p.sellingPrice ||
        (applyToCost && newCost !== p.purchaseCost) ||
        (hasPack && applyToPack && newPack !== p.packPrice);
      return { product: p, hasPack, newSelling, newCost, newPack, changed };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetProducts, mode, signedValue, roundTo, applyToPack, applyToCost]);

  const changedRows = previewRows.filter((r) => r.changed);

  const toggleProduct = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApply = async () => {
    if (changedRows.length === 0) {
      showToast('No price changes to apply.', 'error');
      return;
    }
    setSaving(true);
    try {
      const count = await batchUpdateProductPrices(
        businessId,
        changedRows.map((r) => ({
          productId: r.product.id,
          sellingPrice: r.newSelling,
          ...(applyToCost ? { purchaseCost: r.newCost } : {}),
          ...(r.hasPack && applyToPack && r.newPack !== undefined ? { packPrice: r.newPack } : {})
        }))
      );
      await onSaved();
      showToast(`Updated prices for ${count} product${count === 1 ? '' : 's'}!`, 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
              <Percent className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Bulk Price Update</h3>
              <p className="text-[11px] text-slate-500">Adjust prices across many items at once</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Scope */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Which products?</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'all', label: `All (${products.length})` },
                { id: 'category', label: 'Category' },
                { id: 'custom', label: `Pick (${selectedIds.size})` }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id as 'all' | 'category' | 'custom')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    scope === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {scope === 'category' && (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c} ({products.filter((p) => p.category === c).length})
                  </option>
                ))}
              </select>
            )}
            {scope === 'custom' && (
              <div className="border border-slate-200 rounded-xl max-h-36 overflow-y-auto divide-y divide-slate-100">
                {products.map((p) => {
                  const checked = selectedIds.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleProduct(p.id)}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs hover:bg-slate-50"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            checked ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="truncate font-medium text-slate-800">{p.name}</span>
                      </span>
                      <span className="text-slate-500 tabular-nums shrink-0">{formatNaira(p.sellingPrice)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Adjustment Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Action</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'increase' | 'decrease')}
                className="w-full px-2.5 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white"
              >
                <option value="increase">Increase (+)</option>
                <option value="decrease">Decrease (-)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Type</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'percent' | 'fixed')}
                className="w-full px-2.5 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white"
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed (₦)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Amount ({mode === 'percent' ? '%' : '₦'})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-bold border border-slate-300 rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Round to</label>
              <select
                value={roundTo}
                onChange={(e) => setRoundTo(Number(e.target.value) as 0 | 10 | 50 | 100)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                <option value={0}>Exact ₦1</option>
                <option value={10}>Nearest ₦10</option>
                <option value={50}>Nearest ₦50</option>
                <option value={100}>Nearest ₦100</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={applyToPack}
                onChange={(e) => setApplyToPack(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              Also update carton / pack prices
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={applyToCost}
                onChange={(e) => setApplyToCost(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              Also update purchase costs
            </label>
          </div>

          {/* Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900">Live Preview</span>
              <span className="text-slate-500 tabular-nums">
                {changedRows.length} of {targetProducts.length} will change
              </span>
            </div>
            <div className="border border-slate-200 rounded-xl max-h-52 overflow-y-auto divide-y divide-slate-100 text-xs">
              {previewRows.length === 0 ? (
                <p className="p-4 text-center text-slate-500">Select at least one product.</p>
              ) : (
                previewRows.slice(0, 60).map((row) => (
                  <div key={row.product.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{row.product.name}</p>
                      {row.hasPack && applyToPack && (
                        <p className="text-[10px] text-sky-700 tabular-nums">
                          {row.product.packName || 'Carton'}: {formatNaira(Number(row.product.packPrice))} →{' '}
                          <strong>{formatNaira(Number(row.newPack))}</strong>
                        </p>
                      )}
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span className="text-slate-400 line-through mr-1.5">{formatNaira(row.product.sellingPrice)}</span>
                      <span className={`font-bold ${row.changed ? 'text-emerald-700' : 'text-slate-600'}`}>
                        {formatNaira(row.newSelling)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || changedRows.length === 0}
              onClick={handleApply}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Updating…' : `Apply to ${changedRows.length} Product${changedRows.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
