import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Landmark,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle
} from 'lucide-react';
import type { Business, PlanType, UpgradeRequest } from '../lib/types';
import {
  getEffectivePlan,
  getPlanDaysRemaining,
  isPlanExpired,
  isTrialEligible,
  OPAY_ACCOUNT,
  PLAN_LIST,
  PLAN_MAP,
  STARTER_TRIAL_DAYS
} from '../lib/plans';
import { loadMyUpgradeRequests, startStarterTrial, submitUpgradeRequest } from '../lib/store';
import { extractFirebaseErrorMessage } from '../lib/firebase';
import { buildWhatsAppUrl, formatNaira } from '../lib/whatsapp';
import { PlanComparisonTable } from './PlanComparisonTable';

export default function OpayBillingCard({
  business,
  preferredPlan,
  onStartTrial,
  showToast
}: {
  business: Business;
  preferredPlan?: Exclude<PlanType, 'free'>;
  onStartTrial?: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const effectivePlan = getEffectivePlan(business);
  const expired = isPlanExpired(business);
  const daysLeft = getPlanDaysRemaining(business);
  const trialEligible = isTrialEligible(business);

  const [selectedPlan, setSelectedPlan] = useState<Exclude<PlanType, 'free'>>(
    preferredPlan || (effectivePlan !== 'free' ? effectivePlan : 'starter')
  );
  const [copiedField, setCopiedField] = useState<'account' | 'all' | null>(null);
  const [senderName, setSenderName] = useState(business.ownerName || '');
  const [transferNote, setTransferNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);
  const [requests, setRequests] = useState<UpgradeRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<UpgradeRequest | null>(null);
  const [showMatrix, setShowMatrix] = useState(false);

  useEffect(() => {
    if (preferredPlan) {
      setSelectedPlan(preferredPlan);
    }
  }, [preferredPlan]);

  useEffect(() => {
    if (!senderName && business.ownerName) {
      setSenderName(business.ownerName);
    }
  }, [business.ownerName, senderName]);

  useEffect(() => {
    let cancelled = false;
    setLoadingRequests(true);
    loadMyUpgradeRequests(business.id)
      .then((rows) => {
        if (!cancelled) setRequests(rows);
      })
      .catch(() => {
        // Non-blocking: ignore initial list error if offline
      })
      .finally(() => {
        if (!cancelled) setLoadingRequests(false);
      });
    return () => {
      cancelled = true;
    };
  }, [business.id]);

  const activePlanInfo = PLAN_MAP[effectivePlan];
  const chosenPlan = PLAN_MAP[selectedPlan];

  const handleCopy = async (value: string, field: 'account' | 'all') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
      showToast(
        field === 'account' ? 'OPay account number copied!' : 'OPay payment details copied!',
        'success'
      );
    } catch {
      showToast('Could not copy automatically — please copy the account number manually.', 'error');
    }
  };

  const fullDetailsText = [
    `Bank: ${OPAY_ACCOUNT.bankName}`,
    `Account Number: ${OPAY_ACCOUNT.accountNumber}`,
    `Account Name: ${OPAY_ACCOUNT.accountName}`,
    `Plan: ${chosenPlan.name} (${formatNaira(chosenPlan.price)}/month)`
  ].join('\n');

  const proofMessage = [
    `Hello ${OPAY_ACCOUNT.accountName},`,
    '',
    `I have made a bank transfer for SM-STOCKS *${chosenPlan.name} Plan* (${formatNaira(chosenPlan.price)}/month).`,
    '',
    `Shop Name: ${business.name}`,
    `Owner Name: ${business.ownerName}`,
    `Sender Name: ${senderName || business.ownerName}`,
    `Google Email: ${business.ownerEmail}`,
    `Amount Sent: ${formatNaira(chosenPlan.price)}`,
    `Paid To: ${OPAY_ACCOUNT.bankName} — ${OPAY_ACCOUNT.accountNumber}`,
    transferNote.trim() ? `Transfer Ref/Note: ${transferNote.trim()}` : '',
    lastSubmitted ? `Request ID: ${lastSubmitted.id}` : '',
    '',
    'I am attaching my payment receipt screenshot here for confirmation and activation. Thank you!'
  ]
    .filter(Boolean)
    .join('\n');

  const whatsappProofUrl = buildWhatsAppUrl(OPAY_ACCOUNT.whatsappDisplay, proofMessage);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderName.trim()) {
      showToast('Enter the sender name shown on your OPay transfer.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitUpgradeRequest(business, {
        requestedPlan: selectedPlan,
        senderName: senderName.trim(),
        transferNote: transferNote.trim()
      });
      setLastSubmitted(created);
      setRequests((prev) => [created, ...prev]);
      setTransferNote('');
      showToast('Payment request submitted! Now tap "Send Screenshot on WhatsApp" below.', 'success');
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateTrial = async () => {
    setStartingTrial(true);
    try {
      if (onStartTrial) {
        await onStartTrial();
      } else {
        await startStarterTrial(business.id);
        showToast(`${STARTER_TRIAL_DAYS}-day Starter trial activated!`, 'success');
      }
    } catch (err) {
      showToast(extractFirebaseErrorMessage(err), 'error');
    } finally {
      setStartingTrial(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Plan &amp; OPay Transfer Billing</h3>
            <p className="text-xs text-slate-500">
              Start your free trial or upgrade by transferring to OPay and sending proof on WhatsApp.
            </p>
          </div>
        </div>
        <div className="text-right">
          <span className="inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200">
            Active: {activePlanInfo.name}
          </span>
          {effectivePlan !== 'free' && business.planExpiresAt && (
            <p className="text-[10px] text-slate-500 mt-1 tabular-nums">
              {daysLeft !== null ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left • ` : ''}
              Until{' '}
              {new Date(business.planExpiresAt).toLocaleDateString('en-NG', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
              })}
            </p>
          )}
        </div>
      </div>

      {trialEligible && (
        <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-extrabold">Try Starter Free for {STARTER_TRIAL_DAYS} Days</p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Unlock unlimited products, carton/piece pricing, expenses &amp; WhatsApp receipts immediately — no card or transfer needed.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={startingTrial}
            onClick={handleActivateTrial}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {startingTrial ? 'Activating Trial…' : `Start ${STARTER_TRIAL_DAYS}-Day Free Trial`}
          </button>
        </div>
      )}

      {expired && business.planExpiresAt && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Your {PLAN_MAP[business.plan].name} subscription expired on{' '}
              {new Date(business.planExpiresAt).toLocaleDateString('en-NG', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
              })}
              .
            </p>
            <p className="text-[11px] text-amber-800">
              Your shop is currently on the Free plan. Your data is completely safe — renew below anytime to unlock your features again.
            </p>
          </div>
        </div>
      )}

      {/* Choose Plan */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PLAN_LIST.map((p) => {
          const isCurrent = effectivePlan === p.id;
          const isSelected = p.id !== 'free' && selectedPlan === p.id;
          if (p.id === 'free') {
            return (
              <div
                key={p.id}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between gap-1.5"
              >
                <div>
                  <p className="text-xs font-bold text-slate-900">{p.name}</p>
                  <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">₦0</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{p.summary}</p>
                </div>
                <span className="text-[10px] font-bold text-slate-600 uppercase">
                  {isCurrent ? 'Active' : 'Base tier'}
                </span>
              </div>
            );
          }

          const paidId = p.id;
          return (
            <button
              key={paidId}
              type="button"
              onClick={() => setSelectedPlan(paidId)}
              className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                isSelected
                  ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div>
                <p className="text-xs font-bold text-slate-900">{p.name}</p>
                <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatNaira(p.price)}
                  <span className="text-[10px] font-medium text-slate-500">/mo</span>
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{p.summary}</p>
              </div>
              <span
                className={`text-[10px] font-bold uppercase ${
                  isSelected ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {isCurrent ? 'Current plan' : isSelected ? 'Selected' : 'Select'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <p className="text-[11px] text-slate-500">Compare every feature unlocked across plans</p>
        <button
          type="button"
          onClick={() => setShowMatrix((v) => !v)}
          className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
        >
          {showMatrix ? 'Hide Plan Comparison' : 'Compare All Plan Features →'}
        </button>
      </div>

      {showMatrix && (
        <PlanComparisonTable
          compact
          activePlan={effectivePlan}
          selectedPlan={selectedPlan}
          onSelectPlan={(plan) => {
            if (plan !== 'free') setSelectedPlan(plan);
          }}
        />
      )}

      {/* OPay Account Details Box */}
      <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-emerald-950">
              Step 1 — Transfer {formatNaira(chosenPlan.price)} for {chosenPlan.name} Plan (30 Days)
            </p>
            <p className="text-[11px] text-emerald-800">
              Pay directly into the official SM-STOCKS OPay account below:
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(fullDetailsText, 'all')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
          >
            {copiedField === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            Copy Details
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="bg-white border border-emerald-200 rounded-xl p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Bank</p>
            <p className="text-sm font-extrabold text-slate-900 mt-0.5">{OPAY_ACCOUNT.bankName}</p>
          </div>
          <div className="bg-white border border-emerald-200 rounded-xl p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Account Number
              </p>
              <p className="text-sm font-extrabold text-slate-900 tabular-nums tracking-wide mt-0.5">
                {OPAY_ACCOUNT.accountNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(OPAY_ACCOUNT.accountNumber, 'account')}
              className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 shrink-0"
              aria-label="Copy OPay account number"
              title="Copy account number"
            >
              {copiedField === 'account' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <div className="bg-white border border-emerald-200 rounded-xl p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Account Name
            </p>
            <p className="text-sm font-extrabold text-slate-900 mt-0.5">{OPAY_ACCOUNT.accountName}</p>
          </div>
        </div>

        {/* Step 2: Submit Upgrade Request */}
        <form onSubmit={handleSubmitRequest} className="pt-1 space-y-2.5 border-t border-emerald-200/80">
          <p className="text-xs font-bold text-emerald-950 pt-1">
            Step 2 — Log Your Transfer &amp; Send Screenshot to WhatsApp ({OPAY_ACCOUNT.whatsappDisplay})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Sender Account Name (on receipt) *"
              className="px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <input
              type="text"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="Transfer ref / bank / time (optional)"
              className="px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting Request…' : `Submit ${chosenPlan.name} Payment Request`}
            </button>
            <a
              href={whatsappProofUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-xs transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Send Proof on WhatsApp
            </a>
          </div>
          {lastSubmitted && (
            <div className="p-3 rounded-xl bg-white border border-emerald-300 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Request <strong>{lastSubmitted.id}</strong> logged for{' '}
                <strong>{PLAN_MAP[lastSubmitted.requestedPlan].name}</strong>. Send your screenshot on WhatsApp for fast activation.
              </span>
              <a
                href={whatsappProofUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Open WhatsApp
              </a>
            </div>
          )}
          <p className="text-[11px] text-emerald-900 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
            Once {OPAY_ACCOUNT.accountName} confirms your transfer, your shop upgrades automatically for 30 days.
          </p>
        </form>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600">
        {chosenPlan.features.map((feat) => (
          <li key={feat} className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            {feat}
          </li>
        ))}
      </ul>

      {/* Recent Payment Requests History */}
      {(loadingRequests || requests.length > 0) && (
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <p className="text-xs font-bold text-slate-900">Your Upgrade Requests</p>
          {loadingRequests && requests.length === 0 ? (
            <p className="text-[11px] text-slate-500">Checking request history…</p>
          ) : (
            <div className="space-y-2">
              {requests.slice(0, 5).map((req) => (
                <div
                  key={req.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {PLAN_MAP[req.requestedPlan].name} ({formatNaira(req.amountNaira)})
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(req.createdAt).toLocaleDateString('en-NG')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 truncate">
                      Sender: {req.senderName}
                      {req.transferNote ? ` • ${req.transferNote}` : ''}
                    </p>
                    {req.adminNote && (
                      <p className="text-[11px] text-slate-500 mt-0.5">Note: {req.adminNote}</p>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase ${
                      req.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : req.status === 'rejected'
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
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
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
