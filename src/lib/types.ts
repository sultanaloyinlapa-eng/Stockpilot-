export const BUSINESS_TYPES = [
  'Provision Store',
  'Mini Supermarket',
  'Fashion & Boutique',
  'Electronics',
  'Pharmacy',
  'Wholesaler',
  'Other'
] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];
export type PlanType = 'free' | 'starter' | 'business' | 'premium';
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'POS' | 'Split' | 'Credit';
export type RepaymentMethod = 'Cash' | 'Bank Transfer' | 'POS';
export type MovementType = 'purchase' | 'sale' | 'damaged' | 'returned' | 'adjustment';
export type ExpenseCategory =
  | 'Transportation'
  | 'Electricity'
  | 'Rent'
  | 'Staff Payments'
  | 'Repairs'
  | 'Packaging'
  | 'Other';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Transportation',
  'Electricity',
  'Rent',
  'Staff Payments',
  'Repairs',
  'Packaging',
  'Other'
];

export interface CashierProfile {
  id: string;
  name: string;
  pinHash: string;
  active: boolean;
  createdAt: string;
}

export interface Business {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  name: string;
  businessType: BusinessType;
  phone: string;
  address: string;
  plan: PlanType;
  planExpiresAt?: string;
  planExpiresTimestamp?: unknown;
  trialUsed?: boolean;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  privacyPinHash?: string;
  cashiers?: CashierProfile[];
  receiptFooter?: string;
  openingCashFloat?: number;
  openingCashFloatDate?: string;
  createdAt: string;
  updatedAt: string;
}

export type UpgradeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface UpgradeRequest {
  id: string;
  ownerId: string;
  businessId: string;
  ownerEmail: string;
  ownerName: string;
  shopName: string;
  requestedPlan: Exclude<PlanType, 'free'>;
  amountNaira: number;
  senderName: string;
  transferNote: string;
  status: UpgradeRequestStatus;
  adminNote?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  category: string;
  barcode: string;
  imageUrl: string;
  purchaseCost: number;
  sellingPrice: number;
  quantity: number;
  minStockLevel: number;
  packName?: string;
  unitsPerPack?: number;
  packPrice?: number;
  expiryDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  businessId: string;
  productId: string;
  productName: string;
  type: MovementType;
  quantityChange: number;
  previousQty: number;
  newQty: number;
  unitCost: number;
  note: string;
  supplierId: string;
  createdAt: string;
}

export interface Sale {
  id: string;
  ownerId: string;
  businessId: string;
  receiptNumber: string;
  totalAmount: number;
  totalCost: number;
  subtotalAmount?: number;
  discountAmount?: number;
  splitCash?: number;
  splitTransfer?: number;
  splitPos?: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: PaymentMethod;
  customerId: string;
  customerName: string;
  customerPhone: string;
  cashierId?: string;
  cashierName?: string;
  isPendingSync?: boolean;
  status: 'paid' | 'partial' | 'credit' | 'voided';
  voidedAt?: string;
  voidReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaleItem {
  id: string;
  ownerId: string;
  businessId: string;
  saleId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitLabel?: string;
  packsSold?: number;
  unitCostSnapshot: number;
  unitPriceSnapshot: number;
  subtotal: number;
  createdAt: string;
}

export interface Expense {
  id: string;
  ownerId: string;
  businessId: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  expenseDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  outstandingBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPurchase {
  id: string;
  ownerId: string;
  businessId: string;
  supplierId: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  note: string;
  purchaseDate: string;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  ownerId: string;
  businessId: string;
  supplierId: string;
  amount: number;
  paymentMethod: RepaymentMethod;
  note: string;
  paymentDate: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  phone: string;
  address: string;
  totalCredit: number;
  totalPaid: number;
  balanceOwed: number;
  creditLimit?: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerPayment {
  id: string;
  ownerId: string;
  businessId: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: RepaymentMethod;
  note: string;
  cashierId?: string;
  cashierName?: string;
  paymentDate: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  ownerId: string;
  businessId: string;
  type: 'low_stock' | 'out_of_stock' | 'sale' | 'adjustment';
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface WorkspaceData {
  products: Product[];
  stockMovements: StockMovement[];
  sales: Sale[];
  saleItems: SaleItem[];
  expenses: Expense[];
  suppliers: Supplier[];
  supplierPurchases: SupplierPurchase[];
  supplierPayments: SupplierPayment[];
  customers: Customer[];
  customerPayments: CustomerPayment[];
  notifications: AppNotification[];
}
