import React, { useState } from 'react';
import {
  X,
  Camera,
  ScanBarcode,
  Upload,
  Download,
  Printer,
  MessageCircle,
  Copy,
  Check,
  RotateCcw,
  Lock
} from 'lucide-react';
import type { Business, MovementType, Product, Sale, SaleItem, Supplier } from '../lib/types';
import { FREE_PRODUCT_LIMIT, type FeatureGateKey } from '../lib/plans';
import {
  bulkImportProducts,
  compressImageFile,
  recordStockAdjustment,
  saveProduct
} from '../lib/store';
import { buildReceiptMessage, buildWhatsAppUrl, formatNaira, parseCsvText } from '../lib/whatsapp';
import { extractFirebaseErrorMessage } from '../lib/firebase';
import BarcodeScannerModal from './BarcodeScannerModal';

// ==================== PRODUCT MODAL ====================
export function ProductModal({
  businessId,
  product,
  initialBarcode = '',
  canUsePackPricing = true,
  canTrackExpiry = true,
  onRequireUpgrade,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  product: Product | null;
  initialBarcode?: string;
  canUsePackPricing?: boolean;
  canTrackExpiry?: boolean;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [name, setName] = useState(product?.name || '');
  const [category, setCategory] = useState(product?.category || 'Provisions');
  const [barcode, setBarcode] = useState(product?.barcode || initialBarcode);
  const [imageUrl, setImageUrl] = useState(product?.imageUrl || '');
  const [purchaseCost, setPurchaseCost] = useState(product ? String(product.purchaseCost) : '');
  const [sellingPrice, setSellingPrice] = useState(product ? String(product.sellingPrice) : '');
  const [quantity, setQuantity] = useState(product ? String(product.quantity) : '');
  const [minStockLevel, setMinStockLevel] = useState(product ? String(product.minStockLevel) : '5');
  const [expiryDate, setExpiryDate] = useState(product?.expiryDate || '');
  const [hasPackPricing, setHasPackPricing] = useState(Number(product?.unitsPerPack || 0) > 1);
  const [packName, setPackName] = useState(product?.packName || 'Carton');
  const [unitsPerPack, setUnitsPerPack] = useState(product?.unitsPerPack ? String(product.unitsPerPack) : '');
  const [packPrice, setPackPrice] = useState(product?.packPrice ? String(product.packPrice) : '');
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [compressing, setCompressing] = useState(false);

  const unitMargin = Number(sellingPrice || 0) - Number(purchaseCost || 0);
  const packMargin =
    hasPackPricing && Number(unitsPerPack || 0) > 1
      ? Number(packPrice || 0) - Number(purchaseCost || 0) * Number(unitsPerPack || 0)
      : 0;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file);
      if (!compressed) {
        showToast('Image is too large even after compression. Try a smaller photo.', 'error');
      } else {
        setImageUrl(compressed);
        showToast('Photo ready', 'success');
      }
    } catch {
      showToast('Could not process image file.', 'error');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveProduct(businessId, {
        id: product?.id,
        name,
        category,
        barcode,
        imageUrl,
        purchaseCost: Number(purchaseCost || 0),
        sellingPrice: Number(sellingPrice || 0),
        quantity: Number(quantity || 0),
        minStockLevel: Number(minStockLevel || 5),
        packName: hasPackPricing ? packName : '',
        unitsPerPack: hasPackPricing ? Number(unitsPerPack || 0) : 0,
        packPrice: hasPackPricing ? Number(packPrice || 0) : 0,
        expiryDate: canTrackExpiry ? expiryDate : product?.expiryDate || ''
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
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <h3 className="text-base font-bold text-slate-900">{product ? 'Edit Product' : 'Add Product'}</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Photo Picker */}
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              {imageUrl ? (
                <img src={imageUrl} alt="Product preview" className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                <Camera className="w-3.5 h-3.5" />
                {compressing ? 'Optimizing…' : imageUrl ? 'Change Photo' : 'Upload / Snap Photo'}
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
              </label>
              {imageUrl && (
                <button type="button" onClick={() => setImageUrl('')} className="block text-[11px] text-red-600 hover:underline">
                  Remove photo
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Indomie Onion Chicken (Carton)"
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <input
                type="text"
                list="smstocks-categories"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Provisions, Drinks, etc."
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl"
              />
              <datalist id="smstocks-categories">
                <option value="Provisions" />
                <option value="Beverages" />
                <option value="Snacks & Biscuits" />
                <option value="Grains & Oil" />
                <option value="Toiletries" />
                <option value="Pharmacy" />
                <option value="Frozen Foods" />
                <option value="Electronics" />
                <option value="Fashion" />
                <option value="General" />
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Barcode (optional)</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Scan or type"
                  className="flex-1 min-w-0 px-3 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="px-3 rounded-xl bg-slate-900 text-white hover:bg-slate-800 shrink-0 flex items-center justify-center"
                  title="Scan barcode with camera"
                >
                  <ScanBarcode className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Cost (₦) *</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={purchaseCost}
                onChange={(e) => setPurchaseCost(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2.5 text-sm tabular-nums border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Selling Price (₦) *</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2.5 text-sm tabular-nums border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity in Stock *</label>
              <input
                type="number"
                required
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2.5 text-sm tabular-nums border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Low-Stock Alert Level</label>
              <input
                type="number"
                min="0"
                value={minStockLevel}
                onChange={(e) => setMinStockLevel(e.target.value)}
                className="w-full px-3 py-2.5 text-sm tabular-nums border border-slate-300 rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Expiry Date (optional)
                </label>
                {!canTrackExpiry && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                    Starter+
                  </span>
                )}
              </div>
              {canTrackExpiry ? (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="flex-1 px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                  {expiryDate && (
                    <button
                      type="button"
                      onClick={() => setExpiryDate('')}
                      className="px-3 py-2.5 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50"
                    >
                      Clear
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequireUpgrade?.('expiry_tracking')}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-between hover:bg-slate-100"
                >
                  <span>Track shelf-life &amp; get expiring-soon alerts</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    Unlock
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Carton / Pack Pricing Toggle */}
          <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-900">Sell by Carton / Pack too?</span>
                  {!canUsePackPricing && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-extrabold uppercase">
                      Starter
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">Keep stock in single pieces &amp; sell whole packs at a wholesale price</p>
              </div>
              {canUsePackPricing ? (
                <input
                  type="checkbox"
                  checked={hasPackPricing}
                  onChange={(e) => setHasPackPricing(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onRequireUpgrade?.('pack_pricing')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[10px] font-bold hover:bg-slate-800 shrink-0"
                >
                  <Lock className="w-3 h-3" />
                  Unlock
                </button>
              )}
            </div>
            {hasPackPricing && canUsePackPricing && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pack Unit</label>
                  <select
                    value={packName}
                    onChange={(e) => setPackName(e.target.value)}
                    className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Carton">Carton</option>
                    <option value="Pack">Pack</option>
                    <option value="Crate">Crate</option>
                    <option value="Dozen">Dozen</option>
                    <option value="Bag">Bag</option>
                    <option value="Roll">Roll</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pcs / {packName}</label>
                  <input
                    type="number"
                    min="2"
                    value={unitsPerPack}
                    onChange={(e) => setUnitsPerPack(e.target.value)}
                    placeholder="e.g. 40"
                    className="w-full px-2.5 py-2 text-xs tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">{packName} Price (₦)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={packPrice}
                    onChange={(e) => setPackPrice(e.target.value)}
                    placeholder="e.g. 14000"
                    className="w-full px-2.5 py-2 text-xs tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          {(purchaseCost || sellingPrice) && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                Piece Profit:{' '}
                <strong className={unitMargin >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                  {formatNaira(unitMargin)}
                </strong>
              </span>
              {hasPackPricing && Number(unitsPerPack || 0) > 1 && Number(packPrice || 0) > 0 && (
                <span>
                  {packName} Profit:{' '}
                  <strong className={packMargin >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                    {formatNaira(packMargin)}
                  </strong>
                </span>
              )}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : product ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan Product Barcode"
          onScan={(code) => {
            setBarcode(code);
            setScannerOpen(false);
            showToast(`Barcode captured: ${code}`, 'success');
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}

// ==================== CSV IMPORT MODAL ====================
export function CsvImportModal({
  businessId,
  currentProductCount = 0,
  canUnlimitedProducts = true,
  onRequireUpgrade,
  onClose,
  onImported,
  showToast
}: {
  businessId: string;
  currentProductCount?: number;
  canUnlimitedProducts?: boolean;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onClose: () => void;
  onImported: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [parsed, setParsed] = useState<any[]>([]);
  const [importing, setImporting] = useState(false);

  const remainingFreeSlots = Math.max(0, FREE_PRODUCT_LIMIT - currentProductCount);
  const exceedsFreeCap = !canUnlimitedProducts && parsed.length > remainingFreeSlots;

  const downloadTemplate = () => {
    const csv = [
      'name,category,barcode,purchaseCost,sellingPrice,quantity,minStockLevel,expiryDate',
      '"Indomie Onion Chicken, 70g",Provisions,6001234567890,250,350,40,10,'
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smstocks_products_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsedGrid = parseCsvText(text);
      if (parsedGrid.length < 2) {
        showToast('CSV needs a header row and at least 1 product row.', 'error');
        return;
      }
      const headers = parsedGrid[0].map((h) => h.trim().toLowerCase());
      const rows = parsedGrid
        .slice(1)
        .map((cols) => {
          const get = (key: string) => {
            const idx = headers.indexOf(key.toLowerCase());
            return idx >= 0 ? cols[idx] || '' : '';
          };
          const expRaw = get('expirydate') || get('expiry');
          return {
            name: get('name') || cols[0] || '',
            category: get('category') || 'General',
            barcode: get('barcode') || '',
            purchaseCost: Number(get('purchasecost') || get('cost') || 0) || 0,
            sellingPrice: Number(get('sellingprice') || get('price') || 0) || 0,
            quantity: Number(get('quantity') || get('qty') || 0) || 0,
            minStockLevel: Number(get('minstocklevel') || 5) || 5,
            expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(expRaw) ? expRaw : ''
          };
        })
        .filter((r) => r.name);
      setParsed(rows);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!parsed.length) return;
    if (exceedsFreeCap) {
      onRequireUpgrade?.('unlimited_products');
      return;
    }
    setImporting(true);
    try {
      const count = await bulkImportProducts(businessId, parsed);
      await onImported();
      showToast(`Imported ${count} products to cloud inventory`, 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">Import Products (CSV)</h3>
            {!canUnlimitedProducts && (
              <p className="text-[11px] text-slate-500">
                Free plan: {remainingFreeSlots} of {FREE_PRODUCT_LIMIT} slots left
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV template
          </button>

          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-6 cursor-pointer hover:border-emerald-400">
            <Upload className="w-6 h-6 text-slate-400 mb-2" />
            <span className="text-xs font-semibold text-slate-700">Choose CSV file</span>
            <input type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
          </label>

          {parsed.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-900">{parsed.length} rows ready to import</p>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                {parsed.slice(0, 10).map((r, i) => (
                  <div key={i} className="px-3 py-1.5 flex justify-between">
                    <span className="truncate font-medium">{r.name}</span>
                    <span className="text-slate-500 tabular-nums shrink-0 ml-2">
                      Qty {r.quantity} • {formatNaira(r.sellingPrice)}
                    </span>
                  </div>
                ))}
              </div>
              {exceedsFreeCap && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                  <p className="font-bold">
                    Free plan allows {remainingFreeSlots} more product{remainingFreeSlots === 1 ? '' : 's'} ({parsed.length} in file).
                  </p>
                  <button
                    type="button"
                    onClick={() => onRequireUpgrade?.('unlimited_products')}
                    className="font-bold text-emerald-700 hover:underline"
                  >
                    Upgrade to Starter (₦2,000/mo) for unlimited products →
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
            <button
              type="button"
              disabled={!parsed.length || importing}
              onClick={handleImport}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {importing
                ? 'Importing…'
                : exceedsFreeCap
                ? 'Upgrade for Unlimited'
                : `Import ${parsed.length || ''} Products`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== STOCK ADJUSTMENT MODAL ====================
export function StockAdjustmentModal({
  businessId,
  products,
  initialProduct,
  suppliers,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  products: Product[];
  initialProduct: Product | null;
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [productId, setProductId] = useState(initialProduct?.id || products[0]?.id || '');
  const [type, setType] = useState<MovementType>('purchase');
  const [quantity, setQuantity] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedProduct = products.find((p) => p.id === productId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setSaving(true);
    try {
      await recordStockAdjustment(businessId, {
        product: selectedProduct,
        type,
        quantity: Number(quantity),
        supplierId,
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
          <h3 className="text-base font-bold text-slate-900">Adjust / Restock Inventory</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (Stock: {p.quantity})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Action</label>
              <select value={type} onChange={(e) => setType(e.target.value as MovementType)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white">
                <option value="purchase">Purchase / Restock (+)</option>
                <option value="returned">Customer Return (+)</option>
                <option value="damaged">Damaged / Lost (-)</option>
                <option value="adjustment">Set Exact Count</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {type === 'adjustment' ? 'New Total Qty' : 'Quantity'}
              </label>
              <input type="number" required min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-full px-3 py-2.5 text-sm font-bold tabular-nums border border-slate-300 rounded-xl" />
            </div>
          </div>
          {type === 'purchase' && suppliers.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier (optional)</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white">
                <option value="">None</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" />
          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              {saving ? 'Updating…' : 'Save Update'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==================== RECEIPT MODAL (WITH WHATSAPP SHARE) ====================
export function ReceiptModal({
  business,
  sale,
  items,
  canWhatsappShare = true,
  canVoidSale = true,
  onRequireUpgrade,
  onClose,
  onVoidSale
}: {
  business: Business;
  sale: Sale;
  items: SaleItem[];
  canWhatsappShare?: boolean;
  canVoidSale?: boolean;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onClose: () => void;
  onVoidSale?: (sale: Sale) => void;
}) {
  const [copied, setCopied] = useState(false);
  const isVoided = sale.status === 'voided';

  const message = buildReceiptMessage(business, sale, items);
  const whatsappUrl = buildWhatsAppUrl(sale.customerPhone || '', message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="print-overlay-reset fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="print-card-reset bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Sale Receipt</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>

        <div id="receipt-print-root" className="p-5 font-mono text-xs space-y-3 text-slate-800">
          {isVoided && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-center font-sans">
              <p className="text-xs font-extrabold text-red-700 tracking-wide">VOIDED / REFUNDED</p>
              {sale.voidReason && <p className="text-[11px] text-red-600 mt-0.5">{sale.voidReason}</p>}
            </div>
          )}
          {sale.isPendingSync && (
            <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-center font-sans text-[11px] font-bold text-amber-800">
              Saved Offline — Queued to auto-sync when internet returns
            </div>
          )}
          <div className="text-center border-b border-dashed border-slate-300 pb-3">
            <h4 className="font-sans text-base font-extrabold text-slate-900">{business.name}</h4>
            {business.address && <p className="text-[11px] text-slate-500 mt-0.5">{business.address}</p>}
            {business.phone && <p className="text-[11px] text-slate-500">Tel: {business.phone}</p>}
          </div>

          <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between"><span>Receipt #</span><span className="font-bold">{sale.receiptNumber}</span></div>
            <div className="flex justify-between"><span>Date</span><span>{new Date(sale.createdAt).toLocaleString('en-NG')}</span></div>
            {sale.cashierName && (
              <div className="flex justify-between"><span>Served by</span><span className="font-semibold">{sale.cashierName}</span></div>
            )}
            <div className="flex justify-between"><span>Customer</span><span>{sale.customerName}</span></div>
            <div className="flex justify-between"><span>Payment</span><span className="font-bold">{sale.paymentMethod}</span></div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3">
            {items.map((item) => (
              <div key={item.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {item.packsSold && item.packsSold > 0
                    ? `${item.packsSold} ${item.unitLabel || 'Pack'}${item.packsSold > 1 ? 's' : ''}`
                    : `${item.quantity}x`}{' '}
                  {item.productName}
                </span>
                <span className="font-bold shrink-0">{formatNaira(item.subtotal)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1">
            {(sale.discountAmount || 0) > 0 && (
              <>
                <div className="flex justify-between text-[11px] text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatNaira(sale.subtotalAmount || sale.totalAmount + (sale.discountAmount || 0))}</span>
                </div>
                <div className="flex justify-between text-[11px] text-amber-700">
                  <span>Discount</span>
                  <span>-{formatNaira(sale.discountAmount || 0)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-sm font-sans font-extrabold text-slate-900">
              <span>TOTAL</span>
              <span className="tabular-nums">{formatNaira(sale.totalAmount)}</span>
            </div>
            {sale.paymentMethod === 'Split' && (
              <div className="pt-1 space-y-0.5 text-[11px] text-slate-600">
                {(sale.splitCash || 0) > 0 && <div className="flex justify-between"><span>Cash</span><span>{formatNaira(sale.splitCash || 0)}</span></div>}
                {(sale.splitTransfer || 0) > 0 && <div className="flex justify-between"><span>Transfer</span><span>{formatNaira(sale.splitTransfer || 0)}</span></div>}
                {(sale.splitPos || 0) > 0 && <div className="flex justify-between"><span>POS</span><span>{formatNaira(sale.splitPos || 0)}</span></div>}
              </div>
            )}
            {(sale.paymentMethod === 'Credit' || sale.balanceDue > 0) && (
              <>
                <div className="flex justify-between text-[11px] text-emerald-700">
                  <span>Paid Now</span>
                  <span>{formatNaira(sale.amountPaid)}</span>
                </div>
                <div className="flex justify-between text-xs font-bold text-red-600">
                  <span>Balance Due</span>
                  <span>{formatNaira(sale.balanceDue)}</span>
                </div>
              </>
            )}
          </div>

          {(business.bankName || business.accountNumber) && (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-center space-y-0.5 text-[11px]">
              <p className="font-sans font-bold text-slate-700">Bank Transfer Details</p>
              {business.bankName && <p>{business.bankName}</p>}
              {business.accountNumber && <p className="font-bold tracking-wide text-slate-900">{business.accountNumber}</p>}
              {business.accountName && <p className="text-slate-600">{business.accountName}</p>}
            </div>
          )}

          <p className="text-center text-[10px] text-slate-500 pt-1 whitespace-pre-wrap">
            {(business.receiptFooter || '').trim() || 'Thank you for shopping with us!'}
          </p>
        </div>

        <div className="no-print p-4 bg-slate-50 border-t border-slate-200 space-y-2">
          {canWhatsappShare ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
            >
              <MessageCircle className="w-4 h-4" />
              Share Receipt on WhatsApp
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onRequireUpgrade?.('whatsapp_share')}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              <Lock className="w-3.5 h-3.5" />
              Share Receipt on WhatsApp (Starter)
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Text'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
          {onVoidSale && !isVoided && (
            <button
              type="button"
              onClick={() => {
                if (!canVoidSale) {
                  onRequireUpgrade?.('void_sale');
                } else {
                  onVoidSale(sale);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-red-600 hover:bg-red-50 text-xs font-semibold"
            >
              {canVoidSale ? <RotateCcw className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              Refund / Void Sale &amp; Restore Stock {!canVoidSale && '(Business)'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
