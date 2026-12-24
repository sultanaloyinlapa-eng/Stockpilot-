import React, { useMemo, useState } from 'react';
import { Printer, Search, Tag, X } from 'lucide-react';
import type { Business, Product } from '../lib/types';
import { formatNaira } from '../lib/whatsapp';

export const PriceTagsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  business: Business;
  products: Product[];
}> = ({ open, onClose, business, products }) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showBarcode, setShowBarcode] = useState(true);
  const [showPackPrice, setShowPackPrice] = useState(true);
  const [copiesMap, setCopiesMap] = useState<Record<string, number>>({});

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(products.map((p) => p.category || 'General')))],
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && (p.category || 'General') !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const selectedEntries = useMemo(() => {
    const list: Array<{ product: Product; copies: number }> = [];
    for (const p of products) {
      const count = copiesMap[p.id] || 0;
      if (count > 0) list.push({ product: p, copies: count });
    }
    return list;
  }, [products, copiesMap]);

  const totalTags = selectedEntries.reduce((acc, item) => acc + item.copies, 0);

  if (!open) return null;

  const setCopies = (productId: string, value: number) => {
    const clamped = Math.max(0, Math.min(24, Math.round(value || 0)));
    setCopiesMap((prev) => {
      const next = { ...prev };
      if (clamped <= 0) delete next[productId];
      else next[productId] = clamped;
      return next;
    });
  };

  const selectAllVisible = () => {
    setCopiesMap((prev) => {
      const next = { ...prev };
      for (const p of filtered.slice(0, 60)) {
        if (!next[p.id]) next[p.id] = 1;
      }
      return next;
    });
  };

  const expandedTags = selectedEntries.flatMap(({ product, copies }) =>
    Array.from({ length: copies }, (_, idx) => ({ product, key: `${product.id}-${idx}` }))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Tag className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Printable Shelf Price Tags</h2>
              <p className="text-xs text-slate-500">Pick products to print clean price labels for shelves</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="no-print grid gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3 sm:grid-cols-12 sm:items-center">
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products or barcode..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? 'All Categories' : c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-4 sm:justify-end">
            <button
              type="button"
              onClick={selectAllVisible}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Select Visible
            </button>
            <button
              type="button"
              onClick={() => setCopiesMap({})}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-5 border-b border-slate-100 px-5 py-2.5 text-xs text-slate-600">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showBarcode}
              onChange={(e) => setShowBarcode(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Show SKU / Barcode
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showPackPrice}
              onChange={(e) => setShowPackPrice(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Show Carton / Pack Price
          </label>
          <span className="ml-auto font-semibold text-slate-900 tabular-nums">
            {totalTags} label{totalTags === 1 ? '' : 's'} ready
          </span>
        </div>

        <div className="grid flex-1 overflow-y-auto md:grid-cols-2">
          <div className="no-print max-h-[45vh] overflow-y-auto border-b border-slate-200 p-4 md:max-h-none md:border-b-0 md:border-r">
            <div className="space-y-2">
              {filtered.map((p) => {
                const count = copiesMap[p.id] || 0;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 ${
                      count > 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatNaira(p.sellingPrice)} · {p.category || 'General'}
                        {p.barcode ? ` · ${p.barcode}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCopies(p.id, count - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={24}
                        value={count}
                        onChange={(e) => setCopies(p.id, Number(e.target.value))}
                        className="h-8 w-11 rounded-md border border-slate-200 bg-white text-center text-xs font-semibold text-slate-900 tabular-nums focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setCopies(p.id, count + 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <p className="py-8 text-center text-sm text-slate-500">No products match your filter.</p>
              )}
            </div>
          </div>

          <div className="bg-slate-50 p-4">
            <div id="price-tags-print-root" className="print-only-root">
              {expandedTags.length === 0 ? (
                <div className="no-print flex h-full min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
                  <Tag className="mb-2 h-6 w-6 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-700">No labels selected yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Tap + next to items on the left or click Select Visible to preview shelf tags.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 print:grid-cols-3 print:gap-2">
                  {expandedTags.map(({ product, key }) => {
                    const hasPack =
                      showPackPrice &&
                      Number(product.unitsPerPack || 0) > 1 &&
                      Number(product.packPrice || 0) > 0;
                    return (
                      <div
                        key={key}
                        className="flex flex-col justify-between rounded-lg border border-slate-300 bg-white p-3 break-inside-avoid"
                      >
                        <div>
                          <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            {business.name}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs font-bold leading-snug text-slate-900">
                            {product.name}
                          </p>
                        </div>
                        <div className="mt-2 border-t border-slate-100 pt-1.5">
                          <p className="text-lg font-extrabold tracking-tight text-slate-900 tabular-nums">
                            {formatNaira(product.sellingPrice)}
                          </p>
                          {hasPack && (
                            <p className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                              {product.packName || 'Carton'} ({product.unitsPerPack}):{' '}
                              {formatNaira(product.packPrice || 0)}
                            </p>
                          )}
                          {showBarcode && product.barcode && (
                            <p className="mt-1 truncate font-mono text-[10px] text-slate-500">
                              {product.barcode}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="no-print flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3.5">
          <p className="text-xs text-slate-500">Works with A4 sticker sheets or standard office paper</p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={expandedTags.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              Print {totalTags > 0 ? `${totalTags} Tags` : 'Tags'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
