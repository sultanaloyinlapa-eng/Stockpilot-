import { extractFirebaseErrorMessage } from './firebase';
import { completeSale } from './store';
import type { Customer, PaymentMethod, Product, Sale, SaleItem } from './types';

export interface OfflineCartSnapshot {
  productId: string;
  productName: string;
  purchaseCost: number;
  sellingPrice: number;
  minStockLevel: number;
  packName?: string;
  unitsPerPack?: number;
  packPrice?: number;
  quantity: number;
  mode: 'single' | 'pack';
}

export interface QueuedOfflineSale {
  localId: string;
  businessId: string;
  createdAt: string;
  cart: OfflineCartSnapshot[];
  paymentMethod: PaymentMethod;
  discountAmount: number;
  splitCash: number;
  splitTransfer: number;
  splitPos: number;
  amountPaid: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  cashier?: { id: string; name: string } | null;
  optimisticSale: Sale;
  optimisticItems: SaleItem[];
  lastError?: string;
}

const QUEUE_EVENT = 'smstocks-offline-queue-changed';
const flushingBusinesses = new Set<string>();

function queueStorageKey(businessId: string): string {
  return `smstocks_offline_sales_${businessId}`;
}

function notifyQueueChanged(businessId: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: { businessId } }));
  }
}

export function subscribeOfflineQueue(businessId: string, onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (evt: Event) => {
    const custom = evt as CustomEvent<{ businessId?: string }>;
    if (!custom.detail?.businessId || custom.detail.businessId === businessId) {
      onChange();
    }
  };
  const storageHandler = (evt: StorageEvent) => {
    if (evt.key === queueStorageKey(businessId)) {
      onChange();
    }
  };
  window.addEventListener(QUEUE_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(QUEUE_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function getOfflineSales(businessId: string): QueuedOfflineSale[] {
  if (!businessId || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(queueStorageKey(businessId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as QueuedOfflineSale[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineSales(businessId: string, entries: QueuedOfflineSale[]): void {
  if (!businessId || typeof window === 'undefined') return;
  try {
    if (entries.length === 0) {
      localStorage.removeItem(queueStorageKey(businessId));
    } else {
      localStorage.setItem(queueStorageKey(businessId), JSON.stringify(entries));
    }
  } catch {
    // Ignore storage quota issues gracefully
  }
  notifyQueueChanged(businessId);
}

export function removeOfflineSale(businessId: string, localId: string): void {
  const next = getOfflineSales(businessId).filter((q) => q.localId !== localId);
  saveOfflineSales(businessId, next);
}

export function isOfflineNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!error || typeof error !== 'object') return false;
  const code = String((error as { code?: unknown }).code || '').toLowerCase();
  const msg = String((error as { message?: unknown }).message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'network-request-failed' ||
    code === 'offline-timeout' ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('network error') ||
    msg.includes('offline_timeout')
  );
}

export function buildOptimisticSaleRecord(
  businessId: string,
  input: {
    cart: Array<{ product: Product; quantity: number; mode?: 'single' | 'pack' }>;
    paymentMethod: PaymentMethod;
    discountAmount?: number;
    splitCash?: number;
    splitTransfer?: number;
    splitPos?: number;
    amountPaid?: number;
    customerName?: string;
    customerPhone?: string;
    existingCustomer?: Customer | null;
    cashier?: { id: string; name: string } | null;
  }
): {
  queuedEntry: QueuedOfflineSale;
  sale: Sale;
  items: SaleItem[];
} {
  let subtotalAmount = 0;
  let totalCost = 0;
  const nowIso = new Date().toISOString();
  const rand = Math.random().toString(36).slice(2, 8);
  const saleId = `sale_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
  const receiptNumber = `SM-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;

  const snapshots: OfflineCartSnapshot[] = [];
  const items: SaleItem[] = [];

  for (const line of input.cart) {
    const isPack =
      line.mode === 'pack' &&
      Number(line.product.unitsPerPack || 0) > 1 &&
      Number(line.product.packPrice || 0) > 0;
    const perPack = isPack ? Number(line.product.unitsPerPack) : 1;
    const baseUnits = line.quantity * perPack;
    const linePrice = isPack ? Number(line.product.packPrice) : line.product.sellingPrice;
    const lineSubtotal = linePrice * line.quantity;

    if (line.quantity <= 0) {
      throw new Error(`Invalid quantity for ${line.product.name}.`);
    }
    if (baseUnits > line.product.quantity) {
      throw new Error(
        `Not enough stock for ${line.product.name}. Need ${baseUnits} pcs, available: ${line.product.quantity} pcs.`
      );
    }

    subtotalAmount += lineSubtotal;
    totalCost += line.product.purchaseCost * baseUnits;

    snapshots.push({
      productId: line.product.id,
      productName: line.product.name,
      purchaseCost: line.product.purchaseCost,
      sellingPrice: line.product.sellingPrice,
      minStockLevel: line.product.minStockLevel,
      packName: line.product.packName,
      unitsPerPack: line.product.unitsPerPack,
      packPrice: line.product.packPrice,
      quantity: line.quantity,
      mode: isPack ? 'pack' : 'single'
    });

    items.push({
      id: `sitem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ownerId: businessId,
      businessId,
      saleId,
      productId: line.product.id,
      productName: line.product.name,
      quantity: baseUnits,
      unitLabel: isPack ? line.product.packName || 'Carton' : 'Piece',
      packsSold: isPack ? line.quantity : 0,
      unitCostSnapshot: line.product.purchaseCost,
      unitPriceSnapshot: isPack ? linePrice / perPack : line.product.sellingPrice,
      subtotal: lineSubtotal,
      createdAt: nowIso
    });
  }

  const discountAmount = Math.min(subtotalAmount, Math.max(0, Number(input.discountAmount ?? 0) || 0));
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);
  const isCredit = input.paymentMethod === 'Credit';
  const isSplit = input.paymentMethod === 'Split';

  const splitCash = isSplit ? Math.max(0, Number(input.splitCash ?? 0) || 0) : 0;
  const splitTransfer = isSplit ? Math.max(0, Number(input.splitTransfer ?? 0) || 0) : 0;
  const splitPos = isSplit ? Math.max(0, Number(input.splitPos ?? 0) || 0) : 0;
  const splitSum = splitCash + splitTransfer + splitPos;
  if (isSplit && Math.abs(splitSum - totalAmount) > 0.5 && splitSum < totalAmount) {
    throw new Error(
      `Split payment total (${splitSum.toLocaleString('en-NG')}) must cover ₦${totalAmount.toLocaleString('en-NG')}.`
    );
  }

  const paidNow = isCredit
    ? Math.min(totalAmount, Math.max(0, Number(input.amountPaid ?? 0) || 0))
    : totalAmount;
  const balanceDue = Math.max(0, totalAmount - paidNow);
  const status: 'paid' | 'partial' | 'credit' =
    balanceDue <= 0 ? 'paid' : paidNow > 0 ? 'partial' : 'credit';

  const customerName = (
    input.existingCustomer?.name ||
    input.customerName ||
    (isCredit ? 'Credit Customer' : 'Walk-in Customer')
  )
    .trim()
    .slice(0, 120);
  const customerPhone = (input.existingCustomer?.phone || input.customerPhone || '').trim().slice(0, 32);

  const sale: Sale = {
    id: saleId,
    ownerId: businessId,
    businessId,
    receiptNumber,
    subtotalAmount,
    discountAmount,
    totalAmount,
    totalCost,
    splitCash,
    splitTransfer,
    splitPos,
    amountPaid: paidNow,
    balanceDue,
    paymentMethod: input.paymentMethod,
    customerId: input.existingCustomer?.id || '',
    customerName,
    customerPhone,
    cashierId: input.cashier?.id || '',
    cashierName: input.cashier?.name || '',
    isPendingSync: true,
    status,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const queuedEntry: QueuedOfflineSale = {
    localId: saleId,
    businessId,
    createdAt: nowIso,
    cart: snapshots,
    paymentMethod: input.paymentMethod,
    discountAmount,
    splitCash,
    splitTransfer,
    splitPos,
    amountPaid: paidNow,
    customerId: input.existingCustomer?.id || '',
    customerName,
    customerPhone,
    cashier: input.cashier || null,
    optimisticSale: sale,
    optimisticItems: items
  };

  return { queuedEntry, sale, items };
}

export async function completeSaleWithOfflineFallback(
  businessId: string,
  input: {
    cart: Array<{ product: Product; quantity: number; mode?: 'single' | 'pack' }>;
    paymentMethod: PaymentMethod;
    discountAmount?: number;
    splitCash?: number;
    splitTransfer?: number;
    splitPos?: number;
    amountPaid?: number;
    customerName?: string;
    customerPhone?: string;
    existingCustomer?: Customer | null;
    cashier?: { id: string; name: string } | null;
  }
): Promise<{ sale: Sale; items: SaleItem[]; queued: boolean }> {
  const { queuedEntry, sale, items } = buildOptimisticSaleRecord(businessId, input);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const existing = getOfflineSales(businessId);
    saveOfflineSales(businessId, [...existing, queuedEntry]);
    return { sale, items, queued: true };
  }

  try {
    const committed = await completeSale(businessId, {
      ...input,
      saleIdOverride: queuedEntry.optimisticSale.id,
      receiptNumberOverride: queuedEntry.optimisticSale.receiptNumber
    });
    return { sale: committed.sale, items: committed.items, queued: false };
  } catch (err) {
    if (isOfflineNetworkError(err)) {
      const existing = getOfflineSales(businessId);
      saveOfflineSales(businessId, [...existing, queuedEntry]);
      return { sale, items, queued: true };
    }
    throw err;
  }
}

export function applyOfflineQueueToWorkspace(
  businessId: string,
  rawProducts: Product[],
  rawSales: Sale[],
  rawSaleItems: SaleItem[]
): {
  products: Product[];
  sales: Sale[];
  saleItems: SaleItem[];
  queuedSales: QueuedOfflineSale[];
} {
  const queuedSales = getOfflineSales(businessId);
  if (queuedSales.length === 0) {
    return {
      products: rawProducts,
      sales: rawSales,
      saleItems: rawSaleItems,
      queuedSales: []
    };
  }

  const existingSaleIds = new Set(rawSales.map((s) => s.id));
  const pendingEntries = queuedSales.filter((q) => !existingSaleIds.has(q.optimisticSale.id));

  const stockDeltaByProduct = new Map<string, number>();
  for (const entry of pendingEntries) {
    for (const item of entry.optimisticItems) {
      stockDeltaByProduct.set(
        item.productId,
        (stockDeltaByProduct.get(item.productId) || 0) + item.quantity
      );
    }
  }

  const products = rawProducts.map((p) => {
    const sold = stockDeltaByProduct.get(p.id) || 0;
    return sold > 0 ? { ...p, quantity: Math.max(0, p.quantity - sold) } : p;
  });

  const extraSales = pendingEntries
    .map((q) => q.optimisticSale)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const existingItemIds = new Set(rawSaleItems.map((i) => i.id));
  const extraItems: SaleItem[] = [];
  for (const q of pendingEntries) {
    for (const item of q.optimisticItems) {
      if (!existingItemIds.has(item.id)) {
        extraItems.push(item);
      }
    }
  }

  return {
    products,
    sales: [...extraSales, ...rawSales],
    saleItems: [...extraItems, ...rawSaleItems],
    queuedSales: pendingEntries
  };
}

export async function flushOfflineSalesQueue(
  businessId: string,
  rawProducts: Product[],
  rawCustomers: Customer[]
): Promise<{ flushedCount: number; failedCount: number; remaining: number }> {
  const queue = getOfflineSales(businessId);
  if (!queue.length) return { flushedCount: 0, failedCount: 0, remaining: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { flushedCount: 0, failedCount: 0, remaining: queue.length };
  }
  if (flushingBusinesses.has(businessId)) {
    return { flushedCount: 0, failedCount: 0, remaining: queue.length };
  }

  flushingBusinesses.add(businessId);
  try {
    const prodMap = new Map<string, Product>(rawProducts.map((p) => [p.id, { ...p }]));
    const custMap = new Map<string, Customer>(rawCustomers.map((c) => [c.id, { ...c }]));

    let flushedCount = 0;
    let failedCount = 0;
    const stillQueued: QueuedOfflineSale[] = [];

    for (const entry of queue) {
      try {
        const cartLines: Array<{ product: Product; quantity: number; mode: 'single' | 'pack' }> = [];
        for (const snap of entry.cart) {
          const liveProd = prodMap.get(snap.productId);
          const fallbackProd: Product = liveProd || {
            id: snap.productId,
            ownerId: businessId,
            businessId,
            name: snap.productName,
            category: 'General',
            barcode: '',
            imageUrl: '',
            purchaseCost: snap.purchaseCost,
            sellingPrice: snap.sellingPrice,
            quantity: snap.quantity * (snap.mode === 'pack' ? Math.max(1, snap.unitsPerPack || 1) : 1),
            minStockLevel: snap.minStockLevel,
            packName: snap.packName,
            unitsPerPack: snap.unitsPerPack,
            packPrice: snap.packPrice,
            createdAt: entry.createdAt,
            updatedAt: entry.createdAt
          };
          cartLines.push({ product: fallbackProd, quantity: snap.quantity, mode: snap.mode });
        }

        const linkedCust = entry.customerId ? custMap.get(entry.customerId) || null : null;

        await completeSale(businessId, {
          cart: cartLines,
          paymentMethod: entry.paymentMethod,
          discountAmount: entry.discountAmount,
          splitCash: entry.splitCash,
          splitTransfer: entry.splitTransfer,
          splitPos: entry.splitPos,
          amountPaid: entry.amountPaid,
          customerName: entry.customerName,
          customerPhone: entry.customerPhone,
          existingCustomer: linkedCust,
          cashier: entry.cashier || null,
          saleIdOverride: entry.optimisticSale.id,
          receiptNumberOverride: entry.optimisticSale.receiptNumber
        });

        // Update working maps for subsequent queued sales in the same flush batch
        for (const line of cartLines) {
          const perPack = line.mode === 'pack' && Number(line.product.unitsPerPack || 0) > 1 ? Number(line.product.unitsPerPack) : 1;
          const existing = prodMap.get(line.product.id);
          if (existing) {
            existing.quantity = Math.max(0, existing.quantity - line.quantity * perPack);
          }
        }
        if (linkedCust && entry.optimisticSale.balanceDue > 0) {
          linkedCust.totalCredit += entry.optimisticSale.totalAmount;
          linkedCust.totalPaid += entry.optimisticSale.amountPaid;
          linkedCust.balanceOwed += entry.optimisticSale.balanceDue;
        }

        flushedCount++;
      } catch (err) {
        failedCount++;
        stillQueued.push({
          ...entry,
          lastError: extractFirebaseErrorMessage(err)
        });
        if (isOfflineNetworkError(err)) {
          // Push remaining entries untouched if network dropped mid-flush
          const idx = queue.indexOf(entry);
          for (const rest of queue.slice(idx + 1)) {
            stillQueued.push(rest);
          }
          break;
        }
      }
    }

    saveOfflineSales(businessId, stillQueued);
    return { flushedCount, failedCount, remaining: stillQueued.length };
  } finally {
    flushingBusinesses.delete(businessId);
  }
}
