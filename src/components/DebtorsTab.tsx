import React, { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  MessageCircle,
  Banknote,
  Phone,
  MapPin,
  X,
  CheckCircle2,
  Clock,
  Receipt,
  Pencil,
  Trash2,
  Users,
  Lock,
  Download,
  FileText
} from 'lucide-react';
import type { Business, Customer, CustomerPayment, RepaymentMethod, Sale } from '../lib/types';
import { getEffectivePlan, hasPlanAccess, type FeatureGateKey } from '../lib/plans';
import { deleteCustomer, recordCustomerRepayment, saveCustomer } from '../lib/store';
import {
  buildCustomerStatementMessage,
  buildDebtReminderMessage,
  buildPaymentReceivedMessage,
  buildWhatsAppUrl,
  formatNaira,
  toLocalDateKey,
  toLocalMonthKey
} from '../lib/whatsapp';
import { extractFirebaseErrorMessage } from '../lib/firebase';

interface DebtorsTabProps {
  business: Business;
  customers: Customer[];
  customerPayments: CustomerPayment[];
  sales: Sale[];
  activeCashier?: { id: string; name: string } | null;
  onDataChanged: () => Promise<void>;
  onViewReceipt: (sale: Sale) => void;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  showToast: (message: string, type?: 'success' | 'error') => void;
  onConfirmDelete: (title: string, message: string, onConfirm: () => Promise<void>) => void;
}

export default function DebtorsTab({
  business,
  customers,
  customerPayments,
  sales,
  activeCashier = null,
  onDataChanged,
  onViewReceipt,
  onRequireUpgrade,
  showToast,
  onConfirmDelete
}: DebtorsTabProps) {
  const effectivePlan = getEffectivePlan(business);
  const canWhatsappShare = hasPlanAccess(effectivePlan, 'starter');
  const canCreditLimits = hasPlanAccess(effectivePlan, 'starter');
  const canExportCsv = hasPlanAccess(effectivePlan, 'business');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'owing' | 'cleared'>('all');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [repayingCustomer, setRepayingCustomer] = useState<Customer | null>(null);
  const [lastPaymentShareUrl, setLastPaymentShareUrl] = useState<{
    name: string;
    url: string;
  } | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const stats = useMemo(() => {
    const totalOwed = customers.reduce((sum, c) => sum + c.balanceOwed, 0);
    const activeDebtors = customers.filter((c) => c.balanceOwed > 0).length;
    const thisMonthKey = toLocalMonthKey();
    const collectedThisMonth = customerPayments
      .filter((p) => toLocalMonthKey(p.paymentDate || p.createdAt) === thisMonthKey)
      .reduce((sum, p) => sum + p.amount, 0);
    return { totalOwed, activeDebtors, collectedThisMonth };
  }, [customers, customerPayments]);

  const handleExportDebtorsCsv = () => {
    if (!canExportCsv) {
      onRequireUpgrade?.('reports');
      return;
    }
    const headers = ['Name', 'Phone', 'Address', 'Total Credit', 'Total Paid', 'Balance Owed', 'Credit Limit'];
    const rows = filteredCustomers.map((c) => [
      c.name,
      c.phone || '',
      c.address || '',
      String(c.totalCredit),
      String(c.totalPaid),
      String(c.balanceOwed),
      String(c.creditLimit || 0)
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${business.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_debtors_${toLocalDateKey()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Debtors CSV exported', 'success');
  };

  const filteredCustomers = useMemo(() => {
    return customers
      .filter((c) => {
        if (filter === 'owing' && c.balanceOwed <= 0) return false;
        if (filter === 'cleared' && c.balanceOwed > 0) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.balanceOwed - a.balanceOwed);
  }, [customers, filter, search]);

  const customerHistory = useMemo(() => {
    if (!selectedCustomer) return { allSales: [], payments: [], totalSpent: 0 };
    const allSales = sales.filter(
      (s) => s.customerId === selectedCustomer.id && s.status !== 'voided'
    );
    const totalSpent = allSales.reduce((sum, s) => sum + s.totalAmount, 0);
    const payments = customerPayments.filter((p) => p.customerId === selectedCustomer.id);
    return { allSales, payments, totalSpent };
  }, [selectedCustomer, sales, customerPayments]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Customers &amp; Debtors Book</h3>
          <p className="text-xs text-slate-500">
            Track regular buyers, credit limits, purchase history, repayments, and WhatsApp reminders
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportDebtorsCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            {canExportCsv ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-slate-500" />}
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setShowFormModal(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.98] transition-all"
          >
            <UserPlus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Share Payment Confirmation Banner */}
      {lastPaymentShareUrl && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <p className="text-sm text-emerald-900">
              Payment saved for <strong>{lastPaymentShareUrl.name}</strong>. Send them a confirmation on WhatsApp?
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canWhatsappShare ? (
              <a
                href={lastPaymentShareUrl.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <MessageCircle className="w-4 h-4" />
                Send Confirmation
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onRequireUpgrade?.('whatsapp_share')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                <Lock className="w-3.5 h-3.5" />
                WhatsApp (Starter)
              </button>
            )}
            <button
              type="button"
              onClick={() => setLastPaymentShareUrl(null)}
              className="p-2 text-emerald-700 hover:bg-emerald-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Owed to Shop</p>
          <p className="text-2xl font-bold text-red-600 tabular-nums mt-1">{formatNaira(stats.totalOwed)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active Debtors</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{stats.activeDebtors}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Collected This Month</p>
          <p className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">
            {formatNaira(stats.collectedThisMonth)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name or phone number..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
          {[
            { id: 'all', label: 'All' },
            { id: 'owing', label: 'Owing' },
            { id: 'cleared', label: 'Regular / Cleared' }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id as 'all' | 'owing' | 'cleared')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                filter === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State or List */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">
              {customers.length === 0 ? 'No credit customers yet' : 'No matching customers found'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Whenever you record a Credit sale in the POS, or manually add a debtor with an opening balance, they appear right here.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredCustomers.map((customer) => {
            const reminderUrl = buildWhatsAppUrl(
              customer.phone,
              buildDebtReminderMessage(business, customer)
            );
            const isOwing = customer.balanceOwed > 0;
            return (
              <div
                key={customer.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3.5 hover:border-slate-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerId(customer.id)}
                    className="text-left flex-1 min-w-0"
                  >
                    <h4 className="text-sm font-bold text-slate-900 truncate">{customer.name}</h4>
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                      {customer.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {customer.phone}
                        </span>
                      )}
                      {customer.address && (
                        <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                          <MapPin className="w-3 h-3 shrink-0" />
                          {customer.address}
                        </span>
                      )}
                    </div>
                  </button>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] font-medium text-slate-500">Balance Owed</p>
                    <p className={`text-lg font-bold tabular-nums ${isOwing ? 'text-red-600' : 'text-emerald-600'}`}>
                      {formatNaira(customer.balanceOwed)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span>Credit: {formatNaira(customer.totalCredit)}</span>
                  <span>Paid: {formatNaira(customer.totalPaid)}</span>
                  {Number(customer.creditLimit || 0) > 0 && (
                    <span
                      className={`font-bold ${
                        customer.balanceOwed > Number(customer.creditLimit)
                          ? 'text-red-600'
                          : customer.balanceOwed >= Number(customer.creditLimit) * 0.8
                          ? 'text-amber-600'
                          : 'text-slate-600'
                      }`}
                    >
                      Limit: {formatNaira(Number(customer.creditLimit))}
                      {customer.balanceOwed > Number(customer.creditLimit) ? ' (Over!)' : ''}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isOwing && (
                    <button
                      type="button"
                      onClick={() => setRepayingCustomer(customer)}
                      className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      Record Payment
                    </button>
                  )}
                  {isOwing && (
                    canWhatsappShare ? (
                      <a
                        href={reminderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp Remind
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequireUpgrade?.('whatsapp_share')}
                        className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Remind (Starter)
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerId(customer.id)}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  >
                    History
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Customer Detail Drawer */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full overflow-y-auto shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <div>
                <h4 className="text-base font-bold text-slate-900">{selectedCustomer.name}</h4>
                <p className="text-xs text-slate-500">{selectedCustomer.phone || 'No phone number added'}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(selectedCustomer);
                    setShowFormModal(true);
                  }}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Edit customer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onConfirmDelete(
                      'Delete Customer Record',
                      `Remove ${selectedCustomer.name} from your debtors book? Historical sales remain saved.`,
                      async () => {
                        await deleteCustomer(business.id, selectedCustomer.id);
                        setSelectedCustomerId(null);
                        await onDataChanged();
                        showToast('Customer deleted', 'success');
                      }
                    )
                  }
                  className="p-2 rounded-lg text-red-500 hover:bg-red-50"
                  aria-label="Delete customer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  className="p-2 rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5 flex-1">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div>
                  <p className="text-[11px] text-slate-500">Total Spent</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatNaira(customerHistory.totalSpent)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Total Credit</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatNaira(selectedCustomer.totalCredit)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Total Paid</p>
                  <p className="text-sm font-bold text-emerald-600 tabular-nums mt-0.5">
                    {formatNaira(selectedCustomer.totalPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Balance</p>
                  <p
                    className={`text-sm font-bold tabular-nums mt-0.5 ${
                      selectedCustomer.balanceOwed > 0 ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {formatNaira(selectedCustomer.balanceOwed)}
                  </p>
                </div>
              </div>
              {Number(selectedCustomer.creditLimit || 0) > 0 && (
                <div
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between ${
                    selectedCustomer.balanceOwed > Number(selectedCustomer.creditLimit)
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-sky-50 text-sky-800 border border-sky-200'
                  }`}
                >
                  <span>Credit Limit</span>
                  <span className="tabular-nums">
                    {formatNaira(selectedCustomer.balanceOwed)} / {formatNaira(Number(selectedCustomer.creditLimit))}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {selectedCustomer.balanceOwed > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setRepayingCustomer(selectedCustomer)}
                      className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                    >
                      <Banknote className="w-4 h-4" />
                      Record Repayment
                    </button>
                    {canWhatsappShare ? (
                      <a
                        href={buildWhatsAppUrl(
                          selectedCustomer.phone,
                          buildDebtReminderMessage(business, selectedCustomer)
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Remind
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequireUpgrade?.('whatsapp_share')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-sm font-semibold hover:bg-slate-100"
                      >
                        <Lock className="w-4 h-4" />
                        Remind
                      </button>
                    )}
                  </>
                )}
                {canWhatsappShare ? (
                  <a
                    href={buildWhatsAppUrl(
                      selectedCustomer.phone,
                      buildCustomerStatementMessage(
                        business,
                        selectedCustomer,
                        customerHistory.allSales,
                        customerHistory.payments
                      )
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-600" />
                    Send Full Account Statement on WhatsApp
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequireUpgrade?.('whatsapp_share')}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Send Account Statement on WhatsApp (Starter)
                  </button>
                )}
              </div>

              {/* Repayments History */}
              <div>
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Repayment History ({customerHistory.payments.length})
                </h5>
                {customerHistory.payments.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3">No repayments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {customerHistory.payments.map((pay) => (
                      <div
                        key={pay.id}
                        className="flex items-center justify-between p-3 bg-white border border-slate-200 rounded-xl"
                      >
                        <div>
                          <p className="text-sm font-semibold text-emerald-700 tabular-nums">
                            +{formatNaira(pay.amount)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {pay.paymentMethod} • {pay.paymentDate}
                            {pay.cashierName ? ` • By ${pay.cashierName}` : ''}
                          </p>
                          {pay.note && <p className="text-[11px] text-slate-400 mt-0.5">{pay.note}</p>}
                        </div>
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* All Purchases / Sales History */}
              <div>
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Purchase History ({customerHistory.allSales.length})
                </h5>
                {customerHistory.allSales.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3">
                    No POS receipts linked to this customer yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {customerHistory.allSales.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onViewReceipt(s)}
                        className="w-full text-left flex items-center justify-between p-3 bg-white border border-slate-200 rounded-xl hover:border-emerald-300 transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <Receipt className="w-4 h-4 text-slate-400" />
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {s.receiptNumber} <span className="font-normal text-slate-500">• {s.paymentMethod}</span>
                            </p>
                            <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {new Date(s.createdAt).toLocaleDateString('en-NG')}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900 tabular-nums">{formatNaira(s.totalAmount)}</p>
                          {s.balanceDue > 0 && (
                            <p className="text-[11px] text-red-600 tabular-nums">
                              Due: {formatNaira(s.balanceDue)}
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Customer Modal */}
      {showFormModal && (
        <CustomerFormModal
          businessId={business.id}
          customer={editingCustomer}
          canCreditLimits={canCreditLimits}
          onRequireUpgrade={onRequireUpgrade}
          onClose={() => setShowFormModal(false)}
          onSaved={async () => {
            setShowFormModal(false);
            await onDataChanged();
            showToast(editingCustomer ? 'Customer updated' : 'Customer added', 'success');
          }}
          showToast={showToast}
        />
      )}

      {/* Record Repayment Modal */}
      {repayingCustomer && (
        <RepaymentModal
          business={business}
          customer={repayingCustomer}
          activeCashier={activeCashier}
          onClose={() => setRepayingCustomer(null)}
          onSaved={async (amountPaid, method, newBalance) => {
            const shareMsg = buildPaymentReceivedMessage(
              business,
              repayingCustomer,
              amountPaid,
              method,
              newBalance
            );
            setLastPaymentShareUrl({
              name: repayingCustomer.name,
              url: buildWhatsAppUrl(repayingCustomer.phone, shareMsg)
            });
            setRepayingCustomer(null);
            await onDataChanged();
            showToast(`Recorded ${formatNaira(amountPaid)} repayment`, 'success');
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}

function CustomerFormModal({
  businessId,
  customer,
  canCreditLimits = true,
  onRequireUpgrade,
  onClose,
  onSaved,
  showToast
}: {
  businessId: string;
  customer: Customer | null;
  canCreditLimits?: boolean;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [name, setName] = useState(customer?.name || '');
  const [phone, setPhone] = useState(customer?.phone || '');
  const [address, setAddress] = useState(customer?.address || '');
  const [creditLimit, setCreditLimit] = useState(
    customer?.creditLimit && customer.creditLimit > 0 ? String(customer.creditLimit) : ''
  );
  const [openingBalance, setOpeningBalance] = useState('');
  const [notes, setNotes] = useState(customer?.notes || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveCustomer(businessId, {
        id: customer?.id,
        name,
        phone,
        address,
        notes,
        creditLimit: Number(creditLimit || 0),
        openingBalance: customer ? undefined : Number(openingBalance || 0)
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
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h4 className="text-base font-bold text-slate-900">
            {customer ? 'Edit Customer' : 'Add Customer / Debtor'}
          </h4>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mama Chinedu"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp / Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 0803 123 4567"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          {!customer && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Opening Balance Owed (₦, optional)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          )}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Credit Limit (₦, optional)
              </label>
              {!canCreditLimits && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-extrabold uppercase">
                  Starter
                </span>
              )}
            </div>
            {canCreditLimits ? (
              <input
                type="number"
                min="0"
                step="any"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="e.g. 50000 (0 = no limit)"
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            ) : (
              <button
                type="button"
                onClick={() => onRequireUpgrade?.('credit_limits')}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-between hover:bg-slate-100"
              >
                <span>Set credit limits &amp; over-limit warnings</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                  <Lock className="w-3.5 h-3.5" />
                  Unlock
                </span>
              </button>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Address / Shop Location</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Note</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional reminder note"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : customer ? 'Save Changes' : 'Save Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RepaymentModal({
  business,
  customer,
  activeCashier,
  onClose,
  onSaved,
  showToast
}: {
  business: Business;
  customer: Customer;
  activeCashier?: { id: string; name: string } | null;
  onClose: () => void;
  onSaved: (amountPaid: number, method: RepaymentMethod, newBalance: number) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [amount, setAmount] = useState(String(customer.balanceOwed));
  const [method, setMethod] = useState<RepaymentMethod>('Cash');
  const [date, setDate] = useState(toLocalDateKey());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const numericAmount = Number(amount || 0);
  const previewRemaining = Math.max(0, customer.balanceOwed - (Number.isFinite(numericAmount) ? numericAmount : 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showToast('Enter a payment amount greater than ₦0.', 'error');
      return;
    }
    setSaving(true);
    try {
      const newBalance = await recordCustomerRepayment(business.id, {
        customer,
        amount: numericAmount,
        paymentMethod: method,
        paymentDate: date,
        note,
        cashier: activeCashier
      });
      await onSaved(numericAmount, method, newBalance);
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h4 className="text-base font-bold text-slate-900">Record Repayment</h4>
            <p className="text-xs text-slate-500">
              {customer.name} • Owes {formatNaira(customer.balanceOwed)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Amount Paid (₦) *</label>
              <button
                type="button"
                onClick={() => setAmount(String(customer.balanceOwed))}
                className="text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                Pay full balance
              </button>
            </div>
            <input
              type="number"
              min="1"
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2.5 text-base font-bold tabular-nums border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              Remaining balance after payment:{' '}
              <strong className={previewRemaining === 0 ? 'text-emerald-600' : 'text-red-600'}>
                {formatNaira(previewRemaining)}
              </strong>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as RepaymentMethod)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="POS">POS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Note (optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Partial transfer via OPay"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Recording…' : 'Save Repayment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
