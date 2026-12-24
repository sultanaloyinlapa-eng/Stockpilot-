import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { PLAN_MAP, STARTER_TRIAL_DAYS } from './plans';
import { toLocalDateKey } from './whatsapp';
import {
  BUSINESS_TYPES,
  type AppNotification,
  type Business,
  type BusinessType,
  type CashierProfile,
  type Customer,
  type CustomerPayment,
  type Expense,
  type ExpenseCategory,
  type MovementType,
  type PaymentMethod,
  type PlanType,
  type Product,
  type RepaymentMethod,
  type Sale,
  type SaleItem,
  type StockMovement,
  type Supplier,
  type SupplierPayment,
  type SupplierPurchase,
  type UpgradeRequest,
  type UpgradeRequestStatus,
  type WorkspaceData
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
  return toLocalDateKey();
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

function mapCashiers(raw: unknown): CashierProfile[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 10)
    .map((item) => {
      const c = item as Partial<CashierProfile>;
      return {
        id: clamp(c.id, 64),
        name: clamp(c.name, 60),
        pinHash: clamp(c.pinHash, 128),
        active: c.active !== false,
        createdAt: clamp(c.createdAt || new Date().toISOString(), 40)
      };
    })
    .filter((c) => Boolean(c.id && c.name && c.pinHash));
}

function mapBusinessSnap(id: string, d: Record<string, unknown>): Business {
  const resolvedExpiresAt = d.planExpiresTimestamp
    ? tsToIso(d.planExpiresTimestamp)
    : String(d.planExpiresAt || '');
  return {
    id,
    ownerId: String(d.ownerId || id),
    ownerName: String(d.ownerName || 'Shop Owner'),
    ownerEmail: String(d.ownerEmail || ''),
    name: String(d.name || 'My SM-STOCKS Shop'),
    businessType: BUSINESS_TYPES.includes(d.businessType as BusinessType)
      ? (d.businessType as BusinessType)
      : 'Provision Store',
    phone: String(d.phone || ''),
    address: String(d.address || ''),
    plan: ((d.plan as PlanType) || 'free'),
    planExpiresAt: resolvedExpiresAt,
    trialUsed: Boolean(d.trialUsed),
    bankName: String(d.bankName || ''),
    accountNumber: String(d.accountNumber || ''),
    accountName: String(d.accountName || ''),
    privacyPinHash: String(d.privacyPinHash || ''),
    cashiers: mapCashiers(d.cashiers),
    receiptFooter: String(d.receiptFooter || ''),
    openingCashFloat: typeof d.openingCashFloat === 'number' ? d.openingCashFloat : 0,
    openingCashFloatDate: String(d.openingCashFloatDate || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt)
  };
}

// --- Business Profile ---
export async function getBusiness(uid: string): Promise<Business | null> {
  const path = `businesses/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'businesses', uid));
    if (!snap.exists()) return null;
    return mapBusinessSnap(snap.id, snap.data() as Record<string, unknown>);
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
}): Promise<Business> {
  const path = `businesses/${input.uid}`;
  const cleanEmail = clamp(input.ownerEmail, 200);
  if (cleanEmail.length < 3) {
    throw new Error(
      'Your Google account did not provide an email address. Please sign in with a verified Gmail or Google account.'
    );
  }
  const safeType: BusinessType = BUSINESS_TYPES.includes(input.businessType)
    ? input.businessType
    : 'Provision Store';
  try {
    const payload = {
      ownerId: input.uid,
      ownerName: clamp(input.ownerName, 120) || 'Shop Owner',
      ownerEmail: cleanEmail,
      name: clamp(input.name, 120) || 'My SM-STOCKS Shop',
      businessType: safeType,
      phone: clamp(input.phone, 32),
      address: clamp(input.address, 240),
      plan: 'free' as PlanType,
      planExpiresAt: '',
      trialUsed: false,
      cashiers: [] as CashierProfile[],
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
      planExpiresAt: '',
      trialUsed: false,
      cashiers: [],
      createdAt: now,
      updatedAt: now
    };
  } catch (error) {
    // Handle race / stale offline cache where shop document already exists on server
    try {
      const serverSnap = await getDocFromServer(doc(db, 'businesses', input.uid));
      if (serverSnap.exists()) {
        return mapBusinessSnap(serverSnap.id, serverSnap.data() as Record<string, unknown>);
      }
    } catch {
      // Ignore secondary probe error and report original create error
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = Array.from(new Uint8Array(hashBuffer));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPrivacyPin(uid: string, pin: string): Promise<string> {
  return sha256Hex(`stockpilot-pin-v1:${uid}:${pin.trim()}`);
}

export async function verifyOwnerPin(uid: string, pin: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  const legacyHash = await hashPrivacyPin(uid, pin);
  if (legacyHash === storedHash) return true;
  const brandHash = await sha256Hex(`smstocks-pin-v1:${uid}:${pin.trim()}`);
  return brandHash === storedHash;
}

export async function hashCashierPin(uid: string, cashierId: string, pin: string): Promise<string> {
  return sha256Hex(`smstocks-cashier-pin-v1:${uid}:${cashierId}:${pin.trim()}`);
}

export async function startStarterTrial(
  uid: string
): Promise<{ plan: PlanType; planExpiresAt: string; trialUsed: boolean }> {
  const path = `businesses/${uid}`;
  const expiresMs = Date.now() + STARTER_TRIAL_DAYS * 86400000;
  const planExpiresAt = new Date(expiresMs).toISOString();
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      plan: 'starter',
      trialUsed: true,
      planExpiresAt,
      planExpiresTimestamp: Timestamp.fromMillis(expiresMs),
      updatedAt: serverTimestamp()
    });
    return { plan: 'starter', planExpiresAt, trialUsed: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBusiness(
  uid: string,
  updates: Partial<
    Pick<
      Business,
      | 'ownerName'
      | 'name'
      | 'businessType'
      | 'phone'
      | 'address'
      | 'bankName'
      | 'accountNumber'
      | 'accountName'
      | 'privacyPinHash'
      | 'cashiers'
      | 'receiptFooter'
      | 'openingCashFloat'
      | 'openingCashFloatDate'
    >
  >
): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.ownerName !== undefined) payload.ownerName = clamp(updates.ownerName, 120) || 'Shop Owner';
    if (updates.name !== undefined) payload.name = clamp(updates.name, 120) || 'My SM-STOCKS Shop';
    if (updates.businessType !== undefined && BUSINESS_TYPES.includes(updates.businessType)) {
      payload.businessType = updates.businessType;
    }
    if (updates.phone !== undefined) payload.phone = clamp(updates.phone, 32);
    if (updates.address !== undefined) payload.address = clamp(updates.address, 240);
    if (updates.bankName !== undefined) payload.bankName = clamp(updates.bankName, 80);
    if (updates.accountNumber !== undefined) payload.accountNumber = clamp(updates.accountNumber, 24);
    if (updates.accountName !== undefined) payload.accountName = clamp(updates.accountName, 120);
    if (updates.privacyPinHash !== undefined) payload.privacyPinHash = clamp(updates.privacyPinHash, 128);
    if (updates.cashiers !== undefined) payload.cashiers = mapCashiers(updates.cashiers);
    if (updates.receiptFooter !== undefined) payload.receiptFooter = clamp(updates.receiptFooter, 240);
    if (updates.openingCashFloat !== undefined) payload.openingCashFloat = safeNonNegative(updates.openingCashFloat);
    if (updates.openingCashFloatDate !== undefined) {
      const d = updates.openingCashFloatDate;
      payload.openingCashFloatDate = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
    }
    await updateDoc(doc(db, 'businesses', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- OPay Subscription Upgrade Requests & Admin Plan Management ---
export async function submitUpgradeRequest(
  business: Business,
  input: {
    requestedPlan: Exclude<PlanType, 'free'>;
    senderName: string;
    transferNote?: string;
  }
): Promise<UpgradeRequest> {
  const requestId = makeId('upg');
  const path = `upgrade_requests/${requestId}`;
  const cleanSender = clamp(input.senderName || business.ownerName, 120);
  if (!cleanSender) throw new Error('Enter the OPay / bank sender name.');
  const amountNaira = PLAN_MAP[input.requestedPlan].price;
  const cleanNote = clamp(input.transferNote || '', 240);

  try {
    await setDoc(doc(db, 'upgrade_requests', requestId), {
      ownerId: business.id,
      businessId: business.id,
      ownerEmail: clamp(business.ownerEmail, 200),
      ownerName: clamp(business.ownerName || 'Shop Owner', 120),
      shopName: clamp(business.name || 'Shop', 120),
      requestedPlan: input.requestedPlan,
      amountNaira,
      senderName: cleanSender,
      transferNote: cleanNote,
      status: 'pending' as UpgradeRequestStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    const nowIso = new Date().toISOString();
    return {
      id: requestId,
      ownerId: business.id,
      businessId: business.id,
      ownerEmail: business.ownerEmail,
      ownerName: business.ownerName,
      shopName: business.name,
      requestedPlan: input.requestedPlan,
      amountNaira,
      senderName: cleanSender,
      transferNote: cleanNote,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadMyUpgradeRequests(uid: string): Promise<UpgradeRequest[]> {
  const path = 'upgrade_requests';
  try {
    const q = query(collection(db, 'upgrade_requests'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: d.ownerId,
          businessId: d.businessId,
          ownerEmail: d.ownerEmail,
          ownerName: d.ownerName,
          shopName: d.shopName,
          requestedPlan: d.requestedPlan as Exclude<PlanType, 'free'>,
          amountNaira: Number(d.amountNaira || 0),
          senderName: d.senderName || '',
          transferNote: d.transferNote || '',
          status: (d.status || 'pending') as UpgradeRequestStatus,
          adminNote: d.adminNote || '',
          reviewedAt: d.reviewedAt || '',
          createdAt: tsToIso(d.createdAt),
          updatedAt: tsToIso(d.updatedAt)
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminLoadAllUpgradeRequests(): Promise<UpgradeRequest[]> {
  const path = 'upgrade_requests';
  try {
    const q = query(collection(db, 'upgrade_requests'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: d.ownerId,
        businessId: d.businessId,
        ownerEmail: d.ownerEmail,
        ownerName: d.ownerName,
        shopName: d.shopName,
        requestedPlan: d.requestedPlan as Exclude<PlanType, 'free'>,
        amountNaira: Number(d.amountNaira || 0),
        senderName: d.senderName || '',
        transferNote: d.transferNote || '',
        status: (d.status || 'pending') as UpgradeRequestStatus,
        adminNote: d.adminNote || '',
        reviewedAt: d.reviewedAt || '',
        createdAt: tsToIso(d.createdAt),
        updatedAt: tsToIso(d.updatedAt)
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminLoadAllBusinesses(): Promise<Business[]> {
  const path = 'businesses';
  try {
    const q = query(collection(db, 'businesses'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const resolvedExpiresAt = d.planExpiresTimestamp
        ? tsToIso(d.planExpiresTimestamp)
        : d.planExpiresAt || '';
      return {
        id: docSnap.id,
        ownerId: d.ownerId,
        ownerName: d.ownerName || 'Shop Owner',
        ownerEmail: d.ownerEmail || '',
        name: d.name || 'Shop',
        businessType: d.businessType as BusinessType,
        phone: d.phone || '',
        address: d.address || '',
        plan: (d.plan || 'free') as PlanType,
        planExpiresAt: resolvedExpiresAt,
        trialUsed: Boolean(d.trialUsed),
        bankName: d.bankName || '',
        accountNumber: d.accountNumber || '',
        accountName: d.accountName || '',
        privacyPinHash: d.privacyPinHash || '',
        cashiers: mapCashiers(d.cashiers),
        receiptFooter: d.receiptFooter || '',
        openingCashFloat: typeof d.openingCashFloat === 'number' ? d.openingCashFloat : 0,
        openingCashFloatDate: d.openingCashFloatDate || '',
        createdAt: tsToIso(d.createdAt),
        updatedAt: tsToIso(d.updatedAt)
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSetBusinessPlan(input: {
  businessId: string;
  plan: PlanType;
  durationDays?: number;
  currentExpiresAt?: string;
  requestId?: string;
  adminNote?: string;
  setTrialUsed?: boolean;
}): Promise<{ plan: PlanType; planExpiresAt: string }> {
  const path = `businesses/${input.businessId}`;
  const days = Math.max(1, Math.round(input.durationDays ?? 30));

  let planExpiresAt = '';
  let planExpiresTimestamp: Timestamp | null = null;
  if (input.plan !== 'free') {
    const existingMs = input.currentExpiresAt ? new Date(input.currentExpiresAt).getTime() : 0;
    const baseMs = Number.isFinite(existingMs) && existingMs > Date.now() ? existingMs : Date.now();
    const targetMs = baseMs + days * 86400000;
    planExpiresAt = new Date(targetMs).toISOString();
    planExpiresTimestamp = Timestamp.fromMillis(targetMs);
  }

  try {
    const batch = writeBatch(db);
    const bizUpdates: Record<string, unknown> = {
      plan: input.plan,
      planExpiresAt,
      planExpiresTimestamp,
      updatedAt: serverTimestamp()
    };
    if (input.setTrialUsed !== undefined) {
      bizUpdates.trialUsed = Boolean(input.setTrialUsed);
    }
    batch.update(doc(db, 'businesses', input.businessId), bizUpdates);
    if (input.requestId) {
      batch.update(doc(db, 'upgrade_requests', input.requestId), {
        status: 'approved',
        adminNote: clamp(input.adminNote || `Activated ${PLAN_MAP[input.plan].name} for ${days} days`, 240),
        reviewedAt: new Date().toISOString(),
        updatedAt: serverTimestamp()
      });
    }
    await batch.commit();
    return { plan: input.plan, planExpiresAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRejectUpgradeRequest(requestId: string, adminNote?: string): Promise<void> {
  const path = `upgrade_requests/${requestId}`;
  try {
    await updateDoc(doc(db, 'upgrade_requests', requestId), {
      status: 'rejected',
      adminNote: clamp(adminNote || 'Transfer could not be verified. Please resend proof on WhatsApp.', 240),
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp()
    });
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
      message: clamp(`Voided receipt ${input.sale.receiptNumber} (${cleanReason}) — stock restored.`, 240),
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
    expiryDate?: string;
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
  const name = clamp(input.name, 140) || 'Unnamed Product';
  const category = clamp(input.category, 80) || 'General';
  const barcode = clamp(input.barcode, 64);
  const unitsPerPack = safeNonNegative(input.unitsPerPack ?? 0);
  const packName = unitsPerPack > 1 ? clamp(input.packName, 40) || 'Carton' : '';
  const packPrice = unitsPerPack > 1 ? safeNonNegative(input.packPrice ?? 0) : 0;
  const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test((input.expiryDate || '').trim())
    ? (input.expiryDate || '').trim()
    : '';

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
        expiryDate,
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
        expiryDate,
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
    expiryDate?: string;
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
        const category = clamp(raw.category, 80) || 'General';
        const barcode = clamp(raw.barcode, 64);
        const purchaseCost = safeNonNegative(raw.purchaseCost);
        const sellingPrice = safeNonNegative(raw.sellingPrice);
        const quantity = safeNonNegative(raw.quantity);
        const minStockLevel = safeNonNegative(raw.minStockLevel ?? 5);
        const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test((raw.expiryDate || '').trim())
          ? (raw.expiryDate || '').trim()
          : '';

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
          ...(expiryDate ? { expiryDate } : {}),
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

// --- Atomic POS Checkout (with optional Customer Debtor linking & Cashier attribution) ---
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
    cashier?: { id: string; name: string } | null;
    saleIdOverride?: string;
    receiptNumberOverride?: string;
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
  const cashierId = input.cashier?.id ? clamp(input.cashier.id, 64) : '';
  const cashierName = input.cashier?.name ? clamp(input.cashier.name, 80) : '';

  const saleId = input.saleIdOverride ? sanitizeDocId(input.saleIdOverride, 'sale') : makeId('sale');
  const receiptNumber =
    clamp(input.receiptNumberOverride, 64) ||
    `SM-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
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
          ...(cashierId ? { cashierId } : {}),
          ...(cashierName ? { cashierName } : {}),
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
      ...(cashierId ? { cashierId } : {}),
      ...(cashierName ? { cashierName } : {}),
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
        cashierId,
        cashierName,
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
    creditLimit?: number;
    openingBalance?: number;
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const customerId = input.id || makeId('cust');
  const path = `businesses/${businessId}/customers/${customerId}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'businesses', businessId, 'customers', customerId), {
        name: clamp(input.name, 120) || 'Customer',
        phone: clamp(input.phone, 32),
        address: clamp(input.address, 240),
        creditLimit: safeNonNegative(input.creditLimit ?? 0),
        notes: clamp(input.notes, 240),
        updatedAt: serverTimestamp()
      });
    } else {
      const opening = safeNonNegative(input.openingBalance ?? 0);
      await setDoc(doc(db, 'businesses', businessId, 'customers', customerId), {
        ownerId: businessId,
        businessId,
        name: clamp(input.name, 120) || 'Customer',
        phone: clamp(input.phone, 32),
        address: clamp(input.address, 240),
        totalCredit: opening,
        totalPaid: 0,
        balanceOwed: opening,
        creditLimit: safeNonNegative(input.creditLimit ?? 0),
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
    cashier?: { id: string; name: string } | null;
  }
): Promise<number> {
  const path = `businesses/${businessId}/customers/${input.customer.id}`;
  const amount = safePositive(input.amount);
  if (amount <= 0) throw new Error('Payment amount must be greater than ₦0.');

  const appliedAmount = Math.min(amount, input.customer.balanceOwed > 0 ? input.customer.balanceOwed : amount);
  const newBalance = Math.max(0, input.customer.balanceOwed - appliedAmount);
  const newTotalPaid = safeNonNegative(input.customer.totalPaid + appliedAmount);
  const cashierId = input.cashier?.id ? clamp(input.cashier.id, 64) : '';
  const cashierName = input.cashier?.name ? clamp(input.cashier.name, 80) : '';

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
      ...(cashierId ? { cashierId } : {}),
      ...(cashierName ? { cashierName } : {}),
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
        name: clamp(input.name, 120) || 'Supplier',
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
        name: clamp(input.name, 120) || 'Supplier',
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
    const CHUNK = 400;
    for (let i = 0; i < unread.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const n of unread.slice(i, i + CHUNK)) {
        batch.update(doc(db, 'businesses', businessId, 'notifications', n.id), { isRead: true });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Bulk / Percentage Price Update ---
export async function batchUpdateProductPrices(
  businessId: string,
  updates: Array<{
    productId: string;
    sellingPrice: number;
    purchaseCost?: number;
    packPrice?: number;
  }>
): Promise<number> {
  if (!updates.length) return 0;
  const path = `businesses/${businessId}/products`;
  try {
    const CHUNK = 400;
    for (let i = 0; i < updates.length; i += CHUNK) {
      const slice = updates.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const u of slice) {
        const payload: Record<string, unknown> = {
          sellingPrice: safeNonNegative(u.sellingPrice),
          updatedAt: serverTimestamp()
        };
        if (u.purchaseCost !== undefined) payload.purchaseCost = safeNonNegative(u.purchaseCost);
        if (u.packPrice !== undefined) payload.packPrice = safeNonNegative(u.packPrice);
        batch.update(doc(db, 'businesses', businessId, 'products', u.productId), payload);
      }
      await batch.commit();
    }
    return updates.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Batch Phone Stock-Count Adjustments ---
export async function applyStockCountAdjustments(
  businessId: string,
  adjustments: Array<{ product: Product; countedQty: number; note?: string }>
): Promise<number> {
  const changed = adjustments.filter(
    (a) => Number.isFinite(a.countedQty) && a.countedQty >= 0 && Math.round(a.countedQty) !== a.product.quantity
  );
  if (!changed.length) return 0;
  const path = `businesses/${businessId}/products`;
  try {
    const CHUNK = 200; // 2 writes per product
    for (let i = 0; i < changed.length; i += CHUNK) {
      const slice = changed.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const newQty = safeNonNegative(Math.round(entry.countedQty));
        const previousQty = entry.product.quantity;
        const delta = newQty - previousQty;
        batch.update(doc(db, 'businesses', businessId, 'products', entry.product.id), {
          quantity: newQty,
          updatedAt: serverTimestamp()
        });
        batch.set(doc(db, 'businesses', businessId, 'stock_movements', makeId('mov')), {
          ownerId: businessId,
          businessId,
          productId: entry.product.id,
          productName: clamp(entry.product.name, 140),
          type: 'adjustment',
          quantityChange: delta,
          previousQty,
          newQty,
          unitCost: safeNonNegative(entry.product.purchaseCost),
          note: clamp(entry.note || `Stock count audit (${delta >= 0 ? `+${delta}` : delta})`, 240),
          supplierId: '',
          createdAt: serverTimestamp()
        });
      }
      await batch.commit();
    }
    return changed.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Full Shop JSON Backup & Safe Restore ---
export interface ShopBackupFile {
  app: 'SM-STOCKS' | 'StockPilot';
  version: 1;
  exportedAt: string;
  business: Partial<Business>;
  data: WorkspaceData;
}

export async function fetchAllWorkspaceForBackup(business: Business): Promise<ShopBackupFile> {
  const data = await loadWorkspaceData(business.id);
  const { privacyPinHash: _pin, ...safeBusiness } = business;
  void _pin;
  return {
    app: 'SM-STOCKS',
    version: 1,
    exportedAt: new Date().toISOString(),
    business: safeBusiness,
    data
  };
}

function sanitizeDocId(raw: unknown, prefix: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  return cleaned.length > 0 ? cleaned : makeId(prefix);
}

export async function restoreBackupToCloud(
  businessId: string,
  backup: ShopBackupFile
): Promise<{ products: number; customers: number; suppliers: number; expenses: number; sales: number }> {
  const existing = await loadWorkspaceData(businessId);
  const existingProductIds = new Set(existing.products.map((p) => p.id));
  const existingCustomerIds = new Set(existing.customers.map((c) => c.id));
  const existingSupplierIds = new Set(existing.suppliers.map((s) => s.id));
  const existingExpenseIds = new Set(existing.expenses.map((e) => e.id));
  const existingSaleIds = new Set(existing.sales.map((s) => s.id));
  const existingSaleItemIds = new Set(existing.saleItems.map((i) => i.id));
  const existingMovementIds = new Set(existing.stockMovements.map((m) => m.id));
  const existingCustPayIds = new Set(existing.customerPayments.map((p) => p.id));
  const existingSupPurIds = new Set(existing.supplierPurchases.map((p) => p.id));
  const existingSupPayIds = new Set(existing.supplierPayments.map((p) => p.id));

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const counts = { products: 0, customers: 0, suppliers: 0, expenses: 0, sales: 0 };

  const d = backup.data || ({} as WorkspaceData);

  // Restore business profile fields safely (never overwrite privacyPinHash or ownerId/email)
  if (backup.business) {
    const b = backup.business;
    await updateBusiness(businessId, {
      ...(b.name ? { name: b.name } : {}),
      ...(b.ownerName ? { ownerName: b.ownerName } : {}),
      ...(b.businessType ? { businessType: b.businessType } : {}),
      ...(b.phone !== undefined ? { phone: b.phone } : {}),
      ...(b.address !== undefined ? { address: b.address } : {}),
      ...(b.bankName !== undefined ? { bankName: b.bankName } : {}),
      ...(b.accountNumber !== undefined ? { accountNumber: b.accountNumber } : {}),
      ...(b.accountName !== undefined ? { accountName: b.accountName } : {}),
      ...(b.receiptFooter !== undefined ? { receiptFooter: b.receiptFooter } : {})
    });
  }

  for (const p of Array.isArray(d.products) ? d.products : []) {
    const id = sanitizeDocId(p.id, 'prod');
    const ref = doc(db, 'businesses', businessId, 'products', id);
    const unitsPerPack = safeNonNegative(p.unitsPerPack ?? 0);
    const fields = {
      name: clamp(p.name, 140) || 'Unnamed Product',
      category: clamp(p.category, 80) || 'General',
      barcode: clamp(p.barcode, 64),
      imageUrl: clamp(p.imageUrl, 65000),
      purchaseCost: safeNonNegative(p.purchaseCost),
      sellingPrice: safeNonNegative(p.sellingPrice),
      quantity: safeNonNegative(p.quantity),
      minStockLevel: safeNonNegative(p.minStockLevel),
      expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(String(p.expiryDate || '').trim())
        ? String(p.expiryDate).trim()
        : '',
      packName: unitsPerPack > 1 ? clamp(p.packName, 40) || 'Carton' : '',
      unitsPerPack: unitsPerPack > 1 ? unitsPerPack : 0,
      packPrice: unitsPerPack > 1 ? safeNonNegative(p.packPrice ?? 0) : 0,
      updatedAt: serverTimestamp()
    };
    if (existingProductIds.has(id)) {
      ops.push((batch) => batch.update(ref, fields));
    } else {
      ops.push((batch) =>
        batch.set(ref, { ownerId: businessId, businessId, ...fields, createdAt: serverTimestamp() })
      );
    }
    counts.products++;
  }

  for (const s of Array.isArray(d.suppliers) ? d.suppliers : []) {
    const id = sanitizeDocId(s.id, 'sup');
    const ref = doc(db, 'businesses', businessId, 'suppliers', id);
    const fields = {
      name: clamp(s.name || 'Supplier', 120),
      phone: clamp(s.phone, 32),
      email: clamp(s.email, 160),
      address: clamp(s.address, 240),
      outstandingBalance: safeNonNegative(s.outstandingBalance),
      updatedAt: serverTimestamp()
    };
    if (existingSupplierIds.has(id)) {
      ops.push((batch) => batch.update(ref, fields));
    } else {
      ops.push((batch) =>
        batch.set(ref, { ownerId: businessId, businessId, ...fields, createdAt: serverTimestamp() })
      );
    }
    counts.suppliers++;
  }

  for (const c of Array.isArray(d.customers) ? d.customers : []) {
    const id = sanitizeDocId(c.id, 'cust');
    const ref = doc(db, 'businesses', businessId, 'customers', id);
    if (existingCustomerIds.has(id)) {
      ops.push((batch) =>
        batch.update(ref, {
          name: clamp(c.name || 'Customer', 120),
          phone: clamp(c.phone, 32),
          address: clamp(c.address, 240),
          creditLimit: safeNonNegative(c.creditLimit ?? 0),
          notes: clamp(c.notes, 240),
          updatedAt: serverTimestamp()
        })
      );
    } else {
      ops.push((batch) =>
        batch.set(ref, {
          ownerId: businessId,
          businessId,
          name: clamp(c.name || 'Customer', 120),
          phone: clamp(c.phone, 32),
          address: clamp(c.address, 240),
          totalCredit: safeNonNegative(c.totalCredit),
          totalPaid: safeNonNegative(c.totalPaid),
          balanceOwed: safeNonNegative(c.balanceOwed),
          creditLimit: safeNonNegative(c.creditLimit ?? 0),
          notes: clamp(c.notes, 240),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
    }
    counts.customers++;
  }

  for (const e of Array.isArray(d.expenses) ? d.expenses : []) {
    const amt = safePositive(e.amount);
    if (amt <= 0) continue;
    const id = sanitizeDocId(e.id, 'exp');
    const ref = doc(db, 'businesses', businessId, 'expenses', id);
    const validCategories = ['Transportation', 'Electricity', 'Rent', 'Staff Payments', 'Repairs', 'Packaging', 'Other'];
    const category = validCategories.includes(e.category) ? e.category : 'Other';
    const fields = {
      category,
      amount: amt,
      description: clamp(e.description, 240),
      expenseDate: safeDateString(e.expenseDate),
      updatedAt: serverTimestamp()
    };
    if (existingExpenseIds.has(id)) {
      ops.push((batch) => batch.update(ref, fields));
    } else {
      ops.push((batch) =>
        batch.set(ref, { ownerId: businessId, businessId, ...fields, createdAt: serverTimestamp() })
      );
    }
    counts.expenses++;
  }

  const allKnownCustomers = new Set([
    ...existingCustomerIds,
    ...(Array.isArray(d.customers) ? d.customers.map((c) => sanitizeDocId(c.id, 'cust')) : [])
  ]);
  const allKnownProducts = new Set([
    ...existingProductIds,
    ...(Array.isArray(d.products) ? d.products.map((p) => sanitizeDocId(p.id, 'prod')) : [])
  ]);
  const allKnownSuppliers = new Set([
    ...existingSupplierIds,
    ...(Array.isArray(d.suppliers) ? d.suppliers.map((s) => sanitizeDocId(s.id, 'sup')) : [])
  ]);
  const allKnownSales = new Set([...existingSaleIds]);

  for (const s of Array.isArray(d.sales) ? d.sales : []) {
    const id = sanitizeDocId(s.id, 'sale');
    if (existingSaleIds.has(id)) continue;
    const cid = s.customerId ? sanitizeDocId(s.customerId, 'cust') : '';
    const safeCid = cid && allKnownCustomers.has(cid) ? cid : '';
    const validStatus = ['paid', 'partial', 'credit', 'voided'].includes(s.status) ? s.status : 'paid';
    const validMethod = ['Cash', 'Bank Transfer', 'POS', 'Split', 'Credit'].includes(s.paymentMethod) ? s.paymentMethod : 'Cash';
    ops.push((batch) =>
      batch.set(doc(db, 'businesses', businessId, 'sales', id), {
        ownerId: businessId,
        businessId,
        receiptNumber: clamp(s.receiptNumber, 64) || `SM-BKP-${id.slice(-5)}`,
        totalAmount: safeNonNegative(s.totalAmount),
        totalCost: safeNonNegative(s.totalCost),
        subtotalAmount: safeNonNegative(s.subtotalAmount ?? s.totalAmount),
        discountAmount: safeNonNegative(s.discountAmount ?? 0),
        splitCash: safeNonNegative(s.splitCash ?? 0),
        splitTransfer: safeNonNegative(s.splitTransfer ?? 0),
        splitPos: safeNonNegative(s.splitPos ?? 0),
        amountPaid: safeNonNegative(s.amountPaid),
        balanceDue: safeNonNegative(s.balanceDue),
        paymentMethod: validMethod,
        customerId: safeCid,
        customerName: clamp(s.customerName || 'Walk-in Customer', 120),
        customerPhone: clamp(s.customerPhone, 32),
        ...(s.cashierId ? { cashierId: clamp(s.cashierId, 64) } : {}),
        ...(s.cashierName ? { cashierName: clamp(s.cashierName, 80) } : {}),
        status: validStatus,
        ...(s.voidedAt ? { voidedAt: clamp(s.voidedAt, 40) } : {}),
        ...(s.voidReason ? { voidReason: clamp(s.voidReason, 200) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    );
    allKnownSales.add(id);
    counts.sales++;
  }

  for (const item of Array.isArray(d.saleItems) ? d.saleItems : []) {
    const id = sanitizeDocId(item.id, 'sitem');
    if (existingSaleItemIds.has(id)) continue;
    const sid = sanitizeDocId(item.saleId, 'sale');
    const pid = sanitizeDocId(item.productId, 'prod');
    if (!allKnownSales.has(sid) || item.quantity <= 0) continue;
    ops.push((batch) =>
      batch.set(doc(db, 'businesses', businessId, 'sale_items', id), {
        ownerId: businessId,
        businessId,
        saleId: sid,
        productId: pid,
        productName: clamp(item.productName || 'Item', 140),
        quantity: Math.min(1000000, Math.max(1, Number(item.quantity))),
        ...(item.unitLabel ? { unitLabel: clamp(item.unitLabel, 40) } : {}),
        ...(item.packsSold !== undefined ? { packsSold: safeNonNegative(item.packsSold) } : {}),
        unitCostSnapshot: safeNonNegative(item.unitCostSnapshot),
        unitPriceSnapshot: safeNonNegative(item.unitPriceSnapshot),
        subtotal: safeNonNegative(item.subtotal),
        createdAt: serverTimestamp()
      })
    );
  }

  for (const m of Array.isArray(d.stockMovements) ? d.stockMovements : []) {
    const id = sanitizeDocId(m.id, 'mov');
    if (existingMovementIds.has(id)) continue;
    const pid = sanitizeDocId(m.productId, 'prod');
    if (!allKnownProducts.has(pid)) continue;
    const validType = ['purchase', 'sale', 'damaged', 'returned', 'adjustment'].includes(m.type) ? m.type : 'adjustment';
    ops.push((batch) =>
      batch.set(doc(db, 'businesses', businessId, 'stock_movements', id), {
        ownerId: businessId,
        businessId,
        productId: pid,
        productName: clamp(m.productName || 'Product', 140),
        type: validType,
        quantityChange: Math.max(-10000000, Math.min(10000000, Number(m.quantityChange) || 0)),
        previousQty: safeNonNegative(m.previousQty),
        newQty: safeNonNegative(m.newQty),
        unitCost: safeNonNegative(m.unitCost),
        note: clamp(m.note, 240),
        supplierId: m.supplierId && allKnownSuppliers.has(sanitizeDocId(m.supplierId, 'sup')) ? sanitizeDocId(m.supplierId, 'sup') : '',
        createdAt: serverTimestamp()
      })
    );
  }

  for (const cp of Array.isArray(d.customerPayments) ? d.customerPayments : []) {
    const id = sanitizeDocId(cp.id, 'cpay');
    if (existingCustPayIds.has(id)) continue;
    const cid = sanitizeDocId(cp.customerId, 'cust');
    const amt = safePositive(cp.amount);
    if (!allKnownCustomers.has(cid) || amt <= 0) continue;
    const method = ['Cash', 'Bank Transfer', 'POS'].includes(cp.paymentMethod) ? cp.paymentMethod : 'Cash';
    ops.push((batch) =>
      batch.set(doc(db, 'businesses', businessId, 'customer_payments', id), {
        ownerId: businessId,
        businessId,
        customerId: cid,
        customerName: clamp(cp.customerName || 'Customer', 120),
        amount: amt,
        paymentMethod: method,
        note: clamp(cp.note, 240),
        ...(cp.cashierId ? { cashierId: clamp(cp.cashierId, 64) } : {}),
        ...(cp.cashierName ? { cashierName: clamp(cp.cashierName, 80) } : {}),
        paymentDate: safeDateString(cp.paymentDate),
        createdAt: serverTimestamp()
      })
    );
  }

  for (const sp of Array.isArray(d.supplierPurchases) ? d.supplierPurchases : []) {
    const id = sanitizeDocId(sp.id, 'spur');
    if (existingSupPurIds.has(id)) continue;
    const supId = sanitizeDocId(sp.supplierId, 'sup');
    if (!allKnownSuppliers.has(supId)) continue;
    ops.push((batch) =>
      batch.set(doc(db, 'businesses', businessId, 'supplier_purchases', id), {
        ownerId: businessId,
        businessId,
        supplierId: supId,
        totalAmount: safeNonNegative(sp.totalAmount),
        amountPaid: safeNonNegative(sp.amountPaid),
        balanceDue: safeNonNegative(sp.balanceDue),
        note: clamp(sp.note, 240),
        purchaseDate: safeDateString(sp.purchaseDate),
        createdAt: serverTimestamp()
      })
    );
  }

  for (const pay of Array.isArray(d.supplierPayments) ? d.supplierPayments : []) {
    const id = sanitizeDocId(pay.id, 'spay');
    if (existingSupPayIds.has(id)) continue;
    const supId = sanitizeDocId(pay.supplierId, 'sup');
    const amt = safePositive(pay.amount);
    if (!allKnownSuppliers.has(supId) || amt <= 0) continue;
    const method = ['Cash', 'Bank Transfer', 'POS'].includes(pay.paymentMethod) ? pay.paymentMethod : 'Cash';
    ops.push((batch) =>
      batch.set(doc(db, 'businesses', businessId, 'supplier_payments', id), {
        ownerId: businessId,
        businessId,
        supplierId: supId,
        amount: amt,
        paymentMethod: method,
        note: clamp(pay.note, 240),
        paymentDate: safeDateString(pay.paymentDate),
        createdAt: serverTimestamp()
      })
    );
  }

  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const fn of ops.slice(i, i + CHUNK)) {
      fn(batch);
    }
    await batch.commit();
  }

  return counts;
}
