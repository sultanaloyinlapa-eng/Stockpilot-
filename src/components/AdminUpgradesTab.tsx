import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  XCircle
} from 'lucide-react';
import type { Business, PlanType, UpgradeRequest } from '../lib/types';
import {
  adminLoadAllBusinesses,
  adminLoadAllUpgradeRequests,
  adminRejectUpgradeRequest,
  adminSetBusinessPlan
} from '../lib/store';
import { getEffectivePlan, getPlanDaysRemaining, isPlanExpired, PLAN_MAP } from '../lib/plans';
import { extractFirebaseErrorMessage } from '../lib/firebase';
import { formatNaira } from '../lib/whatsapp';

export default function AdminUpgradesTab({
  currentBusiness,
  onCurrentBusinessUpdated,
  onPendingCountChange,
  showToast
}: {
  currentBusiness: Business;
  onCurrentBusinessUpdated: (next: Business) => void;
  onPendingCountChange?: (count: number) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [requests, setRequests] = useState<UpgradeRequest[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reqFilter, setReqFilter] = useState<'pending' | 'all'>('pending');
  const [shopSearch, setShopSearch] = useState('');
  const [notesByReq, setNotesByReq] = useState<Record<string, string>>({});
  const [durationDays, setDurationDays] = useState<7 | 30 | 90>(30);

  const onPendingCountRef = React.useRef(onPendingCountChange);
  onPendingCountRef.current = onPendingCountChange;
  const showToastRef = React.useRef(showToast);
  showToastRef.current = showToast;

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, bizList] = await Promise.all([
        adminLoadAllUpgradeRequests(),
        adminLoadAllBusinesses()
      ]);
      setRequests(reqs);
      setBusinesses(bizList);
      onPendingCountRef.current?.(reqs.filter((r) => r.status === 'pending').length);
    } catch (err) {
      showToastRef.current(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests]
  );

  const visibleRequests = useMemo(() => {
    if (reqFilter === 'all') return requests;
    return requests.filter((r) => r.status === 'pending');
  }, [requests, reqFilter]);

  const filteredBusinesses = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.ownerName.toLowerCase().includes(q) ||
        b.ownerEmail.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
    );
  }, [businesses, shopSearch]);

  const handleApproveRequest = async (req: UpgradeRequest) => {
    setBusyId(req.id);
    try {
      const targetBiz = businesses.find((b) => b.id === req.businessId);
      const result = await adminSetBusinessPlan({
        businessId: req.businessId,
        plan: req.requestedPlan,
        durationDays: 30,
        currentExpiresAt:
          targetBiz?.plan === req.requestedPlan ? targetBiz.planExpiresAt : undefined,
        requestId: req.id,
        adminNote: notesByReq[req.id]?.trim() || `OPay verified — ${PLAN_MAP[req.requestedPlan].name} activated (30 days)`
      });
      if (req.businessId === currentBusiness.id) {
        onCurrentBusinessUpdated({
          ...currentBusiness,
          plan: result.plan,
          planExpiresAt: result.planExpiresAt
        });
      }
      showToast(`Activated ${PLAN_MAP[req.requestedPlan].name} for ${req.shopName}!`, 'success');
      await loadAdminData();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRequest = async (req: UpgradeRequest) => {
    setBusyId(req.id);
    try {
      await adminRejectUpgradeRequest(
        req.id,
        notesByReq[req.id]?.trim() || 'Transfer not yet confirmed. Please resend receipt screenshot on WhatsApp 09169492412.'
      );
      showToast(`Rejected request for ${req.shopName}`, 'success');
      await loadAdminData();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetShopPlan = async (
    biz: Business,
    plan: PlanType,
    overrideDays?: number,
    markTrialUsed?: boolean
  ) => {
    const days = overrideDays ?? durationDays;
    setBusyId(`${biz.id}:${plan}:${days}`);
    try {
      const result = await adminSetBusinessPlan({
        businessId: biz.id,
        plan,
        durationDays: days,
        currentExpiresAt: biz.plan === plan ? biz.planExpiresAt : undefined,
        setTrialUsed: markTrialUsed
      });
      if (biz.id === currentBusiness.id) {
        onCurrentBusinessUpdated({
          ...currentBusiness,
          plan: result.plan,
          planExpiresAt: result.planExpiresAt,
          trialUsed: markTrialUsed !== undefined ? markTrialUsed : currentBusiness.trialUsed
        });
      }
      showToast(
        plan === 'free'
          ? `${biz.name} moved to Free plan`
          : `${biz.name} set to ${PLAN_MAP[plan].name} (+${days}d)`,
        'success'
      );
      await loadAdminData();
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Admin Subscription Upgrades</h3>
            <p className="text-xs text-slate-500">
              Verify OPay transfer requests and manage 30-day shop plan activations
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAdminData()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Pending Requests</p>
          <p className="text-2xl font-bold text-amber-600 tabular-nums mt-1">{pendingCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Requests</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{requests.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registered Shops</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{businesses.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active Paid Shops</p>
          <p className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">
            {businesses.filter((b) => getEffectivePlan(b) !== 'free').length}
          </p>
        </div>
      </div>

      {/* Section 1: OPay Upgrade Requests */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">OPay Payment Requests</h4>
            <p className="text-[11px] text-slate-500">
              Match the sender name &amp; amount against your WhatsApp / OPay alerts, then activate.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setReqFilter('pending')}
              className={`px-3 py-1 rounded-lg text-xs font-bold ${
                reqFilter === 'pending' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setReqFilter('all')}
              className={`px-3 py-1 rounded-lg text-xs font-bold ${
                reqFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All ({requests.length})
            </button>
          </div>
        </div>

        {loading && requests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading upgrade requests…</div>
        ) : visibleRequests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {reqFilter === 'pending'
              ? 'No pending OPay payment requests right now.'
              : 'No upgrade requests submitted yet.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleRequests.map((req) => (
              <div key={req.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{req.shopName}</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-extrabold uppercase">
                        {PLAN_MAP[req.requestedPlan].name} • {formatNaira(req.amountNaira)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          req.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : req.status === 'rejected'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {req.status === 'approved' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : req.status === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Owner: <strong>{req.ownerName}</strong> ({req.ownerEmail})
                    </p>
                    <p className="text-xs text-slate-700">
                      OPay Sender: <strong>{req.senderName}</strong>
                      {req.transferNote ? ` • Ref/Note: ${req.transferNote}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Submitted {new Date(req.createdAt).toLocaleString('en-NG')} • ID: {req.id}
                    </p>
                    {req.adminNote && req.status !== 'pending' && (
                      <p className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 w-fit">
                        Admin note: {req.adminNote}
                      </p>
                    )}
                  </div>
                </div>

                {req.status === 'pending' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={notesByReq[req.id] || ''}
                      onChange={(e) =>
                        setNotesByReq((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Optional admin note (e.g. Verified OPay alert)"
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl"
                    />
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleApproveRequest(req)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {busyId === req.id ? 'Activating…' : 'Approve & Activate 30 Days'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleRejectRequest(req)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Direct Shop Plan Control */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">All Shop Workspaces ({businesses.length})</h4>
            <p className="text-[11px] text-slate-500">
              Search any user by email or shop name to activate, extend, grant a 7-day trial, or downgrade.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDurationDays(d)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    durationDays === d ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  +{d}d
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                placeholder="Search email, owner, or shop..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl"
              />
            </div>
          </div>
        </div>

        {filteredBusinesses.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No matching shop workspaces found.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredBusinesses.map((biz) => {
              const eff = getEffectivePlan(biz);
              const exp = isPlanExpired(biz);
              const daysLeft = getPlanDaysRemaining(biz);
              const trialKey = `${biz.id}:starter:7`;
              return (
                <div
                  key={biz.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-sm font-bold text-slate-900 truncate">{biz.name}</span>
                      {biz.id === currentBusiness.id && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                          Your Shop
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          eff !== 'free'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {PLAN_MAP[eff].name}
                      </span>
                      {biz.trialUsed && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                          Trial Used
                        </span>
                      )}
                      {exp && (
                        <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 text-[10px] font-bold">
                          Expired
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 truncate">
                      {biz.ownerName} • {biz.ownerEmail}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {biz.plan !== 'free' && biz.planExpiresAt
                        ? `Plan expires: ${new Date(biz.planExpiresAt).toLocaleDateString('en-NG', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric'
                          })}${daysLeft !== null ? ` (${daysLeft}d left)` : ''}`
                        : 'Free tier'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {eff === 'free' && (
                      <button
                        type="button"
                        disabled={busyId === trialKey}
                        onClick={() => handleSetShopPlan(biz, 'starter', 7, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-900 bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3 text-emerald-400" />
                        {busyId === trialKey ? 'Saving…' : '7d Trial'}
                      </button>
                    )}
                    {(['free', 'starter', 'business', 'premium'] as PlanType[]).map((tier) => {
                      const isThis = eff === tier;
                      const key = `${biz.id}:${tier}:${durationDays}`;
                      return (
                        <button
                          key={tier}
                          type="button"
                          disabled={busyId === key}
                          onClick={() => handleSetShopPlan(biz, tier)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                            isThis
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          } disabled:opacity-50`}
                        >
                          {tier !== 'free' && <Crown className="w-3 h-3" />}
                          {busyId === key
                            ? 'Saving…'
                            : tier === 'free'
                            ? 'Free'
                            : `${PLAN_MAP[tier].name} +${durationDays}d`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
