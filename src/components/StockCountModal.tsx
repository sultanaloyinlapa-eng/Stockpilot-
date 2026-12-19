import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Minus, Plus, ScanBarcode, Search, X } from 'lucide-react';
import type { Product } from '../lib/types';
import { applyStockCountAdjustments } from '../lib/store';
import { formatNaira } from '../lib/whatsapp';
import { extractFirebaseErrorMessage } from '../lib/firebase';
import BarcodeScannerModal from './BarcodeScannerModal';

export default function StockCountModal({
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
  const [search, setSearch] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of products) init[p.id] = p.quantity;
    return init;
  });
  const [saving, setSaving] = useState(false);

  const changes = useMemo(() => {
    return products
      .map((p) => {
        const counted = counts[p.id] ?? p.quantity;
        const diff = counted - p.quantity;
        return { product: p, counted, diff, valueDiff: diff * p.purchaseCost };
      })
      .filter((entry) => entry.diff !== 0);
  }, [products, counts]);

  const shortageValue = changes
    .filter((c) => c.diff < 0)
    .reduce((sum, c) => sum + Math.abs(c.valueDiff), 0);
  const overageValue = changes
    .filter((c) => c.diff > 0)
    .reduce((sum, c) => sum + c.valueDiff, 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const diff = (counts[p.id] ?? p.quantity) - p.quantity;
      if (onlyChanged && diff === 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, search, onlyChanged, counts]);

  const setCount = (productId: string, val: number) => {
    const safe = Number.isFinite(val) ? Math.min(1_000_000, Math.max(0, Math.round(val))) : 0;
    setCounts((prev) => ({ ...prev, [productId]: safe }));
  };

  const handleBarcodeScan = (code: string) => {
    setScannerOpen(false);
    const match = products.find((p) => p.barcode && p.barcode.toLowerCase() === code.toLowerCase());
    if (match) {
      setSearch(match.name);
      showToast(`Found ${match.name} — enter physical count`, 'success');
    } else {
      showToast(`No product with barcode ${code}`, 'error');
    }
  };

  const handleApply = async () => {
    if (changes.length === 0) {
      showToast('No stock differences found to apply.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await applyStockCountAdjustments(
        businessId,
        changes.map((c) => ({ product: c.product, countedQty: c.counted }))
      );
      await onSaved();
      showToast(`Adjusted stock for ${updated} item${updated === 1 ? '' : 's'}!`, 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-xl h-[92vh] sm:h-auto sm:max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Phone Stock-Count Audit</h3>
              <p className="text-[11px] text-slate-500">Count shelves and fix shortages in one tap</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100 space-y-3 shrink-0">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item or barcode..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={onlyChanged}
                onChange={(e) => setOnlyChanged(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              Show changed only ({changes.length})
            </label>
            <div className="flex gap-3 tabular-nums font-bold">
              {shortageValue > 0 && <span className="text-red-600">Short: -{formatNaira(shortageValue)}</span>}
              {overageValue > 0 && <span className="text-emerald-700">Over: +{formatNaira(overageValue)}</span>}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No matching products to count.</p>
          ) : (
            filtered.map((p) => {
              const counted = counts[p.id] ?? p.quantity;
              const diff = counted - p.quantity;
              return (
                <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      App: <strong>{p.quantity}</strong> pcs
                      {diff !== 0 && (
                        <span className={`ml-2 font-bold ${diff < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                          ({diff > 0 ? `+${diff} over` : `${diff} short`})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCount(p.id, counted - 1)}
                      className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center hover:bg-slate-200"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={counted}
                      onChange={(e) => setCount(p.id, Number(e.target.value || 0))}
                      className={`w-16 py-1.5 text-center text-xs font-extrabold rounded-lg border tabular-nums ${
                        diff < 0
                          ? 'border-red-400 bg-red-50 text-red-700'
                          : diff > 0
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setCount(p.id, counted + 1)}
                      className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center hover:bg-slate-200"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex gap-2.5 shrink-0">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || changes.length === 0}
            onClick={handleApply}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Applying…' : `Apply ${changes.length} Adjustment${changes.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan Item to Count"
          onScan={handleBarcodeScan}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
