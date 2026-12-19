import React, { useState } from 'react';
import { Lock, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { hashPrivacyPin } from '../lib/store';
import type { Sale } from '../lib/types';
import { formatNaira } from '../lib/whatsapp';

export function PinUnlockGate({
  title = 'Protected by Owner PIN',
  description = 'Enter your 4-digit PIN to view costs, profits, and shop settings.',
  businessId,
  pinHash,
  onUnlocked
}: {
  title?: string;
  description?: string;
  businessId: string;
  pinHash: string;
  onUnlocked: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4) {
      setError('Enter your 4-digit PIN.');
      return;
    }
    setChecking(true);
    setError('');
    try {
      const candidate = await hashPrivacyPin(businessId, pin);
      if (candidate === pinHash) {
        setPin('');
        onUnlocked();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-sm mx-auto text-center space-y-4 my-6">
      <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto">
        <Lock className="w-6 h-6" />
      </div>
      <div>
        <h3 className="text-base font-bold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500 mt-1">{description}</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="••••"
          className="w-full text-center tracking-[0.6em] text-xl font-extrabold py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}
        <button
          type="submit"
          disabled={checking || pin.length !== 4}
          className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
        >
          {checking ? 'Checking…' : 'Unlock View'}
        </button>
      </form>
    </div>
  );
}

export function PinPromptModal({
  businessId,
  pinHash,
  onUnlocked,
  onClose
}: {
  businessId: string;
  pinHash: string;
  onUnlocked: () => void;
  onClose: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError('');
    try {
      const candidate = await hashPrivacyPin(businessId, pin);
      if (candidate === pinHash) {
        onUnlocked();
        onClose();
      } else {
        setError('Incorrect PIN. Try again.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xs w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">Enter Owner PIN</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-500">Unlocks cost prices, profits, reports, and settings for this session.</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
            className="w-full text-center tracking-[0.6em] text-xl font-extrabold py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          {error && <p className="text-xs text-red-600 font-semibold text-center">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking || pin.length !== 4}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
            >
              {checking ? 'Checking…' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const VOID_REASONS = [
  'Customer return',
  'Wrong item entered',
  'Duplicate sale',
  'Payment not received'
];

export function VoidSaleModal({
  sale,
  onConfirm,
  onClose
}: {
  sale: Sale;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState(VOID_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [busy, setBusy] = useState(false);

  const finalReason = customReason.trim() || reason;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm(finalReason);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Refund / Void Sale</h3>
              <p className="text-[11px] text-slate-500">
                {sale.receiptNumber} • {formatNaira(sale.totalAmount)}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            This will mark receipt <strong>{sale.receiptNumber}</strong> as <strong>VOIDED</strong>, automatically{' '}
            <strong>restore sold items back into stock</strong>, and remove it from your revenue and profit totals.
            {sale.balanceDue > 0 && sale.customerId && (
              <> The unpaid debt balance of <strong>{formatNaira(sale.balanceDue)}</strong> will also be deducted from {sale.customerName}&apos;s debtor account.</>
            )}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Reason for void / refund</label>
            <div className="grid grid-cols-2 gap-1.5 mb-2.5">
              {VOID_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setReason(r);
                    setCustomReason('');
                  }}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-semibold border text-left ${
                    reason === r && !customReason
                      ? 'bg-red-50 border-red-500 text-red-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Or type another reason (optional)"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirm}
              className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {busy ? 'Voiding…' : 'Confirm Refund / Void'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
