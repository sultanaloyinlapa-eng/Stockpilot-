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
      'Owner-only POS & offline queue',
      'Phone barcode scan & sales log',
      'Basic debtors book & daily overview'
    ]
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 2000,
    summary: 'Growing provision store',
    highlight: true,
    features: [
      'Unlimited products & CSV import',
      'Up to 2 counter cashier PINs',
      'Carton/Pack + Piece pricing & expiry alerts',
      'Expenses, credit limits & WhatsApp receipts'
    ]
  },
  {
    id: 'business',
    name: 'Business',
    price: 5000,
    summary: 'Busy supermarket',
    features: [
      'Everything in Starter + 10 Cashier PINs',
      'Hold carts, Split pay, Discounts & Void/Refund',
      'Suppliers ledger, Bulk prices & Stock audit',
      'Shelf price tags, P&L reports, PIN & Backup'
    ]
  },
  {
    id: 'premium',
    name: 'Premium',
    price: 10000,
    summary: 'Wholesale operations',
    features: [
      'Everything in Business',
      'AI invoice/Excel extractor & market research',
      'AI product photo lookup at POS',
      'Custom receipt footer & daily cash float'
    ]
  }
];

export const PLAN_MAP: Record<PlanType, PlanDefinition> = {
  free: PLAN_LIST[0],
  starter: PLAN_LIST[1],
  business: PLAN_LIST[2],
  premium: PLAN_LIST[3]
};

export function maxCashiersForPlan(plan: PlanType): number {
  switch (plan) {
    case 'starter':
      return 2;
    case 'business':
    case 'premium':
      return 10;
    default:
      return 0;
  }
}

export function isAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === ADMIN_EMAIL;
}

export const STARTER_TRIAL_DAYS = 7;

export function isPlanExpired(business?: Pick<Business, 'plan' | 'planExpiresAt'> | null): boolean {
  if (!business || business.plan === 'free') return false;
  if (!business.planExpiresAt) return false;
  const exp = new Date(business.planExpiresAt).getTime();
  if (!Number.isFinite(exp)) return false;
  return exp < Date.now();
}

export function getPlanDaysRemaining(
  business?: Pick<Business, 'plan' | 'planExpiresAt'> | null
): number | null {
  if (!business || business.plan === 'free' || !business.planExpiresAt) return null;
  const exp = new Date(business.planExpiresAt).getTime();
  if (!Number.isFinite(exp)) return null;
  const diffMs = exp - Date.now();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / 86400000);
}

export function isTrialEligible(
  business?: Pick<Business, 'plan' | 'trialUsed'> | null
): boolean {
  if (!business) return false;
  return business.plan === 'free' && !business.trialUsed;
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
  | 'expiry_tracking'
  | 'cashier_pins'
  | 'expenses'
  | 'whatsapp_share'
  | 'credit_limits'
  | 'suppliers'
  | 'pos_pro'
  | 'void_sale'
  | 'bulk_price'
  | 'stock_count'
  | 'price_tags'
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
    title: 'Unlimited Products & CSV Import',
    description: `Free plan includes up to ${FREE_PRODUCT_LIMIT} products. Upgrade to Starter (₦2,000/mo) for unlimited items and bulk CSV imports.`
  },
  pack_pricing: {
    key: 'pack_pricing',
    requiredPlan: 'starter',
    title: 'Carton / Pack + Piece Pricing',
    description: 'Sell both full cartons/packs and single pieces from the same stock count on Starter (₦2,000/mo) or higher.'
  },
  expiry_tracking: {
    key: 'expiry_tracking',
    requiredPlan: 'starter',
    title: 'Product Expiry & Shelf-Life Alerts',
    description: 'Track product expiry dates and spot soon-to-expire or expired goods before money is lost on Starter (₦2,000/mo) or higher.'
  },
  cashier_pins: {
    key: 'cashier_pins',
    requiredPlan: 'starter',
    title: 'Counter Cashier PIN Profiles',
    description: 'Let up to 2 counter staff ring up sales with their own 4-digit PINs on Starter (₦2,000/mo), or up to 10 cashiers on Business (₦5,000/mo).'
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
    description: 'Send WhatsApp receipts, customer statements, debt reminders, and supplier restock orders on Starter (₦2,000/mo) or higher.'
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
  price_tags: {
    key: 'price_tags',
    requiredPlan: 'business',
    title: 'Printable Shelf Price & Barcode Tags',
    description: 'Print neat A4/thermal shelf price labels with barcode and carton prices on Business (₦5,000/mo) or higher.'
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

export interface PlanMatrixRow {
  label: string;
  values: Record<PlanType, string | boolean>;
}

export interface PlanMatrixGroup {
  category: string;
  rows: PlanMatrixRow[];
}

export const PLAN_CAPABILITY_MATRIX: PlanMatrixGroup[] = [
  {
    category: 'Catalog & Inventory',
    rows: [
      {
        label: 'Product Catalog Limit',
        values: { free: `${FREE_PRODUCT_LIMIT} items`, starter: 'Unlimited', business: 'Unlimited', premium: 'Unlimited' }
      },
      {
        label: 'Carton / Pack + Piece Selling',
        values: { free: false, starter: true, business: true, premium: true }
      },
      {
        label: 'Expiry Date & Shelf-Life Alerts',
        values: { free: false, starter: true, business: true, premium: true }
      },
      {
        label: 'Bulk % / ₦ Price Adjuster',
        values: { free: false, starter: false, business: true, premium: true }
      },
      {
        label: 'Phone Stock-Count Audit',
        values: { free: false, starter: false, business: true, premium: true }
      },
      {
        label: 'Printable Shelf Price Tags',
        values: { free: false, starter: false, business: true, premium: true }
      }
    ]
  },
  {
    category: 'POS & Counter Staff',
    rows: [
      {
        label: 'Barcode POS & Offline Sale Queue',
        values: { free: true, starter: true, business: true, premium: true }
      },
      {
        label: 'Counter Cashier PIN Profiles',
        values: { free: 'Owner only', starter: 'Up to 2 staff', business: 'Up to 10 staff', premium: 'Up to 10 staff' }
      },
      {
        label: 'Hold Carts, Split Pay & Discounts',
        values: { free: false, starter: false, business: true, premium: true }
      },
      {
        label: 'Void / Refund Sale & Stock Restore',
        values: { free: false, starter: false, business: true, premium: true }
      },
      {
        label: 'Custom Receipt Policy Footer',
        values: { free: false, starter: false, business: false, premium: true }
      }
    ]
  },
  {
    category: 'Debtors, Expenses & Suppliers',
    rows: [
      {
        label: 'Debtors Book & Repayments',
        values: { free: 'Basic', starter: 'Credit limits', business: 'Credit limits', premium: 'Credit limits' }
      },
      {
        label: 'Operating Expenses Tracker',
        values: { free: false, starter: true, business: true, premium: true }
      },
      {
        label: 'WhatsApp Receipts, Statements & Reminders',
        values: { free: false, starter: true, business: true, premium: true }
      },
      {
        label: 'Suppliers & Payables Ledger',
        values: { free: false, starter: false, business: true, premium: true }
      }
    ]
  },
  {
    category: 'Analytics, Security & AI Tools',
    rows: [
      {
        label: 'Profit Analytics, Dead Stock & CSV Export',
        values: { free: false, starter: false, business: true, premium: true }
      },
      {
        label: 'Owner 4-Digit Privacy PIN & JSON Backup',
        values: { free: false, starter: false, business: true, premium: true }
      },
      {
        label: 'AI Invoice / Excel Extractor & Market Research',
        values: { free: false, starter: false, business: false, premium: true }
      },
      {
        label: 'AI Product Photo Lookup & Cash Drawer Float',
        values: { free: false, starter: false, business: false, premium: true }
      }
    ]
  }
];

