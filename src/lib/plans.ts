import type { Business, PlanType } from './types';

export const ADMIN_EMAIL = 'sultanaloyinlapa@gmail.com';
export const FREE_PRODUCT_LIMIT = 40;

export const OPAY_ACCOUNT = {
  bankName: 'OPay',
  accountNumber: '9169492412',
  accountName: 'Sultan Adeyemi',
  whatsappDisplay: '09169492412'
} as const;

export const PLAN_ORDER: Record<PlanType, number> = {
  free: 0,
  starter: 1,
  business: 2,
  premium: 3
};

export interface PlanDefinition {
  id: PlanType;
  name: string;
  price: number;
  summary: string;
  highlight?: boolean;
  features: string[];
}

export const PLAN_LIST: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    summary: 'Solo shop basics',
    features: [
      `Up to ${FREE_PRODUCT_LIMIT} products`,
      'Phone barcode scan & POS',
      'Basic debtors book',
      'Overview & sales history'
    ]
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 2000,
    summary: 'Growing provision store',
    highlight: true,
    features: [
      'Unlimited products',
      'Carton/Pack + Piece pricing',
      'Expenses & WhatsApp receipts',
      'WhatsApp reminders & restock list',
      'Customer credit limits'
    ]
  },
  {
    id: 'business',
    name: 'Business',
    price: 5000,
    summary: 'Busy supermarket',
    features: [
      'Everything in Starter',
      'Suppliers & payables ledger',
      'Hold carts, Split pay & Discounts',
      'Refund/Void, Bulk prices & Stock count',
      'Reports, Owner PIN & JSON backup'
    ]
  },
  {
    id: 'premium',
    name: 'Premium',
    price: 10000,
    summary: 'Wholesale operations',
    features: [
      'Everything in Business',
      'Invoice/Excel extractor & Market research',
      'Product photo lookup search',
      'Custom receipt footer note',
      'Daily cash drawer float & variance'
    ]
  }
];

export const PLAN_MAP: Record<PlanType, PlanDefinition> = {
  free: PLAN_LIST[0],
  starter: PLAN_LIST[1],
  business: PLAN_LIST[2],
  premium: PLAN_LIST[3]
};

export function isAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === ADMIN_EMAIL;
}

export function isPlanExpired(business?: Pick<Business, 'plan' | 'planExpiresAt'> | null): boolean {
  if (!business || business.plan === 'free') return false;
  if (!business.planExpiresAt) return false;
  const exp = new Date(business.planExpiresAt).getTime();
  if (!Number.isFinite(exp)) return false;
  return exp < Date.now();
}

export function getEffectivePlan(business?: Pick<Business, 'plan' | 'planExpiresAt'> | null): PlanType {
  if (!business) return 'free';
  if (business.plan === 'free') return 'free';
  if (isPlanExpired(business)) return 'free';
  return business.plan;
}

export function hasPlanAccess(currentPlan: PlanType, requiredPlan: PlanType): boolean {
  return PLAN_ORDER[currentPlan] >= PLAN_ORDER[requiredPlan];
}

export type FeatureGateKey =
  | 'unlimited_products'
  | 'pack_pricing'
  | 'expenses'
  | 'whatsapp_share'
  | 'credit_limits'
  | 'suppliers'
  | 'pos_pro'
  | 'void_sale'
  | 'bulk_price'
  | 'stock_count'
  | 'privacy_pin'
  | 'reports'
  | 'json_backup'
  | 'docs_research'
  | 'photo_lookup'
  | 'custom_receipt_footer'
  | 'cash_drawer';

export interface FeatureGateInfo {
  key: FeatureGateKey;
  requiredPlan: Exclude<PlanType, 'free'>;
  title: string;
  description: string;
}

export const FEATURE_GATES: Record<FeatureGateKey, FeatureGateInfo> = {
  unlimited_products: {
    key: 'unlimited_products',
    requiredPlan: 'starter',
    title: 'Unlimited Products',
    description: `Free plan includes up to ${FREE_PRODUCT_LIMIT} products. Upgrade to Starter (₦2,000/mo) for unlimited items and CSV imports.`
  },
  pack_pricing: {
    key: 'pack_pricing',
    requiredPlan: 'starter',
    title: 'Carton / Pack + Piece Pricing',
    description: 'Sell both full cartons/packs and single pieces from the same stock count on Starter (₦2,000/mo) or higher.'
  },
  expenses: {
    key: 'expenses',
    requiredPlan: 'starter',
    title: 'Operating Expenses Tracker',
    description: 'Record shop rent, fuel, transport, and staff expenses to see your real net profit on Starter (₦2,000/mo) or higher.'
  },
  whatsapp_share: {
    key: 'whatsapp_share',
    requiredPlan: 'starter',
    title: 'One-Tap WhatsApp Sharing',
    description: 'Send WhatsApp receipts, payment confirmations, debt reminders, and supplier restock orders on Starter (₦2,000/mo) or higher.'
  },
  credit_limits: {
    key: 'credit_limits',
    requiredPlan: 'starter',
    title: 'Customer Credit Limits',
    description: 'Set maximum credit limits and see over-limit alerts at checkout on Starter (₦2,000/mo) or higher.'
  },
  suppliers: {
    key: 'suppliers',
    requiredPlan: 'business',
    title: 'Suppliers & Payables Ledger',
    description: 'Manage wholesalers, restock invoices, and supplier balances on Business (₦5,000/mo) or higher.'
  },
  pos_pro: {
    key: 'pos_pro',
    requiredPlan: 'business',
    title: 'Hold Carts, Split Pay & Discounts',
    description: 'Pause customer carts, accept Split (Cash + Transfer + POS) payments, and apply checkout discounts on Business (₦5,000/mo) or higher.'
  },
  void_sale: {
    key: 'void_sale',
    requiredPlan: 'business',
    title: 'Refund / Void Sale & Stock Restore',
    description: 'Safely void mistaken sales, restore inventory quantities, and reverse linked debtor balances on Business (₦5,000/mo) or higher.'
  },
  bulk_price: {
    key: 'bulk_price',
    requiredPlan: 'business',
    title: 'Bulk Percentage / ₦ Price Update',
    description: 'Adjust dozens of product prices by % or fixed ₦ in one click on Business (₦5,000/mo) or higher.'
  },
  stock_count: {
    key: 'stock_count',
    requiredPlan: 'business',
    title: 'Phone Stock-Count Audit',
    description: 'Walk through aisles on your phone to count physical stock and auto-log variances on Business (₦5,000/mo) or higher.'
  },
  privacy_pin: {
    key: 'privacy_pin',
    requiredPlan: 'business',
    title: 'Owner 4-Digit Privacy PIN',
    description: 'Hide purchase costs, profits, financial reports, and Settings behind your private 4-digit PIN on Business (₦5,000/mo) or higher.'
  },
  reports: {
    key: 'reports',
    requiredPlan: 'business',
    title: 'Profit Analytics, Dead Stock & CSV Export',
    description: 'View 30-day dead stock, top margin products, P&L charts, and CSV exports on Business (₦5,000/mo) or higher.'
  },
  json_backup: {
    key: 'json_backup',
    requiredPlan: 'business',
    title: 'Full JSON Shop Backup & Restore',
    description: 'Export and restore your entire shop workspace as a JSON archive on Business (₦5,000/mo) or higher.'
  },
  docs_research: {
    key: 'docs_research',
    requiredPlan: 'premium',
    title: 'Invoice Extractor & Market Research',
    description: 'Extract products from PDF/Excel/photo invoices and run Nigerian wholesale market research on Premium (₦10,000/mo).'
  },
  photo_lookup: {
    key: 'photo_lookup',
    requiredPlan: 'premium',
    title: 'Product Photo Lookup Search',
    description: 'Snap an item photo at the counter or in Products to find matching inventory instantly on Premium (₦10,000/mo).'
  },
  custom_receipt_footer: {
    key: 'custom_receipt_footer',
    requiredPlan: 'premium',
    title: 'Custom Receipt Footer Note',
    description: 'Customize the printed & WhatsApp thank-you policy message on every receipt on Premium (₦10,000/mo).'
  },
  cash_drawer: {
    key: 'cash_drawer',
    requiredPlan: 'premium',
    title: 'Cash Float & Drawer Reconciliation',
    description: 'Track daily opening cash float, counted drawer cash, and overage/shortage variance on Premium (₦10,000/mo).'
  }
};
