import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AppNotification,
  Business,
  BusinessType,
  Customer,
  CustomerPayment,
  Expense,
  ExpenseCategory,
  MovementType,
  PaymentMethod,
  PlanType,
  Product,
  RepaymentMethod,
  Sale,
  SaleItem,
  StockMovement,
  Supplier,
  SupplierPayment,
  SupplierPurchase,
  WorkspaceData
} from './types';

function clamp(str: unknown, max: number): string {
  return String(str ?? '').trim().slice(0, max);
}

function safeNonNegative(n: unknown): number {
  const val = Number(n);
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.min(val, 100000000000);
}

function safePositive(n: unknown): number {
  const val = Number(n);
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.min(val, 100000000000);
}

function safeDateString(d?: string): string {
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return new Date().toISOString().split('T')[0];
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function compressImageFile(file: File, maxDimension = 360, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 62000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.5);
        }
        if (dataUrl.length > 64000) {
          resolve('');
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// --- Business Profile ---
export async function getBusiness(uid: string): Promise<Business | null> {
  const path = `businesses/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'businesses', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      ownerId: d.ownerId,
      ownerName: d.ownerName,
      ownerEmail: d.ownerEmail,
      name: d.name,
      businessType: d.businessType as BusinessType,
      phone: d.phone || '',
      address: d.address || '',
      plan: (d.plan || 'free') as PlanType,
      bankName: d.bankName || '',
      accountNumber: d.accountNumber || '',
      accountName: d.accountName || '',
      privacyPinHash: d.privacyPinHash || '',
      createdAt: tsToIso(d.createdAt),
      updatedAt: tsToIso(d.updatedAt)
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createBusiness(input: {
  uid: string;
  ownerName: string;
  ownerEmail: string;
  name: string;
  businessType: BusinessType;
  phone?: string;
  address?: string;
  plan?: PlanType;
}): Promise<Business> {
  const path = `businesses/${input.uid}`;
  try {
    const payload = {
      ownerId: input.uid,
      ownerName: clamp(input.ownerName || 'Shop Owner', 120),
      ownerEmail: clamp(input.ownerEmail, 200),
      name: clamp(input.name, 120),
      businessType: input.businessType,
      phone: clamp(input.phone, 32),
      address: clamp(input.address, 240),
      plan: (input.plan || 'free') as PlanType,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(doc(db, 'businesses', input.uid), payload);
    const now = new Date().toISOString();
    return {
      id: input.uid,
      ownerId: payload.ownerId,
      ownerName: payload.ownerName,
      ownerEmail: payload.ownerEmail,
      name: payload.name,
      businessType: payload.businessType,
      phone: payload.phone,
      address: payload.address,
      plan: payload.plan,
      createdAt: now,
      updatedAt: now
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function hashPrivacyPin(uid: string, pin: string): Promise<string> {
  const input = `stockpilot-pin-v1:${uid}:${pin.trim()}`;
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = Array.from(new Uint8Array(hashBuffer));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function updateBusiness(
  uid: string,
  updates: Partial<
    Pick<
      Business,
      'ownerName' | 'name' | 'businessType' | 'phone' | 'address' | 'plan' | 'bankName' | 'accountNumber' | 'accountName' | 'privacyPinHash'
    >
  >
): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.ownerName !== undefined) payload.ownerName = clamp(updates.ownerName || 'Shop Owner', 120);
    if (updates.name !== undefined) payload.name = clamp(updates.name, 120);
    if (updates.businessType !== undefined) payload.businessType = updates.businessType;
    if (updates.phone !== undefined) payload.phone = clamp(updates.phone, 32);
    if (updates.address !== undefined) payload.address = clamp(updates.address, 240);
    if (updates.plan !== undefined) payload.plan = updates.plan;
    if (updates.bankName !== undefined) payload.bankName = clamp(updates.bankName, 80);
    if (updates.accountNumber !== undefined) payload.accountNumber = clamp(updates.accountNumber, 24);
    if (updates.accountName !== undefined) payload.accountName = clamp(updates.accountName, 120);
    if (updates.privacyPinHash !== undefined) payload.privacyPinHash = clamp(updates.privacyPinHash, 128);
    await updateDoc(doc(db, 'businesses', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Atomic Sale Void / Refund (restores stock & adjusts linked debtor balance) ---
export async function voidSale(
  businessId: string,
  input: {
    sale: Sale;
    items: SaleItem[];
    products: Product[];
    customers: Customer[];
    reason?: string;
  }
): Promise<void> {
  if (input.sale.status === 'voided') {
    throw new Error('This sale has already been voided.');
  }
  const path = `businesses/${businessId}/sales/${input.sale.id}`;
  const cleanReason = clamp(input.reason || 'Customer return / voided', 200);
  const voidedAt = new Date().toISOString();

  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'businesses', businessId, 'sales', input.sale.id), {
      status: 'voided',
      voidedAt,
      voidReason: cleanReason,
      updatedAt: serverTimestamp()
    });

    // Aggregate quantities per productId in case a product appears twice
    const qtyByProduct = new Map<string, number>();
    for (const item of input.items) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
    }

    for (const [productId, restoreQty] of qtyByProduct.entries()) {
      const prod = input.products.find((p) => p.id === productId);
      if (!prod || restoreQty <= 0) continue;
      const previousQty = prod.quantity;
      const newQty = previousQty + restoreQty;
      batch.update(doc(db, 'businesses', businessId, 'products', productId), {
        quantity: newQty,
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, 'businesses', businessId, 'stock_movements', makeId('mov')), {
        ownerId: businessId,
        businessId,
        productId,
        productName: clamp(prod.name, 140),
        type: 'returned',
        quantityChange: restoreQty,
        previousQty,
        newQty,
        unitCost: safeNonNegative(prod.purchaseCost),
        note: clamp(`Voided ${input.sale.receiptNumber}: ${cleanReason}`, 240),
        supplierId: '',
        createdAt: serverTimestamp()
      });
    }

    // Reverse remaining unpaid credit balance on linked debtor account if applicable
    if (input.sale.customerId && input.sale.balanceDue > 0) {
      const cust = input.customers.find((c) => c.id === input.sale.customerId);
      if (cust) {
        batch.update(doc(db, 'businesses', businessId, 'customers', cust.id), {
          totalCredit: safeNonNegative(cust.totalCredit - input.sale.balanceDue),
          balanceOwed: safeNonNegative(cust.balanceOwed - input.sale.balanceDue),
          updatedAt: serverTimestamp()
        });
      }
    }

    batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
      ownerId: businessId,
      businessId,
      type: 'adjustment',
      message: `Voided receipt ${input.sale.receiptNumber} (${cleanReason}) — stock restored.`,
      isRead: false,
      createdAt: serverTimestamp()
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Full Workspace Loader (Bounded one-time reads, quota-friendly) ---
export async function loadWorkspaceData(businessId: string): Promise<WorkspaceData> {
  const base = `businesses/${businessId}`;

  const fetchCol = async <T,>(
    sub: string,
    maxDocs: number,
    orderField = 'createdAt',
    mapFn?: (id: string, d: Record<string, any>) => T
  ): Promise<T[]> => {
    const path = `${base}/${sub}`;
    try {
      const q = query(collection(db, 'businesses', businessId, sub), orderBy(orderField, 'desc'), limit(maxDocs));
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) => {
        const d = docSnap.data();
        if (mapFn) return mapFn(docSnap.id, d);
        return {
          id: docSnap.id,
          ...d,
          createdAt: tsToIso(d.createdAt),
          updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : undefined
        } as T;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [
    products,
    stockMovements,
    sales,
    saleItems,
    expenses,
    suppliers,
    supplierPurchases,
    supplierPayments,
    customers,
    customerPayments,
    notifications
  ] = await Promise.all([
    fetchCol<Product>('products', 500, 'createdAt'),
    fetchCol<StockMovement>('stock_movements', 500, 'createdAt'),
    fetchCol<Sale>('sales', 500, 'createdAt'),
    fetchCol<SaleItem>('sale_items', 1000, 'createdAt'),
    fetchCol<Expense>('expenses', 500, 'createdAt'),
    fetchCol<Supplier>('suppliers', 200, 'createdAt'),
    fetchCol<SupplierPurchase>('supplier_purchases', 300, 'createdAt'),
    fetchCol<SupplierPayment>('supplier_payments', 300, 'createdAt'),
    fetchCol<Customer>('customers', 300, 'createdAt'),
    fetchCol<CustomerPayment>('customer_payments', 500, 'createdAt'),
    fetchCol<AppNotification>('notifications', 100, 'createdAt')
  ]);

  return {
    products,
    stockMovements,
    sales,
    saleItems,
    expenses,
    suppliers,
    supplierPurchases,
    supplierPayments,
    customers,
    customerPayments,
    notifications
  };
}

// --- Products ---
export async function saveProduct(
  businessId: string,
  input: {
    id?: string;
    name: string;
    category: string;
    barcode?: string;
    imageUrl?: string;
    purchaseCost: number;
    sellingPrice: number;
    quantity: number;
    minStockLevel: number;
    packName?: string;
    unitsPerPack?: number;
    packPrice?: number;
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const productId = input.id || makeId('prod');
  const path = `businesses/${businessId}/products/${productId}`;
  const cleanImage = clamp(input.imageUrl, 65000);
  const purchaseCost = safeNonNegative(input.purchaseCost);
  const sellingPrice = safeNonNegative(input.sellingPrice);
  const quantity = safeNonNegative(input.quantity);
  const minStockLevel = safeNonNegative(input.minStockLevel);
  const name = clamp(input.name, 140);
  const category = clamp(input.category || 'General', 80);
  const barcode = clamp(input.barcode, 64);
  const unitsPerPack = safeNonNegative(input.unitsPerPack ?? 0);
  const packName = unitsPerPack > 1 ? clamp(input.packName || 'Carton', 40) : '';
  const packPrice = unitsPerPack > 1 ? safeNonNegative(input.packPrice ?? 0) : 0;

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'businesses', businessId, 'products', productId), {
        name,
        category,
        barcode,
        imageUrl: cleanImage,
        purchaseCost,
        sellingPrice,
        quantity,
        minStockLevel,
        packName,
        unitsPerPack,
        packPrice,
        updatedAt: serverTimestamp()
      });
    } else {
      const batch = writeBatch(db);
      const prodRef = doc(db, 'businesses', businessId, 'products', productId);
      batch.set(prodRef, {
        ownerId: businessId,
        businessId,
        name,
        category,
        barcode,
        imageUrl: cleanImage,
        purchaseCost,
        sellingPrice,
        quantity,
        minStockLevel,
        packName,
        unitsPerPack,
        packPrice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      if (quantity > 0) {
        const movId = makeId('mov');
        batch.set(doc(db, 'businesses', businessId, 'stock_movements', movId), {
          ownerId: businessId,
          businessId,
          productId,
          productName: name,
          type: 'purchase',
          quantityChange: quantity,
          previousQty: 0,
          newQty: quantity,
          unitCost: purchaseCost,
          note: 'Initial opening stock',
          supplierId: '',
          createdAt: serverTimestamp()
        });
      }

      if (quantity === 0) {
        batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
          ownerId: businessId,
          businessId,
          type: 'out_of_stock',
          message: `${name} is out of stock (0 units).`,
          isRead: false,
          createdAt: serverTimestamp()
        });
      } else if (quantity <= minStockLevel) {
        batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
          ownerId: businessId,
          businessId,
          type: 'low_stock',
          message: `${name} is low on stock (${quantity} left).`,
          isRead: false,
          createdAt: serverTimestamp()
        });
      }

      await batch.commit();
    }
    return productId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function bulkImportProducts(
  businessId: string,
  items: Array<{
    name: string;
    category?: string;
    barcode?: string;
    purchaseCost?: number;
    sellingPrice?: number;
    quantity?: number;
    minStockLevel?: number;
  }>
): Promise<number> {
  const path = `businesses/${businessId}/products`;
  let imported = 0;
  try {
    // Firestore batch limit is 500 writes; each product creates max 2 docs -> chunk by 200
    for (let i = 0; i < items.length; i += 200) {
      const slice = items.slice(i, i + 200);
      const batch = writeBatch(db);
      for (const raw of slice) {
        const name = clamp(raw.name, 140);
        if (!name) continue;
        const productId = makeId('prod');
        const category = clamp(raw.category || 'General', 80);
        const barcode = clamp(raw.barcode, 64);
        const purchaseCost = safeNonNegative(raw.purchaseCost);
        const sellingPrice = safeNonNegative(raw.sellingPrice);
        const quantity = safeNonNegative(raw.quantity);
        const minStockLevel = safeNonNegative(raw.minStockLevel ?? 5);

        batch.set(doc(db, 'businesses', businessId, 'products', productId), {
          ownerId: businessId,
          businessId,
          name,
          category,
          barcode,
          imageUrl: '',
          purchaseCost,
          sellingPrice,
          quantity,
          minStockLevel,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });

        if (quantity > 0) {
          batch.set(doc(db, 'businesses', businessId, 'stock_movements', makeId('mov')), {
            ownerId: businessId,
            businessId,
            productId,
            productName: name,
            type: 'purchase',
            quantityChange: quantity,
            previousQty: 0,
            newQty: quantity,
            unitCost: purchaseCost,
            note: 'Bulk import opening stock',
            supplierId: '',
            createdAt: serverTimestamp()
          });
        }
        imported++;
      }
      await batch.commit();
    }
    return imported;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteProduct(businessId: string, productId: string): Promise<void> {
  const path = `businesses/${businessId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Stock Adjustment ---
export async function recordStockAdjustment(
  businessId: string,
  input: {
    product: Product;
    type: MovementType;
    quantity: number;
    note?: string;
    supplierId?: string;
  }
): Promise<number> {
  const path = `businesses/${businessId}/products/${input.product.id}`;
  const qty = safePositive(input.quantity);
  if (qty <= 0) throw new Error('Quantity must be greater than zero.');

  let delta = qty;
  if (input.type === 'damaged' || input.type === 'sale') {
    delta = -qty;
  } else if (input.type === 'adjustment') {
    // Caller sets absolute new quantity or delta — treat negative note carefully; here we support positive restock or direct set
    delta = qty - input.product.quantity;
  }
  const previousQty = input.product.quantity;
  const newQty = input.type === 'adjustment' ? qty : previousQty + delta;
  if (newQty < 0) {
    throw new Error(`Cannot reduce stock below 0 (current: ${previousQty}).`);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'businesses', businessId, 'products', input.product.id), {
      quantity: newQty,
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, 'businesses', businessId, 'stock_movements', makeId('mov')), {
      ownerId: businessId,
      businessId,
      productId: input.product.id,
      productName: input.product.name,
      type: input.type,
      quantityChange: newQty - previousQty,
      previousQty,
      newQty,
      unitCost: input.product.purchaseCost,
      note: clamp(input.note || `${input.type} stock update`, 240),
      supplierId: input.supplierId ? clamp(input.supplierId, 128) : '',
      createdAt: serverTimestamp()
    });

    if (newQty === 0) {
      batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
        ownerId: businessId,
        businessId,
        type: 'out_of_stock',
        message: `${input.product.name} is now out of stock.`,
        isRead: false,
        createdAt: serverTimestamp()
      });
    } else if (newQty <= input.product.minStockLevel) {
      batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
        ownerId: businessId,
        businessId,
        type: 'low_stock',
        message: `${input.product.name} is low on stock (${newQty} left).`,
        isRead: false,
        createdAt: serverTimestamp()
      });
    } else {
      batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
        ownerId: businessId,
        businessId,
        type: 'adjustment',
        message: `${input.product.name} updated: ${previousQty} → ${newQty} units.`,
        isRead: false,
        createdAt: serverTimestamp()
      });
    }

    await batch.commit();
    return newQty;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Atomic POS Checkout (with optional Customer Debtor linking) ---
export async function completeSale(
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
  }
): Promise<{ sale: Sale; items: SaleItem[] }> {
  const path = `businesses/${businessId}/sales`;
  if (!input.cart.length) throw new Error('Cart is empty.');

  let subtotalAmount = 0;
  let totalCost = 0;
  const normalizedLines = input.cart.map((line) => {
    const isPack =
      line.mode === 'pack' &&
      Number(line.product.unitsPerPack || 0) > 1 &&
      Number(line.product.packPrice || 0) > 0;
    const perPack = isPack ? Number(line.product.unitsPerPack) : 1;
    const baseUnits = line.quantity * perPack;
    const linePrice = isPack ? Number(line.product.packPrice) : line.product.sellingPrice;
    const lineSubtotal = linePrice * line.quantity;

    if (line.quantity <= 0) throw new Error(`Invalid quantity for ${line.product.name}.`);
    if (baseUnits > line.product.quantity) {
      throw new Error(
        `Not enough stock for ${line.product.name}. Need ${baseUnits} pcs, available: ${line.product.quantity} pcs.`
      );
    }
    subtotalAmount += lineSubtotal;
    totalCost += line.product.purchaseCost * baseUnits;
    return {
      product: line.product,
      count: line.quantity,
      baseUnits,
      unitPrice: isPack ? linePrice / perPack : line.product.sellingPrice,
      unitLabel: isPack ? clamp(line.product.packName || 'Carton', 40) : 'Piece',
      packsSold: isPack ? line.quantity : 0,
      subtotal: lineSubtotal
    };
  });

  const discountAmount = Math.min(subtotalAmount, safeNonNegative(input.discountAmount ?? 0));
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);

  const isCredit = input.paymentMethod === 'Credit';
  const isSplit = input.paymentMethod === 'Split';

  const splitCash = isSplit ? safeNonNegative(input.splitCash ?? 0) : 0;
  const splitTransfer = isSplit ? safeNonNegative(input.splitTransfer ?? 0) : 0;
  const splitPos = isSplit ? safeNonNegative(input.splitPos ?? 0) : 0;
  const splitSum = splitCash + splitTransfer + splitPos;

  if (isSplit && Math.abs(splitSum - totalAmount) > 0.5 && splitSum < totalAmount) {
    throw new Error(`Split payment total (${splitSum.toLocaleString('en-NG')}) must cover ₦${totalAmount.toLocaleString('en-NG')}.`);
  }

  const paidNow = isCredit
    ? Math.min(totalAmount, safeNonNegative(input.amountPaid ?? 0))
    : totalAmount;
  const balanceDue = Math.max(0, totalAmount - paidNow);
  const status: 'paid' | 'partial' | 'credit' =
    balanceDue <= 0 ? 'paid' : paidNow > 0 ? 'partial' : 'credit';

  const cleanCustomerName = clamp(
    input.existingCustomer?.name || input.customerName || (isCredit ? 'Credit Customer' : 'Walk-in Customer'),
    120
  );
  const cleanCustomerPhone = clamp(input.existingCustomer?.phone || input.customerPhone || '', 32);

  const saleId = makeId('sale');
  const receiptNumber = `SP-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
  const nowIso = new Date().toISOString();

  let linkedCustomerId = input.existingCustomer?.id || '';

  try {
    const batch = writeBatch(db);

    if (isCredit && balanceDue > 0) {
      if (input.existingCustomer) {
        const custRef = doc(db, 'businesses', businessId, 'customers', input.existingCustomer.id);
        const custUpdate: Record<string, unknown> = {
          totalCredit: safeNonNegative(input.existingCustomer.totalCredit + totalAmount),
          balanceOwed: safeNonNegative(input.existingCustomer.balanceOwed + balanceDue),
          updatedAt: serverTimestamp()
        };
        if (paidNow > 0) {
          custUpdate.totalPaid = safeNonNegative(input.existingCustomer.totalPaid + paidNow);
        }
        batch.update(custRef, custUpdate);
      } else {
        linkedCustomerId = makeId('cust');
        batch.set(doc(db, 'businesses', businessId, 'customers', linkedCustomerId), {
          ownerId: businessId,
          businessId,
          name: cleanCustomerName,
          phone: cleanCustomerPhone,
          address: '',
          totalCredit: safeNonNegative(totalAmount),
          totalPaid: safeNonNegative(paidNow),
          balanceOwed: safeNonNegative(balanceDue),
          notes: `Auto-added from receipt ${receiptNumber}`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      if (paidNow > 0) {
        batch.set(doc(db, 'businesses', businessId, 'customer_payments', makeId('cpay')), {
          ownerId: businessId,
          businessId,
          customerId: linkedCustomerId,
          customerName: cleanCustomerName,
          amount: safePositive(paidNow),
          paymentMethod: 'Cash',
          note: `Deposit on credit receipt ${receiptNumber}`,
          paymentDate: safeDateString(),
          createdAt: serverTimestamp()
        });
      }
    }

    batch.set(doc(db, 'businesses', businessId, 'sales', saleId), {
      ownerId: businessId,
      businessId,
      receiptNumber,
      subtotalAmount: safeNonNegative(subtotalAmount),
      discountAmount: safeNonNegative(discountAmount),
      totalAmount: safeNonNegative(totalAmount),
      totalCost: safeNonNegative(totalCost),
      splitCash: safeNonNegative(splitCash),
      splitTransfer: safeNonNegative(splitTransfer),
      splitPos: safeNonNegative(splitPos),
      amountPaid: safeNonNegative(paidNow),
      balanceDue: safeNonNegative(balanceDue),
      paymentMethod: input.paymentMethod,
      customerId: linkedCustomerId,
      customerName: cleanCustomerName,
      customerPhone: cleanCustomerPhone,
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const createdItems: SaleItem[] = [];
    for (const line of normalizedLines) {
      const itemId = makeId('sitem');
      batch.set(doc(db, 'businesses', businessId, 'sale_items', itemId), {
        ownerId: businessId,
        businessId,
        saleId,
        productId: line.product.id,
        productName: clamp(line.product.name, 140),
        quantity: line.baseUnits,
        unitLabel: line.unitLabel,
        packsSold: line.packsSold,
        unitCostSnapshot: safeNonNegative(line.product.purchaseCost),
        unitPriceSnapshot: safeNonNegative(line.unitPrice),
        subtotal: safeNonNegative(line.subtotal),
        createdAt: serverTimestamp()
      });

      const previousQty = line.product.quantity;
      const newQty = Math.max(0, previousQty - line.baseUnits);
      batch.update(doc(db, 'businesses', businessId, 'products', line.product.id), {
        quantity: newQty,
        updatedAt: serverTimestamp()
      });

      batch.set(doc(db, 'businesses', businessId, 'stock_movements', makeId('mov')), {
        ownerId: businessId,
        businessId,
        productId: line.product.id,
        productName: clamp(line.product.name, 140),
        type: 'sale',
        quantityChange: -line.baseUnits,
        previousQty,
        newQty,
        unitCost: safeNonNegative(line.product.purchaseCost),
        note: clamp(
          line.packsSold > 0
            ? `Receipt ${receiptNumber} (${line.packsSold} ${line.unitLabel})`
            : `Receipt ${receiptNumber}`,
          240
        ),
        supplierId: '',
        createdAt: serverTimestamp()
      });

      if (newQty === 0) {
        batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
          ownerId: businessId,
          businessId,
          type: 'out_of_stock',
          message: `${line.product.name} sold out (0 units left).`,
          isRead: false,
          createdAt: serverTimestamp()
        });
      } else if (newQty <= line.product.minStockLevel) {
        batch.set(doc(db, 'businesses', businessId, 'notifications', makeId('not')), {
          ownerId: businessId,
          businessId,
          type: 'low_stock',
          message: `${line.product.name} is low on stock (${newQty} left).`,
          isRead: false,
          createdAt: serverTimestamp()
        });
      }

      createdItems.push({
        id: itemId,
        ownerId: businessId,
        businessId,
        saleId,
        productId: line.product.id,
        productName: line.product.name,
        quantity: line.baseUnits,
        unitLabel: line.unitLabel,
        packsSold: line.packsSold,
        unitCostSnapshot: line.product.purchaseCost,
        unitPriceSnapshot: line.unitPrice,
        subtotal: line.subtotal,
        createdAt: nowIso
      });
    }

    await batch.commit();

    return {
      sale: {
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
        customerId: linkedCustomerId,
        customerName: cleanCustomerName,
        customerPhone: cleanCustomerPhone,
        status,
        createdAt: nowIso,
        updatedAt: nowIso
      },
      items: createdItems
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Customer Debtors Book ---
export async function saveCustomer(
  businessId: string,
  input: {
    id?: string;
    name: string;
    phone?: string;
    address?: string;
    notes?: string;
    openingBalance?: number;
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const customerId = input.id || makeId('cust');
  const path = `businesses/${businessId}/customers/${customerId}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'businesses', businessId, 'customers', customerId), {
        name: clamp(input.name, 120),
        phone: clamp(input.phone, 32),
        address: clamp(input.address, 240),
        notes: clamp(input.notes, 240),
        updatedAt: serverTimestamp()
      });
    } else {
      const opening = safeNonNegative(input.openingBalance ?? 0);
      await setDoc(doc(db, 'businesses', businessId, 'customers', customerId), {
        ownerId: businessId,
        businessId,
        name: clamp(input.name, 120),
        phone: clamp(input.phone, 32),
        address: clamp(input.address, 240),
        totalCredit: opening,
        totalPaid: 0,
        balanceOwed: opening,
        notes: clamp(input.notes, 240),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return customerId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCustomer(businessId: string, customerId: string): Promise<void> {
  const path = `businesses/${businessId}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordCustomerRepayment(
  businessId: string,
  input: {
    customer: Customer;
    amount: number;
    paymentMethod: RepaymentMethod;
    paymentDate?: string;
    note?: string;
  }
): Promise<number> {
  const path = `businesses/${businessId}/customers/${input.customer.id}`;
  const amount = safePositive(input.amount);
  if (amount <= 0) throw new Error('Payment amount must be greater than ₦0.');

  const appliedAmount = Math.min(amount, input.customer.balanceOwed > 0 ? input.customer.balanceOwed : amount);
  const newBalance = Math.max(0, input.customer.balanceOwed - appliedAmount);
  const newTotalPaid = safeNonNegative(input.customer.totalPaid + appliedAmount);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'businesses', businessId, 'customers', input.customer.id), {
      totalPaid: newTotalPaid,
      balanceOwed: newBalance,
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, 'businesses', businessId, 'customer_payments', makeId('cpay')), {
      ownerId: businessId,
      businessId,
      customerId: input.customer.id,
      customerName: clamp(input.customer.name, 120),
      amount: appliedAmount,
      paymentMethod: input.paymentMethod,
      note: clamp(input.note || 'Debt repayment', 240),
      paymentDate: safeDateString(input.paymentDate),
      createdAt: serverTimestamp()
    });
    await batch.commit();
    return newBalance;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Expenses ---
export async function saveExpense(
  businessId: string,
  input: {
    id?: string;
    category: ExpenseCategory;
    amount: number;
    description?: string;
    expenseDate?: string;
  }
): Promise<void> {
  const isEdit = Boolean(input.id);
  const expenseId = input.id || makeId('exp');
  const path = `businesses/${businessId}/expenses/${expenseId}`;
  const amount = safePositive(input.amount);
  if (amount <= 0) throw new Error('Expense amount must be greater than ₦0.');

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'businesses', businessId, 'expenses', expenseId), {
        category: input.category,
        amount,
        description: clamp(input.description, 240),
        expenseDate: safeDateString(input.expenseDate),
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(db, 'businesses', businessId, 'expenses', expenseId), {
        ownerId: businessId,
        businessId,
        category: input.category,
        amount,
        description: clamp(input.description, 240),
        expenseDate: safeDateString(input.expenseDate),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteExpense(businessId: string, expenseId: string): Promise<void> {
  const path = `businesses/${businessId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Suppliers ---
export async function saveSupplier(
  businessId: string,
  input: {
    id?: string;
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    outstandingBalance?: number;
  }
): Promise<void> {
  const isEdit = Boolean(input.id);
  const supplierId = input.id || makeId('sup');
  const path = `businesses/${businessId}/suppliers/${supplierId}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'businesses', businessId, 'suppliers', supplierId), {
        name: clamp(input.name, 120),
        phone: clamp(input.phone, 32),
        email: clamp(input.email, 160),
        address: clamp(input.address, 240),
        outstandingBalance: safeNonNegative(input.outstandingBalance ?? 0),
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(db, 'businesses', businessId, 'suppliers', supplierId), {
        ownerId: businessId,
        businessId,
        name: clamp(input.name, 120),
        phone: clamp(input.phone, 32),
        email: clamp(input.email, 160),
        address: clamp(input.address, 240),
        outstandingBalance: safeNonNegative(input.outstandingBalance ?? 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function recordSupplierPurchase(
  businessId: string,
  input: {
    supplier: Supplier;
    totalAmount: number;
    amountPaid: number;
    note?: string;
    purchaseDate?: string;
    product?: Product | null;
    restockQty?: number;
  }
): Promise<void> {
  const path = `businesses/${businessId}/supplier_purchases`;
  const totalAmount = safeNonNegative(input.totalAmount);
  const amountPaid = Math.min(totalAmount, safeNonNegative(input.amountPaid));
  const balanceDue = Math.max(0, totalAmount - amountPaid);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', businessId, 'supplier_purchases', makeId('sp')), {
      ownerId: businessId,
      businessId,
      supplierId: input.supplier.id,
      totalAmount,
      amountPaid,
      balanceDue,
      note: clamp(input.note, 240),
      purchaseDate: safeDateString(input.purchaseDate),
      createdAt: serverTimestamp()
    });
    batch.update(doc(db, 'businesses', businessId, 'suppliers', input.supplier.id), {
      outstandingBalance: safeNonNegative(input.supplier.outstandingBalance + balanceDue),
      updatedAt: serverTimestamp()
    });

    if (input.product && input.restockQty && input.restockQty > 0) {
      const prevQty = input.product.quantity;
      const newQty = prevQty + input.restockQty;
      batch.update(doc(db, 'businesses', businessId, 'products', input.product.id), {
        quantity: newQty,
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, 'businesses', businessId, 'stock_movements', makeId('mov')), {
        ownerId: businessId,
        businessId,
        productId: input.product.id,
        productName: clamp(input.product.name, 140),
        type: 'purchase',
        quantityChange: input.restockQty,
        previousQty: prevQty,
        newQty,
        unitCost: input.product.purchaseCost,
        note: clamp(input.note || `Restock from ${input.supplier.name}`, 240),
        supplierId: input.supplier.id,
        createdAt: serverTimestamp()
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordSupplierPayment(
  businessId: string,
  input: {
    supplier: Supplier;
    amount: number;
    paymentMethod: RepaymentMethod;
    paymentDate?: string;
    note?: string;
  }
): Promise<void> {
  const path = `businesses/${businessId}/supplier_payments`;
  const amount = safePositive(input.amount);
  if (amount <= 0) throw new Error('Payment amount must be greater than ₦0.');
  const newBalance = Math.max(0, input.supplier.outstandingBalance - amount);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', businessId, 'supplier_payments', makeId('spay')), {
      ownerId: businessId,
      businessId,
      supplierId: input.supplier.id,
      amount,
      paymentMethod: input.paymentMethod,
      note: clamp(input.note || 'Supplier balance payment', 240),
      paymentDate: safeDateString(input.paymentDate),
      createdAt: serverTimestamp()
    });
    batch.update(doc(db, 'businesses', businessId, 'suppliers', input.supplier.id), {
      outstandingBalance: newBalance,
      updatedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markAllNotificationsRead(
  businessId: string,
  notifications: AppNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead);
  if (!unread.length) return;
  const path = `businesses/${businessId}/notifications`;
  try {
    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'businesses', businessId, 'notifications', n.id), { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
