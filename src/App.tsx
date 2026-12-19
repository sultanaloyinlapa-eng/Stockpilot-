import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Store,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Boxes,
  ReceiptText,
  Truck,
  BarChart3,
  FileText,
  Settings as SettingsIcon,
  Bell,
  Search,
  Plus,
  Minus,
  Trash2,
  Edit3,
  LogOut,
  Menu,
  X,
  CheckCircle2,
  Circle,
  AlertTriangle,
  ScanBarcode,
  Upload,
  Cloud,
  MessageCircle,
  ArrowRight,
  ShieldCheck,
  Smartphone,
  Receipt,
  Sparkles,
  Image as ImageIcon,
  MoreHorizontal,
  Camera,
  ClipboardList,
  Wallet,
  Lock,
  Unlock,
  PauseCircle,
  Play,
  RotateCcw,
  Copy,
  Percent
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import {
  auth,
  extractFirebaseErrorMessage,
  signInWithGoogle,
  signOutUser
} from './lib/firebase';
import {
  adminLoadAllUpgradeRequests,
  completeSale,
  compressImageFile,
  createBusiness,
  deleteProduct,
  getBusiness,
  loadWorkspaceData,
  markAllNotificationsRead,
  voidSale
} from './lib/store';
import {
  BUSINESS_TYPES,
  type AppNotification,
  type Business,
  type BusinessType,
  type Customer,
  type CustomerPayment,
  type Expense,
  type PaymentMethod,
  type PlanType,
  type Product,
  type Sale,
  type SaleItem,
  type StockMovement,
  type Supplier,
  type SupplierPayment,
  type SupplierPurchase
} from './lib/types';
import {
  FREE_PRODUCT_LIMIT,
  getEffectivePlan,
  hasPlanAccess,
  isAdminEmail,
  isPlanExpired,
  OPAY_ACCOUNT,
  PLAN_LIST,
  PLAN_MAP,
  type FeatureGateKey
} from './lib/plans';
import { buildReceiptMessage, buildWhatsAppUrl, formatBankDetails, formatNaira, formatStockDisplay } from './lib/whatsapp';
import AdminUpgradesTab from './components/AdminUpgradesTab';
import BarcodeScannerModal from './components/BarcodeScannerModal';
import DebtorsTab from './components/DebtorsTab';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstall';
import { TabUpgradeGate, UpgradePromptModal } from './components/PlanGateModal';
import { PinPromptModal, VoidSaleModal } from './components/PrivacyPinModal';
import { DailyClosingModal, RestockOrderModal } from './components/ShopModalsExtra';
import BulkPriceModal from './components/BulkPriceModal';
import StockCountModal from './components/StockCountModal';
import FaqSection from './components/FaqSection';
import {
  AiAdvisorTab,
  ExpensesTab,
  InventoryTab,
  ReportsTab,
  SettingsTab,
  SuppliersTab
} from './components/ShopTabs';
import {
  CsvImportModal,
  ProductModal,
  ReceiptModal,
  StockAdjustmentModal
} from './components/ProductModals';

type TabType =
  | 'overview'
  | 'sales'
  | 'products'
  | 'debtors'
  | 'inventory'
  | 'expenses'
  | 'suppliers'
  | 'reports'
  | 'ai_advisor'
  | 'settings'
  | 'admin_upgrades';

export default function App() {
  // Auth & Workspace state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Onboarding form
  const [obName, setObName] = useState('');
  const [obBusinessName, setObBusinessName] = useState('');
  const [obType, setObType] = useState<BusinessType>('Provision Store');
  const [obPhone, setObPhone] = useState('');
  const [obAddress, setObAddress] = useState('');

  // Cloud workspace data
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierPurchases, setSupplierPurchases] = useState<SupplierPurchase[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerPayments, setCustomerPayments] = useState<CustomerPayment[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // UI state
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'settings') {
        return 'settings';
      }
    } catch {
      // ignore
    }
    return 'overview';
  });
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prefillBarcode, setPrefillBarcode] = useState('');
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptItemsOverride, setReceiptItemsOverride] = useState<SaleItem[] | null>(null);
  const [dailyClosingOpen, setDailyClosingOpen] = useState(false);
  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [voidingSale, setVoidingSale] = useState<Sale | null>(null);
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [stockCountOpen, setStockCountOpen] = useState(false);
  const [upgradeGateKey, setUpgradeGateKey] = useState<FeatureGateKey | null>(null);
  const [pendingUpgradesCount, setPendingUpgradesCount] = useState(0);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  };

  const refreshWorkspace = async (bizId: string) => {
    setDataLoading(true);
    try {
      const data = await loadWorkspaceData(bizId);
      setProducts(data.products);
      setStockMovements(data.stockMovements);
      setSales(data.sales);
      setSaleItems(data.saleItems);
      setExpenses(data.expenses);
      setSuppliers(data.suppliers);
      setSupplierPurchases(data.supplierPurchases);
      setSupplierPayments(data.supplierPayments);
      setCustomers(data.customers);
      setCustomerPayments(data.customerPayments);
      setNotifications(data.notifications);
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setDataLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setBusiness(null);
        setNeedsOnboarding(false);
        setPinUnlocked(false);
        setProducts([]);
        setSales([]);
        setSaleItems([]);
        setExpenses([]);
        setSuppliers([]);
        setCustomers([]);
        setCustomerPayments([]);
        setStockMovements([]);
        setNotifications([]);
        setPendingUpgradesCount(0);
        setAuthReady(true);
        return;
      }

      try {
        const biz = await getBusiness(user.uid);
        if (biz) {
          setBusiness(biz);
          setPinUnlocked(false);
          setNeedsOnboarding(false);
          await refreshWorkspace(biz.id);
        } else {
          setBusiness(null);
          setObName(user.displayName || '');
          setNeedsOnboarding(true);
        }
        if (isAdminEmail(user.email)) {
          adminLoadAllUpgradeRequests()
            .then((rows) => setPendingUpgradesCount(rows.filter((r) => r.status === 'pending').length))
            .catch(() => {
              // Ignore non-critical admin badge check
            });
        }
      } catch (err) {
        showToast(extractFirebaseErrorMessage(err), 'error');
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(extractFirebaseErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !obBusinessName.trim()) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const biz = await createBusiness({
        uid: firebaseUser.uid,
        ownerName: obName || firebaseUser.displayName || 'Shop Owner',
        ownerEmail: firebaseUser.email || '',
        name: obBusinessName,
        businessType: obType,
        phone: obPhone,
        address: obAddress
      });
      setBusiness(biz);
      setNeedsOnboarding(false);
      await refreshWorkspace(biz.id);
      showToast(`Welcome to ${biz.name}! Your cloud shop is ready.`, 'success');
    } catch (err) {
      setAuthError(extractFirebaseErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await signOutUser();
    setPinUnlocked(false);
    setActiveTab('overview');
    setMoreDrawerOpen(false);
    showToast('Signed out', 'success');
  };

  const openReceipt = (sale: Sale, itemsOverride?: SaleItem[]) => {
    setReceiptSale(sale);
    setReceiptItemsOverride(itemsOverride || null);
  };

  const openConfirmDelete = (title: string, message: string, onConfirm: () => Promise<void>) => {
    setConfirmAction({ title, message, onConfirm });
  };

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);
  const privacyLocked = Boolean(business?.privacyPinHash) && !pinUnlocked;
  const isAdmin = isAdminEmail(firebaseUser?.email);
  const effectivePlan = getEffectivePlan(business);

  const handleRequireUpgrade = (gate: FeatureGateKey) => {
    setUpgradeGateKey(gate);
  };

  const handleAddProduct = (barcode = '') => {
    if (!hasPlanAccess(effectivePlan, 'starter') && products.length >= FREE_PRODUCT_LIMIT) {
      setUpgradeGateKey('unlimited_products');
      return;
    }
    setEditingProduct(null);
    setPrefillBarcode(barcode);
    setProductModalOpen(true);
  };

  // --- Boot Loading Screen ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-sm">
          <Store className="w-5 h-5" />
        </div>
        <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-medium text-slate-500">Connecting to your StockPilot cloud…</p>
      </div>
    );
  }

  // --- First-Time Business Onboarding ---
  if (firebaseUser && needsOnboarding) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm w-full max-w-md p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Set up your shop</h1>
              <p className="text-xs text-slate-500">Signed in as {firebaseUser.email}</p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{authError}</div>
          )}

          <form onSubmit={handleOnboardingSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Your Name *</label>
              <input
                type="text"
                required
                value={obName}
                onChange={(e) => setObName(e.target.value)}
                placeholder="e.g. Ibrahim Adewale"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Business / Shop Name *</label>
              <input
                type="text"
                required
                value={obBusinessName}
                onChange={(e) => setObBusinessName(e.target.value)}
                placeholder="e.g. Adewale Provision Store"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Business Type</label>
              <select
                value={obType}
                onChange={(e) => setObType(e.target.value as BusinessType)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
              >
                {BUSINESS_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Phone (for receipts)</label>
              <input
                type="tel"
                value={obPhone}
                onChange={(e) => setObPhone(e.target.value)}
                placeholder="e.g. 0803 123 4567"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Address (optional)</label>
              <input
                type="text"
                value={obAddress}
                onChange={(e) => setObAddress(e.target.value)}
                placeholder="e.g. Shop 14, Balogun Market, Lagos"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
            >
              {authBusy ? 'Creating cloud workspace…' : 'Create My Shop Workspace'}
            </button>
          </form>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full text-xs text-slate-500 hover:text-slate-800"
          >
            Sign in with a different Google account
          </button>
        </div>
      </div>
    );
  }

  // --- Public Landing Page ---
  if (!firebaseUser || !business) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        {/* Clean Navbar */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Store className="w-5 h-5" />
              </div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">StockPilot</span>
            </div>
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a href="#features" className="hover:text-slate-900">Features</a>
              <a href="#pricing" className="hover:text-slate-900">Pricing</a>
              <a href="#faq" className="hover:text-slate-900">FAQ</a>
            </nav>
            <div className="flex items-center gap-2">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {authBusy ? 'Opening…' : 'Start Free'}
              </button>
            </div>
          </div>
        </header>

        {/* Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24">
          <div className="max-w-2xl mx-auto text-center space-y-6">
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.1]">
              Take Control of Your Stock.{' '}
              <span className="text-emerald-600">Grow Your Business.</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
              The simple, cloud-synced shop app built for Nigerian provision stores, mini-supermarkets, boutiques, and wholesalers. Scan barcodes on your phone, track debtors, send WhatsApp receipts, and know your exact daily profit in ₦.
            </p>
            {authError && (
              <div className="max-w-md mx-auto p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {authError}
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow-sm disabled:opacity-50"
              >
                <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M23.7 12.3c0-.8-.1-1.6-.2-2.4H12v4.5h6.6c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.7z"/>
                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/>
                  <path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"/>
                  <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9z"/>
                </svg>
                {authBusy ? 'Signing in…' : 'Continue with Google — Free'}
              </button>
              <a
                href="#features"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-6 py-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                See How It Works
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
            <p className="text-xs text-slate-500">
              No fake demo records — start with your own clean cloud workspace that saves automatically.
            </p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="bg-white border-y border-slate-200 py-16 sm:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="text-center max-w-xl mx-auto">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Built for fast Nigerian retail</h2>
              <p className="text-sm text-slate-600 mt-2">Replace notebooks and guesswork with permanent cloud records designed for your phone.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                { icon: Cloud, title: 'Permanent Cloud Database', desc: 'Your products, sales, debtors, and expenses stay safely backed up in Google Cloud and never reset.' },
                { icon: ScanBarcode, title: 'Phone Camera Barcode POS', desc: 'Scan product barcodes directly with your phone camera to ring up sales and restock shelves in seconds.' },
                { icon: Users, title: 'Customer Debtors Book', desc: 'Record credit sales with partial deposits, log repayments, and always know exactly who owes your shop.' },
                { icon: MessageCircle, title: 'One-Tap WhatsApp Sharing', desc: 'Send clean Naira receipts, payment confirmations, and polite debt reminders directly on WhatsApp.' },
                { icon: BarChart3, title: 'Exact Naira Profit Reports', desc: 'Automatic Revenue, COGS, Gross Profit, Expenses, and Net Profit calculated from snapshotted item costs.' },
                { icon: Smartphone, title: 'Phone-First Workspace', desc: 'Thumb-friendly bottom bar, sticky POS checkout button, and fast photo uploads from your shop floor.' }
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div key={feat.title} className="p-5 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{feat.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 space-y-10">
          <div className="text-center max-w-xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Simple Naira Pricing</h2>
            <p className="text-sm text-slate-600 mt-2">Start free with up to {FREE_PRODUCT_LIMIT} products, and upgrade anytime via OPay as your shop grows.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLAN_LIST.map((tier) => (
              <div
                key={tier.id}
                className={`rounded-2xl p-5 border flex flex-col gap-4 ${
                  tier.highlight ? 'bg-white border-emerald-600 ring-1 ring-emerald-600 shadow-sm' : 'bg-white border-slate-200'
                }`}
              >
                <div>
                  <h3 className="text-base font-bold text-slate-900">{tier.name}</h3>
                  <p className="text-xs text-slate-500">{tier.summary}</p>
                  <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-3">
                    {tier.price === 0 ? '₦0' : formatNaira(tier.price)}
                    <span className="text-xs font-medium text-slate-500">/month</span>
                  </p>
                </div>
                <ul className="space-y-2 text-xs text-slate-600 flex-1">
                  {tier.features.map((it) => (
                    <li key={it} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className={`w-full py-2.5 rounded-xl text-xs font-bold ${
                    tier.highlight ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {tier.price === 0 ? 'Start Free' : 'Get Started'}
                </button>
              </div>
            ))}
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-emerald-950">
              <p className="font-bold text-sm">How to pay for Starter, Business, or Premium</p>
              <p className="text-emerald-900">
                Transfer directly to <strong>{OPAY_ACCOUNT.bankName} • {OPAY_ACCOUNT.accountNumber} • {OPAY_ACCOUNT.accountName}</strong>, submit your payment request inside Settings, and send your receipt screenshot on WhatsApp for 30-day activation.
              </p>
            </div>
            <a
              href={buildWhatsAppUrl(
                OPAY_ACCOUNT.whatsappDisplay,
                `Hello ${OPAY_ACCOUNT.accountName}, I want to upgrade my StockPilot plan and send proof of payment.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp {OPAY_ACCOUNT.whatsappDisplay}
            </a>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="bg-white border-t border-slate-200 py-16 sm:py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6">
            <FaqSection />
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-slate-200 bg-white py-8">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Store className="w-4 h-4 text-emerald-600" />
              StockPilot
            </div>
            <p>Built to help Nigerian retailers track stock, manage debtors, and grow real profit.</p>
          </div>
        </footer>
      </div>
    );
  }

  // --- Navigation definitions ---
  const primaryNav: Array<{ id: TabType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'sales', label: 'POS', icon: ShoppingCart },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'debtors', label: 'Debtors', icon: Users }
  ];

  const secondaryNav: Array<{ id: TabType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'expenses', label: 'Expenses', icon: ReceiptText },
    { id: 'suppliers', label: 'Suppliers', icon: Truck },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'ai_advisor', label: 'Docs & Research', icon: FileText },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
    ...(isAdmin
      ? [
          {
            id: 'admin_upgrades' as TabType,
            label: pendingUpgradesCount > 0 ? `Admin Upgrades (${pendingUpgradesCount})` : 'Admin Upgrades',
            icon: ShieldCheck
          }
        ]
      : [])
  ];

  const allNav = [...primaryNav, ...secondaryNav];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-20">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <Store className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-900 leading-none">StockPilot</p>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">{business.name}</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {allNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active ? 'bg-emerald-50 text-emerald-700 font-semibold' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <PWAInstallButton />
          <div className="px-3 py-2 rounded-xl bg-slate-50 flex items-center gap-2 text-[11px] text-slate-600">
            <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">
              Cloud synced • {PLAN_MAP[effectivePlan].name}
              {isPlanExpired(business) ? ' (Expired)' : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Store className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
                {allNav.find((n) => n.id === activeTab)?.label}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">{business.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Optional Owner Privacy PIN Lock Toggle */}
            {business.privacyPinHash && (
              <button
                type="button"
                onClick={() => {
                  if (privacyLocked) {
                    setPinModalOpen(true);
                  } else {
                    setPinUnlocked(false);
                    showToast('Costs, profits & settings locked', 'success');
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                  privacyLocked
                    ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                }`}
                title={privacyLocked ? 'Unlock owner PIN' : 'Lock costs & profits'}
              >
                {privacyLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{privacyLocked ? 'Locked' : 'Lock'}</span>
              </button>
            )}

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={async () => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next && unreadCount > 0) {
                    await markAllNotificationsRead(business.id, notifications);
                    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                  }
                }}
                className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Alerts</span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-600">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">No alerts yet.</p>
                    ) : (
                      notifications.slice(0, 15).map((n) => (
                        <div key={n.id} className="px-4 py-3 text-xs">
                          <p className="text-slate-800 font-medium">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(n.createdAt).toLocaleString('en-NG')}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMoreDrawerOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
              aria-label="More menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Toast Notification */}
        {toast && (
          <div className="no-print fixed top-16 sm:top-20 right-4 z-50 max-w-sm">
            <div
              className={`px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 border ${
                toast.type === 'error'
                  ? 'bg-red-600 text-white border-red-700'
                  : 'bg-slate-900 text-white border-slate-800'
              }`}
            >
              {toast.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
              <span>{toast.message}</span>
            </div>
          </div>
        )}

        {/* Active Page Body */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {dataLoading && products.length === 0 ? (
            <div className="flex items-center justify-center py-20 text-xs text-slate-500 gap-2">
              <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              Loading your shop data…
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  business={business}
                  products={products}
                  sales={sales}
                  saleItems={saleItems}
                  expenses={expenses}
                  suppliers={suppliers}
                  customers={customers}
                  privacyLocked={privacyLocked}
                  onGoToTab={setActiveTab}
                  onAddProduct={() => handleAddProduct('')}
                  onImportCsv={() => setCsvImportOpen(true)}
                  onRestockProduct={(p) => {
                    setStockModalProduct(p);
                    setStockModalOpen(true);
                  }}
                  onViewReceipt={(s) => openReceipt(s)}
                  onOpenDailyClosing={() => setDailyClosingOpen(true)}
                  onOpenRestockOrder={() => {
                    if (!hasPlanAccess(effectivePlan, 'starter')) {
                      setUpgradeGateKey('whatsapp_share');
                      return;
                    }
                    setRestockModalOpen(true);
                  }}
                />
              )}

              {activeTab === 'products' && (
                <ProductsTab
                  products={products}
                  effectivePlan={effectivePlan}
                  privacyLocked={privacyLocked}
                  onRequireUpgrade={handleRequireUpgrade}
                  onAddClick={(barcode = '') => handleAddProduct(barcode)}
                  onImportCsvClick={() => setCsvImportOpen(true)}
                  onOpenBulkPrice={() => {
                    if (!hasPlanAccess(effectivePlan, 'business')) {
                      setUpgradeGateKey('bulk_price');
                      return;
                    }
                    setBulkPriceOpen(true);
                  }}
                  onEditClick={(p) => {
                    setEditingProduct(p);
                    setPrefillBarcode('');
                    setProductModalOpen(true);
                  }}
                  onStockClick={(p) => {
                    setStockModalProduct(p);
                    setStockModalOpen(true);
                  }}
                  onDeleteClick={(p) =>
                    openConfirmDelete('Delete Product', `Permanently delete "${p.name}" from your inventory?`, async () => {
                      await deleteProduct(business.id, p.id);
                      await refreshWorkspace(business.id);
                      showToast('Product deleted', 'success');
                    })
                  }
                  showToast={showToast}
                />
              )}

              {activeTab === 'sales' && (
                <SalesTab
                  business={business}
                  effectivePlan={effectivePlan}
                  products={products}
                  sales={sales}
                  saleItems={saleItems}
                  customers={customers}
                  onRequireUpgrade={handleRequireUpgrade}
                  onSaleCompleted={async (sale, items) => {
                    await refreshWorkspace(business.id);
                    openReceipt(sale, items);
                    showToast(`Sale ${sale.receiptNumber} saved to cloud!`, 'success');
                  }}
                  onQuickAddBarcode={(barcode) => handleAddProduct(barcode)}
                  onViewReceipt={(s) => openReceipt(s)}
                  onVoidSale={(s) => {
                    if (!hasPlanAccess(effectivePlan, 'business')) {
                      setUpgradeGateKey('void_sale');
                      return;
                    }
                    setVoidingSale(s);
                  }}
                  showToast={showToast}
                />
              )}

              {activeTab === 'debtors' && (
                <DebtorsTab
                  business={business}
                  customers={customers}
                  customerPayments={customerPayments}
                  sales={sales}
                  onDataChanged={() => refreshWorkspace(business.id)}
                  onViewReceipt={(s) => openReceipt(s)}
                  onRequireUpgrade={handleRequireUpgrade}
                  showToast={showToast}
                  onConfirmDelete={openConfirmDelete}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryTab
                  products={products}
                  stockMovements={stockMovements}
                  canStockCount={hasPlanAccess(effectivePlan, 'business')}
                  canWhatsappRestock={hasPlanAccess(effectivePlan, 'starter')}
                  onRequireUpgrade={handleRequireUpgrade}
                  onAdjustProduct={(p) => {
                    setStockModalProduct(p);
                    setStockModalOpen(true);
                  }}
                  onOpenQuickAdjust={() => {
                    setStockModalProduct(products[0] || null);
                    setStockModalOpen(true);
                  }}
                  onOpenRestockOrder={() => setRestockModalOpen(true)}
                  onOpenStockCount={() => setStockCountOpen(true)}
                />
              )}

              {activeTab === 'expenses' &&
                (hasPlanAccess(effectivePlan, 'starter') ? (
                  <ExpensesTab
                    expenses={expenses}
                    businessId={business.id}
                    onSaved={() => refreshWorkspace(business.id)}
                    onDeleteClick={openConfirmDelete}
                    showToast={showToast}
                  />
                ) : (
                  <TabUpgradeGate
                    gateKey="expenses"
                    currentPlan={effectivePlan}
                    onGoToUpgrade={() => setActiveTab('settings')}
                  />
                ))}

              {activeTab === 'suppliers' &&
                (hasPlanAccess(effectivePlan, 'business') ? (
                  <SuppliersTab
                    suppliers={suppliers}
                    supplierPurchases={supplierPurchases}
                    supplierPayments={supplierPayments}
                    products={products}
                    businessId={business.id}
                    onDataChanged={() => refreshWorkspace(business.id)}
                    showToast={showToast}
                  />
                ) : (
                  <TabUpgradeGate
                    gateKey="suppliers"
                    currentPlan={effectivePlan}
                    onGoToUpgrade={() => setActiveTab('settings')}
                  />
                ))}

              {activeTab === 'reports' &&
                (hasPlanAccess(effectivePlan, 'business') ? (
                  <ReportsTab
                    business={business}
                    sales={sales}
                    saleItems={saleItems}
                    expenses={expenses}
                    products={products}
                    privacyLocked={privacyLocked}
                    onUnlocked={() => setPinUnlocked(true)}
                    onAdjustProduct={(p) => {
                      setStockModalProduct(p);
                      setStockModalOpen(true);
                    }}
                    onOpenDailyClosing={() => setDailyClosingOpen(true)}
                  />
                ) : (
                  <TabUpgradeGate
                    gateKey="reports"
                    currentPlan={effectivePlan}
                    onGoToUpgrade={() => setActiveTab('settings')}
                  />
                ))}

              {activeTab === 'ai_advisor' &&
                (hasPlanAccess(effectivePlan, 'premium') ? (
                  <AiAdvisorTab
                    businessId={business.id}
                    onProductsImported={() => refreshWorkspace(business.id)}
                    showToast={showToast}
                  />
                ) : (
                  <TabUpgradeGate
                    gateKey="docs_research"
                    currentPlan={effectivePlan}
                    onGoToUpgrade={() => setActiveTab('settings')}
                  />
                ))}

              {activeTab === 'settings' && (
                <SettingsTab
                  business={business}
                  privacyLocked={privacyLocked}
                  onUnlocked={() => setPinUnlocked(true)}
                  onLockNow={() => setPinUnlocked(false)}
                  onProfileUpdated={(next) => {
                    if (!business.privacyPinHash && next.privacyPinHash) {
                      setPinUnlocked(true);
                    }
                    setBusiness(next);
                  }}
                  onDataRestored={() => refreshWorkspace(business.id)}
                  onRequireUpgrade={handleRequireUpgrade}
                  showToast={showToast}
                />
              )}

              {activeTab === 'admin_upgrades' && isAdmin && (
                <AdminUpgradesTab
                  currentBusiness={business}
                  onCurrentBusinessUpdated={setBusiness}
                  onPendingCountChange={setPendingUpgradesCount}
                  showToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Phone-First Bottom Navigation Bar */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-1 py-1.5 flex items-center justify-around safe-area-inset-bottom">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 py-1 rounded-xl text-[10px] font-semibold ${
                active ? 'text-emerald-600' : 'text-slate-500'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 flex-1 py-1 rounded-xl text-[10px] font-semibold ${
            secondaryNav.some((s) => s.id === activeTab) ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" Drawer */}
      {moreDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex justify-end lg:hidden">
          <div className="bg-white w-72 max-w-[85vw] h-full shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-sm font-extrabold text-slate-900">{business.name}</p>
                <p className="text-[11px] text-slate-500">{business.ownerEmail}</p>
              </div>
              <button type="button" onClick={() => setMoreDrawerOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {secondaryNav.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMoreDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium ${
                      active ? 'bg-emerald-50 text-emerald-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="p-3 border-t border-slate-200 space-y-2">
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Modals */}
      {productModalOpen && (
        <ProductModal
          businessId={business.id}
          product={editingProduct}
          initialBarcode={prefillBarcode}
          canUsePackPricing={hasPlanAccess(effectivePlan, 'starter')}
          onRequireUpgrade={(g) => {
            setProductModalOpen(false);
            setUpgradeGateKey(g);
          }}
          onClose={() => setProductModalOpen(false)}
          onSaved={async () => {
            setProductModalOpen(false);
            await refreshWorkspace(business.id);
            showToast(editingProduct ? 'Product updated' : 'Product added to cloud', 'success');
          }}
          showToast={showToast}
        />
      )}

      {csvImportOpen && (
        <CsvImportModal
          businessId={business.id}
          currentProductCount={products.length}
          canUnlimitedProducts={hasPlanAccess(effectivePlan, 'starter')}
          onRequireUpgrade={(g) => {
            setCsvImportOpen(false);
            setUpgradeGateKey(g);
          }}
          onClose={() => setCsvImportOpen(false)}
          onImported={async () => {
            setCsvImportOpen(false);
            await refreshWorkspace(business.id);
          }}
          showToast={showToast}
        />
      )}

      {stockModalOpen && products.length > 0 && (
        <StockAdjustmentModal
          businessId={business.id}
          products={products}
          initialProduct={stockModalProduct}
          suppliers={suppliers}
          onClose={() => setStockModalOpen(false)}
          onSaved={async () => {
            setStockModalOpen(false);
            await refreshWorkspace(business.id);
            showToast('Inventory updated', 'success');
          }}
          showToast={showToast}
        />
      )}

      {receiptSale && (
        <ReceiptModal
          business={business}
          sale={receiptSale}
          items={receiptItemsOverride || saleItems.filter((i) => i.saleId === receiptSale.id)}
          canWhatsappShare={hasPlanAccess(effectivePlan, 'starter')}
          canVoidSale={hasPlanAccess(effectivePlan, 'business')}
          onRequireUpgrade={(g) => {
            setReceiptSale(null);
            setReceiptItemsOverride(null);
            setUpgradeGateKey(g);
          }}
          onClose={() => {
            setReceiptSale(null);
            setReceiptItemsOverride(null);
          }}
          onVoidSale={(s) => {
            setReceiptSale(null);
            setReceiptItemsOverride(null);
            setVoidingSale(s);
          }}
        />
      )}

      {dailyClosingOpen && (
        <DailyClosingModal
          business={business}
          sales={sales}
          expenses={expenses}
          customerPayments={customerPayments}
          products={products}
          privacyLocked={privacyLocked}
          onBusinessUpdated={(next) => setBusiness(next)}
          onRequireUpgrade={(g) => {
            setDailyClosingOpen(false);
            setUpgradeGateKey(g);
          }}
          onClose={() => setDailyClosingOpen(false)}
        />
      )}

      {upgradeGateKey && (
        <UpgradePromptModal
          gateKey={upgradeGateKey}
          currentPlan={effectivePlan}
          onUpgrade={() => {
            setUpgradeGateKey(null);
            setActiveTab('settings');
          }}
          onClose={() => setUpgradeGateKey(null)}
        />
      )}

      {restockModalOpen && (
        <RestockOrderModal
          business={business}
          products={products}
          suppliers={suppliers}
          onClose={() => setRestockModalOpen(false)}
        />
      )}

      {bulkPriceOpen && products.length > 0 && (
        <BulkPriceModal
          businessId={business.id}
          products={products}
          onClose={() => setBulkPriceOpen(false)}
          onSaved={async () => {
            setBulkPriceOpen(false);
            await refreshWorkspace(business.id);
          }}
          showToast={showToast}
        />
      )}

      {stockCountOpen && products.length > 0 && (
        <StockCountModal
          businessId={business.id}
          products={products}
          onClose={() => setStockCountOpen(false)}
          onSaved={async () => {
            setStockCountOpen(false);
            await refreshWorkspace(business.id);
          }}
          showToast={showToast}
        />
      )}

      {pinModalOpen && business.privacyPinHash && (
        <PinPromptModal
          businessId={business.id}
          pinHash={business.privacyPinHash}
          onUnlocked={() => {
            setPinUnlocked(true);
            showToast('Owner view unlocked', 'success');
          }}
          onClose={() => setPinModalOpen(false)}
        />
      )}

      {voidingSale && (
        <VoidSaleModal
          sale={voidingSale}
          onClose={() => setVoidingSale(null)}
          onConfirm={async (reason) => {
            try {
              const items = saleItems.filter((i) => i.saleId === voidingSale.id);
              await voidSale(business.id, {
                sale: voidingSale,
                items,
                products,
                customers,
                reason
              });
              const receiptNo = voidingSale.receiptNumber;
              setVoidingSale(null);
              await refreshWorkspace(business.id);
              showToast(`Voided ${receiptNo} & restored stock`, 'success');
            } catch (err) {
              showToast(extractFirebaseErrorMessage(err), 'error');
            }
          }}
        />
      )}

      <OfflineIndicator />

      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4">
            <div>
              <h4 className="text-base font-bold text-slate-900">{confirmAction.title}</h4>
              <p className="text-xs text-slate-600 mt-1">{confirmAction.message}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmAction.onConfirm();
                    setConfirmAction(null);
                  } catch (err) {
                    showToast(extractFirebaseErrorMessage(err), 'error');
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {confirmBusy ? 'Deleting…' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== OVERVIEW TAB (WITH GUIDED 3-STEP CHECKLIST) ====================
function OverviewTab({
  business,
  products,
  sales,
  saleItems,
  expenses,
  suppliers,
  customers,
  privacyLocked = false,
  onGoToTab,
  onAddProduct,
  onImportCsv,
  onRestockProduct,
  onViewReceipt,
  onOpenDailyClosing,
  onOpenRestockOrder
}: {
  business: Business;
  products: Product[];
  sales: Sale[];
  saleItems: SaleItem[];
  expenses: Expense[];
  suppliers: Supplier[];
  customers: Customer[];
  privacyLocked?: boolean;
  onGoToTab: (tab: TabType) => void;
  onAddProduct: () => void;
  onImportCsv: () => void;
  onRestockProduct: (p: Product) => void;
  onViewReceipt: (s: Sale) => void;
  onOpenDailyClosing: () => void;
  onOpenRestockOrder: () => void;
}) {
  const todayStr = new Date().toISOString().split('T')[0];
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const monthPrefix = todayStr.slice(0, 7);

  const activeSales = useMemo(() => sales.filter((s) => s.status !== 'voided'), [sales]);
  const voidedSaleIds = useMemo(() => new Set(sales.filter((s) => s.status === 'voided').map((s) => s.id)), [sales]);

  const todaysRevenue = activeSales.filter((s) => s.createdAt.startsWith(todayStr)).reduce((sum, s) => sum + s.totalAmount, 0);
  const weeklyRevenue = activeSales.filter((s) => new Date(s.createdAt) >= weekAgo).reduce((sum, s) => sum + s.totalAmount, 0);
  const monthlyRevenue = activeSales.filter((s) => s.createdAt.startsWith(monthPrefix)).reduce((sum, s) => sum + s.totalAmount, 0);
  const grossProfit = activeSales.reduce((sum, s) => sum + (s.totalAmount - s.totalCost), 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const totalDebtOwed = customers.reduce((sum, c) => sum + c.balanceOwed, 0);
  const lowStockProducts = products.filter((p) => p.quantity <= p.minStockLevel);

  // Guided 3-step onboarding checklist computed from real cloud records
  const step1Done = products.length > 0;
  const step2Done = suppliers.length > 0 || products.some((p) => p.quantity > 0);
  const step3Done = activeSales.length > 0;
  const completedSteps = [step1Done, step2Done, step3Done].filter(Boolean).length;
  const showChecklist = completedSteps < 3;

  // Dynamic 7-day sales chart (excluding voided sales)
  const chartData = useMemo(() => {
    const days: Array<{ label: string; revenue: number; profit: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const isoDate = d.toISOString().slice(0, 10);
      const daySales = activeSales.filter((s) => s.createdAt.slice(0, 10) === isoDate);
      days.push({
        label: d.toLocaleDateString('en-NG', { weekday: 'short' }),
        revenue: daySales.reduce((sum, s) => sum + s.totalAmount, 0),
        profit: daySales.reduce((sum, s) => sum + (s.totalAmount - s.totalCost), 0)
      });
    }
    return days;
  }, [activeSales]);

  const bestSellers = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; rev: number }>();
    for (const item of saleItems) {
      if (voidedSaleIds.has(item.saleId)) continue;
      const prev = map.get(item.productId) || { name: item.productName, qty: 0, rev: 0 };
      prev.qty += item.quantity;
      prev.rev += item.subtotal;
      map.set(item.productId, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
  }, [saleItems, voidedSaleIds]);

  return (
    <div className="space-y-5">
      {/* Greeting + Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-slate-900">
            Welcome, {business.ownerName.split(' ')[0]}
          </h3>
          <p className="text-xs text-slate-500">Live snapshot for {business.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onGoToTab('sales')}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
          >
            <ScanBarcode className="w-4 h-4" />
            New Sale / Scan
          </button>
          <button
            type="button"
            onClick={onAddProduct}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
          <button
            type="button"
            onClick={onOpenDailyClosing}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
          >
            <Wallet className="w-4 h-4" />
            Daily Close
          </button>
        </div>
      </div>

      {/* Guided 3-Step Setup Checklist */}
      {showChecklist && (
        <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Get your shop ready in 3 quick steps</h4>
                <p className="text-xs text-slate-500">Everything you add saves permanently to your cloud workspace</p>
              </div>
            </div>
            <span className="text-xs font-extrabold text-emerald-700 tabular-nums shrink-0">
              {completedSteps}/3 done
            </span>
          </div>

          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${(completedSteps / 3) * 100}%` }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Step 1 */}
            <div className={`p-4 rounded-xl border ${step1Done ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'} flex flex-col justify-between gap-3`}>
              <div className="flex items-start gap-2.5">
                {step1Done ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900">1. Add your first product</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Snap a photo, scan a barcode, or bulk-import a CSV sheet.</p>
                </div>
              </div>
              {!step1Done && (
                <div className="flex gap-2">
                  <button type="button" onClick={onAddProduct} className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700">
                    Add Product
                  </button>
                  <button type="button" onClick={onImportCsv} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold">
                    CSV
                  </button>
                </div>
              )}
            </div>

            {/* Step 2 */}
            <div className={`p-4 rounded-xl border ${step2Done ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'} flex flex-col justify-between gap-3`}>
              <div className="flex items-start gap-2.5">
                {step2Done ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900">2. Set stock & suppliers</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Add opening quantities or save your regular wholesalers.</p>
                </div>
              </div>
              {!step2Done && (
                <button type="button" onClick={() => onGoToTab('suppliers')} className="py-2 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800">
                  Add Supplier
                </button>
              )}
            </div>

            {/* Step 3 */}
            <div className={`p-4 rounded-xl border ${step3Done ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'} flex flex-col justify-between gap-3`}>
              <div className="flex items-start gap-2.5">
                {step3Done ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900">3. Ring up your first sale</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Scan items in POS and share the receipt via WhatsApp.</p>
                </div>
              </div>
              {!step3Done && (
                <button type="button" onClick={() => onGoToTab('sales')} className="py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700">
                  Open POS
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Today&apos;s Sales</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums mt-1">{formatNaira(todaysRevenue)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Gross Profit (All)</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-600 tabular-nums mt-1">
            {privacyLocked ? '••••' : formatNaira(grossProfit)}
          </p>
        </div>
        <button type="button" onClick={() => onGoToTab('debtors')} className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-red-300 transition-colors">
          <p className="text-xs text-slate-500">Owed by Debtors</p>
          <p className={`text-xl sm:text-2xl font-bold tabular-nums mt-1 ${totalDebtOwed > 0 ? 'text-red-600' : 'text-slate-900'}`}>
            {formatNaira(totalDebtOwed)}
          </p>
        </button>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Products</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums mt-1">{products.length}</p>
        </div>
      </div>

      {/* Secondary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">7-Day Sales</span>
          <span className="text-xs font-bold text-slate-900 tabular-nums">{formatNaira(weeklyRevenue)}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">Month Sales</span>
          <span className="text-xs font-bold text-slate-900 tabular-nums">{formatNaira(monthlyRevenue)}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">Low Stock</span>
          <span className="text-xs font-bold text-amber-600 tabular-nums">{lowStockProducts.length}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">Expenses</span>
          <span className="text-xs font-bold text-red-600 tabular-nums">{formatNaira(totalExpenses)}</span>
        </div>
      </div>

      {/* 7-Day Sales Performance Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-bold text-slate-900">
            {privacyLocked ? 'Last 7 Days: Sales' : 'Last 7 Days: Sales vs Gross Profit'}
          </h4>
          <button type="button" onClick={() => onGoToTab('reports')} className="text-xs font-semibold text-emerald-700 hover:underline">
            Full Report
          </button>
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val: unknown) => formatNaira(Number(val))} />
              <Area type="monotone" dataKey="revenue" name="Sales" stroke="#0F172A" fill="#0F172A" fillOpacity={0.08} strokeWidth={2} />
              {!privacyLocked && (
                <Area type="monotone" dataKey="profit" name="Gross Profit" stroke="#16A34A" fill="#16A34A" fillOpacity={0.14} strokeWidth={2} />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Action Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Low Stock */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900">
              Low-Stock Alerts <span className="text-amber-600">({lowStockProducts.length})</span>
            </h4>
            {lowStockProducts.length > 0 && (
              <button
                type="button"
                onClick={onOpenRestockOrder}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-bold hover:bg-emerald-100 shrink-0"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Order List
              </button>
            )}
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="text-xs text-slate-500">All products are well stocked.</p>
          ) : (
            <div className="space-y-2">
              {lowStockProducts.slice(0, 4).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50/70 border border-amber-100">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                    <p className="text-[11px] text-amber-700">{p.quantity} left</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRestockProduct(p)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold shrink-0"
                  >
                    Restock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Best Sellers */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Best-Selling Products</h4>
          {bestSellers.length === 0 ? (
            <p className="text-xs text-slate-500">Make sales to see your top sellers here.</p>
          ) : (
            <div className="space-y-2">
              {bestSellers.map((item) => (
                <div key={item.name} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                  <span className="font-semibold text-slate-900 truncate pr-2">{item.name}</span>
                  <span className="text-slate-600 tabular-nums shrink-0">
                    {item.qty} sold • <strong>{formatNaira(item.rev)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Sales */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Recent Sales</h4>
          {sales.length === 0 ? (
            <p className="text-xs text-slate-500">No sales recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {sales.slice(0, 5).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onViewReceipt(s)}
                  className="w-full text-left flex items-center justify-between p-2 rounded-lg hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-slate-900">{s.receiptNumber}</p>
                      {s.status === 'voided' && (
                        <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[9px] font-bold">VOID</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{s.paymentMethod} • {s.customerName}</p>
                  </div>
                  <span className={`text-xs font-bold tabular-nums shrink-0 ${s.status === 'voided' ? 'text-slate-400 line-through' : 'text-emerald-700'}`}>
                    {formatNaira(s.totalAmount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ==================== PRODUCTS TAB (WITH BARCODE SCAN) ====================
function ProductsTab({
  products,
  effectivePlan,
  privacyLocked = false,
  onRequireUpgrade,
  onAddClick,
  onImportCsvClick,
  onOpenBulkPrice,
  onEditClick,
  onStockClick,
  onDeleteClick,
  showToast
}: {
  products: Product[];
  effectivePlan: PlanType;
  privacyLocked?: boolean;
  onRequireUpgrade: (gate: FeatureGateKey) => void;
  onAddClick: (barcode?: string) => void;
  onImportCsvClick: () => void;
  onOpenBulkPrice: () => void;
  onEditClick: (p: Product) => void;
  onStockClick: (p: Product) => void;
  onDeleteClick: (p: Product) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const canPhotoLookup = hasPlanAccess(effectivePlan, 'premium');
  const canBulkPrice = hasPlanAccess(effectivePlan, 'business');
  const isFreePlan = !hasPlanAccess(effectivePlan, 'starter');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [photoSearching, setPhotoSearching] = useState(false);
  const [photoMatchedIds, setPhotoMatchedIds] = useState<string[] | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => Array.from(new Set(products.map((p) => p.category))).sort(), [products]);

  const handlePhotoLookup = async (file: File) => {
    if (products.length === 0) {
      showToast('Add products first before searching by photo.', 'error');
      return;
    }
    setPhotoSearching(true);
    try {
      const dataUrl = await compressImageFile(file, 360, 0.72);
      const imageBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const res = await fetch('/api/gemini/smart-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          imageMimeType: 'image/jpeg',
          products: products.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            imageUrl: p.imageUrl
          }))
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Photo search failed');
      const ids = Array.isArray(data?.results) ? data.results.map((r: { id: string }) => r.id) : [];
      setPhotoMatchedIds(ids);
      if (ids.length === 0) {
        showToast('No close visual matches found — try a clearer photo.', 'error');
      } else {
        showToast(`Found ${ids.length} matching ${ids.length === 1 ? 'product' : 'products'}.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo search failed', 'error');
    } finally {
      setPhotoSearching(false);
    }
  };

  const filtered = useMemo(() => {
    const base = products.filter((p) => {
      if (photoMatchedIds && !photoMatchedIds.includes(p.id)) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter === 'in_stock' && p.quantity <= p.minStockLevel) return false;
      if (statusFilter === 'low_stock' && (p.quantity === 0 || p.quantity > p.minStockLevel)) return false;
      if (statusFilter === 'out_of_stock' && p.quantity !== 0) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
    if (photoMatchedIds) {
      return [...base].sort((a, b) => photoMatchedIds.indexOf(a.id) - photoMatchedIds.indexOf(b.id));
    }
    return base;
  }, [products, search, categoryFilter, statusFilter, photoMatchedIds]);

  const handleBarcodeScan = (code: string) => {
    setScannerOpen(false);
    const match = products.find((p) => p.barcode && p.barcode.toLowerCase() === code.toLowerCase());
    if (match) {
      showToast(`Found: ${match.name}`, 'success');
      onEditClick(match);
    } else {
      showToast(`Barcode ${code} not found — add it as a new product`, 'success');
      onAddClick(code);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handlePhotoLookup(f);
        }}
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">Products ({products.length})</h3>
            {isFreePlan && (
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  products.length >= FREE_PRODUCT_LIMIT
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {products.length}/{FREE_PRODUCT_LIMIT} Free Slots
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">Upload photos, assign barcodes, track carton &amp; piece prices</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={photoSearching}
            onClick={() => {
              if (!canPhotoLookup) {
                onRequireUpgrade('photo_lookup');
                return;
              }
              photoInputRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 disabled:opacity-50"
          >
            {canPhotoLookup ? <Camera className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5 text-amber-600" />}
            {photoSearching ? 'Matching…' : 'Match Photo'}
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
          >
            <ScanBarcode className="w-4 h-4" />
            Scan
          </button>
          <button
            type="button"
            disabled={canBulkPrice && products.length === 0}
            onClick={onOpenBulkPrice}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50"
          >
            {canBulkPrice ? <Percent className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5 text-amber-600" />}
            Bulk Prices
          </button>
          <button
            type="button"
            onClick={onImportCsvClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50"
          >
            <Upload className="w-4 h-4" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => onAddClick('')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, category, or barcode..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl"
          />
        </div>
        <div className="flex gap-2">
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl">
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl">
            <option value="all">All Stock</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
        </div>
      </div>

      {photoMatchedIds && (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          <span className="font-semibold">Showing {filtered.length} photo match{filtered.length === 1 ? '' : 'es'}</span>
          <button
            type="button"
            onClick={() => setPhotoMatchedIds(null)}
            className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
          >
            <X className="w-3.5 h-3.5" />
            Clear photo filter
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
          <Package className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-900">{products.length === 0 ? 'No products yet' : 'No matching products'}</p>
          <p className="text-xs text-slate-500">Add your first item with a photo or scan its barcode to begin.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => {
            const margin = p.sellingPrice - p.purchaseCost;
            const hasPack = Number(p.unitsPerPack || 0) > 1 && Number(p.packPrice || 0) > 0;
            const status =
              p.quantity === 0
                ? { label: 'Out of stock', cls: 'bg-red-50 text-red-700' }
                : p.quantity <= p.minStockLevel
                ? { label: 'Low stock', cls: 'bg-amber-50 text-amber-700' }
                : { label: 'In stock', cls: 'bg-emerald-50 text-emerald-700' };
            return (
              <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3">
                <div className="flex gap-3">
                  <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 truncate">{p.name}</h4>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${status.cls}`}>
                        {status.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {p.category}
                      {p.barcode ? ` • ${p.barcode}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1.5 text-xs tabular-nums">
                      <span className="font-bold text-slate-900">{formatNaira(p.sellingPrice)}</span>
                      <span className="text-slate-400">
                        Cost: {privacyLocked ? '••••' : formatNaira(p.purchaseCost)}
                      </span>
                      <span className="text-emerald-600 font-semibold">
                        +{privacyLocked ? '••••' : formatNaira(margin)}
                      </span>
                    </div>
                    {hasPack && (
                      <p className="text-[11px] font-semibold text-sky-700 mt-1 tabular-nums">
                        {p.packName || 'Carton'} ({p.unitsPerPack} pcs): {formatNaira(Number(p.packPrice))}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-700 tabular-nums">{formatStockDisplay(p)}</span>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => onStockClick(p)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold hover:bg-slate-200">
                      Stock
                    </button>
                    <button type="button" onClick={() => onEditClick(p)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => onDeleteClick(p)} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan to Find or Add Product"
          onScan={handleBarcodeScan}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}

type HeldCart = {
  id: string;
  label: string;
  savedAt: string;
  cart: Array<{ productId: string; quantity: number; mode: 'single' | 'pack' }>;
  discountInput: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
};

// ==================== PHONE-FIRST POS & SALES HISTORY ====================
function SalesTab({
  business,
  effectivePlan,
  products,
  sales,
  saleItems,
  customers,
  onRequireUpgrade,
  onSaleCompleted,
  onQuickAddBarcode,
  onViewReceipt,
  onVoidSale,
  showToast
}: {
  business: Business;
  effectivePlan: PlanType;
  products: Product[];
  sales: Sale[];
  saleItems: SaleItem[];
  customers: Customer[];
  onRequireUpgrade: (gate: FeatureGateKey) => void;
  onSaleCompleted: (sale: Sale, items: SaleItem[]) => Promise<void>;
  onQuickAddBarcode: (barcode: string) => void;
  onViewReceipt: (sale: Sale) => void;
  onVoidSale: (sale: Sale) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const canPackPricing = hasPlanAccess(effectivePlan, 'starter');
  const canWhatsappShare = hasPlanAccess(effectivePlan, 'starter');
  const canPosPro = hasPlanAccess(effectivePlan, 'business');
  const canVoidSale = hasPlanAccess(effectivePlan, 'business');
  const canPhotoLookup = hasPlanAccess(effectivePlan, 'premium');

  const heldStorageKey = `stockpilot_held_carts_${business.id}`;
  const [view, setView] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Array<{ product: Product; quantity: number; mode: 'single' | 'pack' }>>([]);
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>(() => {
    try {
      const raw = localStorage.getItem(heldStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as HeldCart[]) : [];
    } catch {
      return [];
    }
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [cashReceived, setCashReceived] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [splitTransfer, setSplitTransfer] = useState('');
  const [splitPos, setSplitPos] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [depositPaid, setDepositPaid] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [photoSearching, setPhotoSearching] = useState(false);
  const [photoMatchedIds, setPhotoMatchedIds] = useState<string[] | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const persistHeldCarts = (next: HeldCart[]) => {
    setHeldCarts(next);
    try {
      localStorage.setItem(heldStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  };

  const handleHoldCart = () => {
    if (!canPosPro) {
      onRequireUpgrade('pos_pro');
      return;
    }
    if (!cart.length) return;
    const label = customerName.trim() || `Cart #${heldCarts.length + 1}`;
    const entry: HeldCart = {
      id: `hold_${Date.now()}`,
      label,
      savedAt: new Date().toISOString(),
      cart: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity, mode: l.mode })),
      discountInput,
      customerId,
      customerName,
      customerPhone
    };
    persistHeldCarts([entry, ...heldCarts]);
    setCart([]);
    setDiscountInput('');
    setCashReceived('');
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setMobileCartOpen(false);
    showToast(`Held "${label}" for later`, 'success');
  };

  const handleResumeCart = (entry: HeldCart) => {
    if (!canPosPro) {
      onRequireUpgrade('pos_pro');
      return;
    }
    const restored: Array<{ product: Product; quantity: number; mode: 'single' | 'pack' }> = [];
    for (const item of entry.cart) {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod || prod.quantity <= 0) continue;
      const mode: 'single' | 'pack' =
        item.mode === 'pack' && Number(prod.unitsPerPack || 0) > 1 && prod.quantity >= Number(prod.unitsPerPack)
          ? 'pack'
          : 'single';
      const maxQty =
        mode === 'pack' ? Math.floor(prod.quantity / Number(prod.unitsPerPack)) : prod.quantity;
      if (maxQty > 0) {
        restored.push({ product: prod, quantity: Math.min(item.quantity, maxQty), mode });
      }
    }
    if (restored.length === 0) {
      persistHeldCarts(heldCarts.filter((h) => h.id !== entry.id));
      showToast('Held items are no longer in stock.', 'error');
      return;
    }
    setCart(restored);
    setDiscountInput(entry.discountInput || '');
    setCustomerId(entry.customerId || '');
    setCustomerName(entry.customerName || '');
    setCustomerPhone(entry.customerPhone || '');
    persistHeldCarts(heldCarts.filter((h) => h.id !== entry.id));
    showToast(`Resumed "${entry.label}"`, 'success');
  };

  const hasPackPricing = (p: Product) =>
    Number(p.unitsPerPack || 0) > 1 && Number(p.packPrice || 0) > 0;

  const getLineUnitPrice = (line: { product: Product; mode: 'single' | 'pack' }) =>
    line.mode === 'pack' && hasPackPricing(line.product)
      ? Number(line.product.packPrice)
      : line.product.sellingPrice;

  const getLineBaseUnits = (line: { product: Product; quantity: number; mode: 'single' | 'pack' }) =>
    line.mode === 'pack' && hasPackPricing(line.product)
      ? line.quantity * Number(line.product.unitsPerPack)
      : line.quantity;

  const addToCart = (product: Product) => {
    if (product.quantity <= 0) {
      showToast(`${product.name} is out of stock.`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        const unitsPerClick = existing.mode === 'pack' && hasPackPricing(product) ? Number(product.unitsPerPack) : 1;
        const nextBase = (existing.quantity + 1) * unitsPerClick;
        if (nextBase > product.quantity) {
          showToast(`Only ${product.quantity} pcs left for ${product.name}`, 'error');
          return prev;
        }
        return prev.map((l) => (l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { product, quantity: 1, mode: 'single' }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.product.id !== productId) return line;
          const next = line.quantity + delta;
          if (next <= 0) return { ...line, quantity: 0 };
          const perUnit = line.mode === 'pack' && hasPackPricing(line.product) ? Number(line.product.unitsPerPack) : 1;
          if (next * perUnit > line.product.quantity) {
            showToast(`Max available: ${Math.floor(line.product.quantity / perUnit)} ${line.mode === 'pack' ? line.product.packName || 'Carton' : 'pcs'}`, 'error');
            return line;
          }
          return { ...line, quantity: next };
        })
        .filter((l) => l.quantity > 0)
    );
  };

  const setCartLineMode = (productId: string, mode: 'single' | 'pack') => {
    setCart((prev) =>
      prev.map((line) => {
        if (line.product.id !== productId) return line;
        if (mode === 'pack') {
          const perPack = Number(line.product.unitsPerPack || 0);
          if (perPack <= 1 || line.product.quantity < perPack) {
            showToast(`Not enough stock for 1 full ${line.product.packName || 'Carton'} (${perPack} pcs needed).`, 'error');
            return line;
          }
          const maxPacks = Math.floor(line.product.quantity / perPack);
          return { ...line, mode: 'pack', quantity: Math.min(Math.max(1, line.quantity), maxPacks) };
        }
        return { ...line, mode: 'single', quantity: Math.min(Math.max(1, line.quantity), line.product.quantity) };
      })
    );
  };

  const handlePhotoLookup = async (file: File) => {
    if (products.length === 0) {
      showToast('Add products first before searching by photo.', 'error');
      return;
    }
    setPhotoSearching(true);
    try {
      const dataUrl = await compressImageFile(file, 360, 0.72);
      const imageBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const res = await fetch('/api/gemini/smart-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          imageMimeType: 'image/jpeg',
          products: products.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            imageUrl: p.imageUrl
          }))
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Photo search failed');
      const ids = Array.isArray(data?.results) ? data.results.map((r: { id: string }) => r.id) : [];
      setPhotoMatchedIds(ids);
      if (ids.length === 0) {
        showToast('No visual matches found — try a clearer photo.', 'error');
      } else {
        showToast(`Matched ${ids.length} ${ids.length === 1 ? 'product' : 'products'} by photo.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo search failed', 'error');
    } finally {
      setPhotoSearching(false);
    }
  };

  const handleBarcodeScan = (code: string) => {
    setScannerOpen(false);
    const match = products.find((p) => p.barcode && p.barcode.toLowerCase() === code.toLowerCase());
    if (match) {
      addToCart(match);
      showToast(`Added ${match.name} to cart`, 'success');
    } else {
      showToast(`No product with barcode ${code}. Add it first!`, 'error');
      onQuickAddBarcode(code);
    }
  };

  const cartSubtotal = cart.reduce((sum, l) => sum + getLineUnitPrice(l) * l.quantity, 0);
  const rawDiscount = Math.max(0, Number(discountInput || 0) || 0);
  const appliedDiscount = Math.min(cartSubtotal, rawDiscount);
  const cartTotal = Math.max(0, cartSubtotal - appliedDiscount);
  const cartCount = cart.reduce((sum, l) => sum + l.quantity, 0);

  const splitCashNum = Math.max(0, Number(splitCash || 0) || 0);
  const splitTransferNum = Math.max(0, Number(splitTransfer || 0) || 0);
  const splitPosNum = Math.max(0, Number(splitPos || 0) || 0);
  const splitTotalEntered = splitCashNum + splitTransferNum + splitPosNum;
  const splitRemaining = Math.max(0, cartTotal - splitTotalEntered);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = products.filter((p) => {
      if (photoMatchedIds && !photoMatchedIds.includes(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
    if (photoMatchedIds) {
      return [...base].sort((a, b) => photoMatchedIds.indexOf(a.id) - photoMatchedIds.indexOf(b.id));
    }
    return base;
  }, [products, search, photoMatchedIds]);

  const handleCheckout = async () => {
    if (!cart.length) return;
    if (paymentMethod === 'Credit' && !customerId && !customerName.trim()) {
      showToast('Enter or select a customer name for Credit sales.', 'error');
      return;
    }
    if (paymentMethod === 'Split' && splitTotalEntered < cartTotal - 0.5) {
      showToast(`Split payments need ${formatNaira(splitRemaining)} more to cover total.`, 'error');
      return;
    }
    setCheckingOut(true);
    try {
      const existingCustomer = customers.find((c) => c.id === customerId) || null;
      const result = await completeSale(business.id, {
        cart,
        paymentMethod,
        discountAmount: appliedDiscount,
        splitCash: paymentMethod === 'Split' ? splitCashNum : 0,
        splitTransfer: paymentMethod === 'Split' ? splitTransferNum : 0,
        splitPos: paymentMethod === 'Split' ? splitPosNum : 0,
        amountPaid: paymentMethod === 'Credit' ? Number(depositPaid || 0) : cartTotal,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        existingCustomer
      });
      setCart([]);
      setDiscountInput('');
      setCashReceived('');
      setSplitCash('');
      setSplitTransfer('');
      setSplitPos('');
      setCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setDepositPaid('');
      setMobileCartOpen(false);
      await onSaleCompleted(result.sale, result.items);
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setCheckingOut(false);
    }
  };

  const filteredSales = useMemo(() => {
    if (historyFilter === 'all') return sales;
    if (historyFilter === 'voided') return sales.filter((s) => s.status === 'voided');
    return sales.filter((s) => s.paymentMethod === historyFilter);
  }, [sales, historyFilter]);

  const cashReceivedNum = Math.max(0, Number(cashReceived || 0) || 0);
  const cashChange = cashReceivedNum - cartTotal;
  const bankDetailsText = formatBankDetails(business);

  const CartPanel = (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
        {cart.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">Tap products, scan a barcode, or match a photo to start a sale.</div>
        ) : (
          cart.map((line) => {
            const canPack = hasPackPricing(line.product);
            const unitPrice = getLineUnitPrice(line);
            const baseUnits = getLineBaseUnits(line);
            return (
              <div key={line.product.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{line.product.name}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatNaira(unitPrice)} / {line.mode === 'pack' ? line.product.packName || 'Carton' : 'pc'}
                      {line.mode === 'pack' && ` (${baseUnits} pcs)`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => updateCartQty(line.product.id, -1)} className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">{line.quantity}</span>
                    <button type="button" onClick={() => updateCartQty(line.product.id, 1)} className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {canPack && (
                  <div className="flex gap-1 p-0.5 bg-white border border-slate-200 rounded-lg w-fit">
                    <button
                      type="button"
                      onClick={() => setCartLineMode(line.product.id, 'single')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${line.mode === 'single' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                    >
                      Piece ({formatNaira(line.product.sellingPrice)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!canPackPricing) {
                          onRequireUpgrade('pack_pricing');
                          return;
                        }
                        setCartLineMode(line.product.id, 'pack');
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        line.mode === 'pack' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      {!canPackPricing && <Lock className="w-2.5 h-2.5 text-amber-600" />}
                      {line.product.packName || 'Carton'} ({formatNaira(Number(line.product.packPrice))})
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="pt-3 mt-3 border-t border-slate-200 space-y-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Method</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['Cash', 'Bank Transfer', 'POS', 'Split', 'Credit'] as PaymentMethod[]).map((m) => {
              const splitLocked = m === 'Split' && !canPosPro;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    if (splitLocked) {
                      onRequireUpgrade('pos_pro');
                      return;
                    }
                    setPaymentMethod(m);
                  }}
                  className={`inline-flex items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-semibold border ${
                    paymentMethod === m
                      ? m === 'Credit'
                        ? 'bg-red-50 border-red-500 text-red-700'
                        : m === 'Split'
                        ? 'bg-sky-50 border-sky-600 text-sky-700'
                        : 'bg-emerald-50 border-emerald-600 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {splitLocked && <Lock className="w-2.5 h-2.5 text-amber-600" />}
                  {m === 'Bank Transfer' ? 'Transfer' : m}
                </button>
              );
            })}
          </div>
        </div>

        {paymentMethod === 'Cash' && cartTotal > 0 && (
          <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-emerald-900">Cash Change Calculator</span>
              {cashReceived !== '' && (
                <span className={`font-extrabold tabular-nums ${cashChange >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                  {cashChange >= 0 ? `Change: ${formatNaira(cashChange)}` : `Short: ${formatNaira(Math.abs(cashChange))}`}
                </span>
              )}
            </div>
            <input
              type="number"
              min="0"
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              placeholder={`Cash received (₦) — Total ${formatNaira(cartTotal)}`}
              className="w-full px-2.5 py-2 text-xs font-bold bg-white border border-emerald-200 rounded-lg tabular-nums"
            />
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setCashReceived(String(cartTotal))}
                className="px-2 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700"
              >
                Exact
              </button>
              {[500, 1000, 2000, 5000, 10000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setCashReceived(String(Math.max(0, Number(cashReceived || 0) || 0) + amt))}
                  className="px-2 py-1 rounded-md bg-white border border-emerald-200 text-emerald-800 text-[10px] font-bold hover:bg-emerald-50 tabular-nums"
                >
                  +{formatNaira(amt)}
                </button>
              ))}
              {cashReceived !== '' && (
                <button
                  type="button"
                  onClick={() => setCashReceived('')}
                  className="px-2 py-1 rounded-md text-slate-500 text-[10px] font-semibold hover:bg-white"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {(paymentMethod === 'Bank Transfer' || paymentMethod === 'Split') && bankDetailsText && (
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0 text-[11px]">
              <p className="font-bold text-slate-800 truncate">{business.bankName} • {business.accountNumber}</p>
              {business.accountName && <p className="text-slate-500 truncate">{business.accountName}</p>}
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(bankDetailsText);
                  showToast('Bank details copied!', 'success');
                } catch {
                  showToast('Could not copy bank details.', 'error');
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[10px] font-bold text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
          </div>
        )}

        {paymentMethod === 'Split' && (
          <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-200 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-sky-900">Split Breakdown</span>
              <span className={`font-bold tabular-nums ${splitRemaining > 0.5 ? 'text-red-600' : 'text-emerald-700'}`}>
                {splitRemaining > 0.5 ? `Left: ${formatNaira(splitRemaining)}` : 'Covered'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                min="0"
                value={splitCash}
                onChange={(e) => setSplitCash(e.target.value)}
                placeholder="Cash ₦"
                className="px-2 py-2 text-xs bg-white border border-sky-200 rounded-lg tabular-nums"
              />
              <input
                type="number"
                min="0"
                value={splitTransfer}
                onChange={(e) => setSplitTransfer(e.target.value)}
                placeholder="Transfer ₦"
                className="px-2 py-2 text-xs bg-white border border-sky-200 rounded-lg tabular-nums"
              />
              <input
                type="number"
                min="0"
                value={splitPos}
                onChange={(e) => setSplitPos(e.target.value)}
                placeholder="POS ₦"
                className="px-2 py-2 text-xs bg-white border border-sky-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
        )}

        {paymentMethod === 'Credit' && (
          <div className="p-3 rounded-xl bg-red-50/60 border border-red-200 space-y-2">
            <p className="text-[11px] font-bold text-red-800">Link to Customer Debtors Book</p>
            {customers.length > 0 && (
              <select
                value={customerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCustomerId(id);
                  const found = customers.find((c) => c.id === id);
                  if (found) {
                    setCustomerName(found.name);
                    setCustomerPhone(found.phone);
                  }
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-red-200 rounded-lg"
              >
                <option value="">+ New credit customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Owes {formatNaira(c.balanceOwed)})
                  </option>
                ))}
              </select>
            )}
            {!customerId && (
              <>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer Name *"
                  className="w-full px-2.5 py-2 text-xs bg-white border border-red-200 rounded-lg"
                />
                <input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="WhatsApp Phone (for reminders)"
                  className="w-full px-2.5 py-2 text-xs bg-white border border-red-200 rounded-lg"
                />
              </>
            )}
            <input
              type="number"
              min="0"
              max={cartTotal}
              value={depositPaid}
              onChange={(e) => setDepositPaid(e.target.value)}
              placeholder="Deposit paid now (₦, optional)"
              className="w-full px-2.5 py-2 text-xs bg-white border border-red-200 rounded-lg"
            />
            {(() => {
              const selected = customers.find((c) => c.id === customerId);
              const limit = Number(selected?.creditLimit || 0);
              if (!selected || limit <= 0) return null;
              const projected = selected.balanceOwed + Math.max(0, cartTotal - (Number(depositPaid || 0) || 0));
              if (projected <= limit) return null;
              return (
                <div className="px-2.5 py-2 rounded-lg bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Exceeds credit limit ({formatNaira(limit)}). New balance: {formatNaira(projected)}.
                  </span>
                </div>
              );
            })()}
          </div>
        )}

        {paymentMethod !== 'Credit' && (
          <div className="space-y-2">
            {customers.length > 0 && (
              <select
                value={customerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCustomerId(id);
                  const found = customers.find((c) => c.id === id);
                  if (found) {
                    setCustomerName(found.name);
                    setCustomerPhone(found.phone);
                  } else {
                    setCustomerName('');
                    setCustomerPhone('');
                  }
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="">Walk-in Customer (or select saved)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `• ${c.phone}` : ''}
                  </option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-2 gap-2">
              <input
                value={customerName}
                onChange={(e) => {
                  setCustomerId('');
                  setCustomerName(e.target.value);
                }}
                placeholder="Customer (optional)"
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="WhatsApp # (optional)"
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>Discount (₦)</span>
            {canPosPro ? (
              <input
                type="number"
                min="0"
                max={cartSubtotal}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="0"
                className="w-24 px-2 py-1 text-xs font-bold text-right border border-slate-200 rounded-lg tabular-nums"
              />
            ) : (
              <button
                type="button"
                onClick={() => onRequireUpgrade('pos_pro')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <Lock className="w-3 h-3 text-amber-600" />
                Business
              </button>
            )}
          </div>
          {appliedDiscount > 0 && (
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Subtotal</span>
              <span className="tabular-nums line-through">{formatNaira(cartSubtotal)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-base font-extrabold text-slate-900">
            <span>Total</span>
            <span className="tabular-nums">{formatNaira(cartTotal)}</span>
          </div>
        </div>

        <button
          type="button"
          disabled={!cart.length || checkingOut}
          onClick={handleCheckout}
          className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
        >
          {checkingOut ? 'Saving sale…' : 'Complete Sale'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handlePhotoLookup(f);
        }}
      />
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setView('pos')}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold ${view === 'pos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
        >
          New Sale (POS)
        </button>
        <button
          type="button"
          onClick={() => setView('history')}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold ${view === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
        >
          Sales History ({sales.length})
        </button>
      </div>

      {view === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {/* Phone-First Search + Photo Lookup + Camera Barcode Button */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search product or barcode..."
                  className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-slate-200 rounded-xl"
                />
              </div>
              <button
                type="button"
                disabled={photoSearching}
                onClick={() => {
                  if (!canPhotoLookup) {
                    onRequireUpgrade('photo_lookup');
                    return;
                  }
                  photoInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 shrink-0 disabled:opacity-50"
                title={canPhotoLookup ? 'Match product by photo' : 'Photo Lookup (Premium)'}
              >
                {canPhotoLookup ? <Camera className="w-5 h-5" /> : <Lock className="w-4 h-4 text-amber-600" />}
                <span className="hidden sm:inline">{photoSearching ? 'Matching…' : 'Photo'}</span>
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shrink-0"
              >
                <ScanBarcode className="w-5 h-5" />
                <span className="hidden sm:inline">Scan Barcode</span>
              </button>
            </div>

            {heldCarts.length > 0 && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 flex items-center gap-2 overflow-x-auto">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 shrink-0 px-1">
                  <PauseCircle className="w-3.5 h-3.5" />
                  Held ({heldCarts.length}):
                </span>
                {heldCarts.map((entry) => (
                  <div
                    key={entry.id}
                    className="inline-flex items-center gap-1.5 bg-white border border-amber-200 rounded-lg px-2.5 py-1.5 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => handleResumeCart(entry)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 hover:text-emerald-700"
                    >
                      <Play className="w-3 h-3 text-emerald-600" />
                      {entry.label} ({entry.cart.reduce((s, i) => s + i.quantity, 0)})
                    </button>
                    <button
                      type="button"
                      onClick={() => persistHeldCarts(heldCarts.filter((h) => h.id !== entry.id))}
                      className="text-slate-400 hover:text-red-600"
                      aria-label="Discard held cart"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {photoMatchedIds && (
              <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                <span className="font-semibold">Photo match filter active ({filteredProducts.length})</span>
                <button
                  type="button"
                  onClick={() => setPhotoMatchedIds(null)}
                  className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            )}

            {filteredProducts.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center text-xs text-slate-500">
                {products.length === 0 ? 'Add products first to start selling at the POS.' : 'No matching products found.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {filteredProducts.map((p) => {
                  const inCart = cart.find((l) => l.product.id === p.id)?.quantity || 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={p.quantity <= 0}
                      onClick={() => addToCart(p)}
                      className={`text-left bg-white border rounded-xl p-3 flex flex-col gap-2 active:scale-[0.98] transition-all ${
                        inCart > 0 ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200 hover:border-emerald-400'
                      } disabled:opacity-45`}
                    >
                      <div className="w-full aspect-square max-h-24 rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center relative">
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                        ) : (
                          <Package className="w-6 h-6 text-slate-300" />
                        )}
                        {inCart > 0 && (
                          <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                            {inCart}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-xs font-extrabold text-emerald-700 tabular-nums">{formatNaira(p.sellingPrice)}</span>
                          <span className="text-[10px] text-slate-500">{p.quantity} left</span>
                        </div>
                        {hasPackPricing(p) && (
                          <p className="text-[10px] font-semibold text-sky-700 mt-0.5 tabular-nums truncate">
                            {p.packName || 'Ctn'}: {formatNaira(Number(p.packPrice))}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop Cart Panel */}
          <div className="hidden lg:flex flex-col bg-white border border-slate-200 rounded-2xl p-4 h-[calc(100vh-12rem)] sticky top-20">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-bold text-slate-900">Cart ({cartCount})</h4>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={handleHoldCart}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold hover:bg-amber-100"
                >
                  {canPosPro ? <PauseCircle className="w-3.5 h-3.5" /> : <Lock className="w-3 h-3 text-amber-700" />}
                  Hold
                </button>
              )}
            </div>
            {CartPanel}
          </div>

          {/* Mobile Sticky Cart Bar */}
          {cartCount > 0 && (
            <div className="lg:hidden fixed bottom-16 inset-x-3 z-20">
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 text-white shadow-xl flex items-center justify-between text-sm font-bold"
              >
                <span className="inline-flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4" />
                  {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </span>
                <span className="tabular-nums">{formatNaira(cartTotal)} • Checkout</span>
              </button>
            </div>
          )}

          {/* Mobile Cart Sheet */}
          {mobileCartOpen && (
            <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/60 flex items-end">
              <div className="bg-white w-full max-h-[88vh] rounded-t-2xl p-4 flex flex-col">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
                  <h4 className="text-base font-bold text-slate-900">Checkout ({cartCount})</h4>
                  <div className="flex items-center gap-2">
                    {cart.length > 0 && (
                      <button
                        type="button"
                        onClick={handleHoldCart}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100"
                      >
                        {canPosPro ? <PauseCircle className="w-3.5 h-3.5" /> : <Lock className="w-3 h-3 text-amber-700" />}
                        Hold
                      </button>
                    )}
                    <button type="button" onClick={() => setMobileCartOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto">{CartPanel}</div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900">Sales History</h4>
            <select value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="all">All Payments</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="POS">POS</option>
              <option value="Split">Split</option>
              <option value="Credit">Credit</option>
              <option value="voided">Voided / Refunded</option>
            </select>
          </div>
          {filteredSales.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">No sales found.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredSales.map((s) => {
                const items = saleItems.filter((i) => i.saleId === s.id);
                const isVoided = s.status === 'voided';
                const waUrl = buildWhatsAppUrl(s.customerPhone || '', buildReceiptMessage(business, s, items));
                return (
                  <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Receipt className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-bold text-slate-900">{s.receiptNumber}</span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          s.paymentMethod === 'Credit'
                            ? 'bg-red-50 text-red-700'
                            : s.paymentMethod === 'Split'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}>
                          {s.paymentMethod}
                        </span>
                        {isVoided && (
                          <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-extrabold">
                            VOIDED
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {s.customerName} • {new Date(s.createdAt).toLocaleString('en-NG')}
                        {Number(s.discountAmount || 0) > 0 && ` • Disc: -${formatNaira(Number(s.discountAmount))}`}
                        {isVoided && s.voidReason && ` • ${s.voidReason}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right tabular-nums mr-1">
                        <p className={`text-sm font-bold ${isVoided ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                          {formatNaira(s.totalAmount)}
                        </p>
                        {!isVoided && s.balanceDue > 0 && (
                          <p className="text-[10px] text-red-600">Due: {formatNaira(s.balanceDue)}</p>
                        )}
                      </div>
                      {canWhatsappShare ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          title="Share receipt on WhatsApp"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRequireUpgrade('whatsapp_share')}
                          className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                          title="WhatsApp receipt sharing (Starter)"
                        >
                          <Lock className="w-4 h-4 text-amber-600" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onViewReceipt(s)}
                        className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                      >
                        Receipt
                      </button>
                      {!isVoided && (
                        <button
                          type="button"
                          onClick={() => (canVoidSale ? onVoidSale(s) : onRequireUpgrade('void_sale'))}
                          className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                          title={canVoidSale ? 'Refund / Void sale and restore stock' : 'Void sale (Business)'}
                        >
                          {canVoidSale ? <RotateCcw className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan Item to Add to Cart"
          onScan={handleBarcodeScan}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
