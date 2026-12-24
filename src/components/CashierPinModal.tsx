import React, { useState } from 'react';
import { Lock, Shield, UserCheck, Users, X } from 'lucide-react';
import { getEffectivePlan, maxCashiersForPlan, type FeatureGateKey } from '../lib/plans';
import { hashCashierPin, verifyOwnerPin } from '../lib/store';
import type { Business, CashierProfile } from '../lib/types';

export default function CashierPinModal({
  business,
  activeCashier,
  onSwitchToCashier,
  onSwitchToOwner,
  onGoToSettings,
  onRequireUpgrade,
  onClose
}: {
  business: Business;
  activeCashier: CashierProfile | null;
  onSwitchToCashier: (cashier: CashierProfile) => void;
  onSwitchToOwner: () => void;
  onGoToSettings: () => void;
  onRequireUpgrade?: (gate: FeatureGateKey) => void;
  onClose: () => void;
}) {
  const effectivePlan = getEffectivePlan(business);
  const maxCashiers = maxCashiersForPlan(effectivePlan);
  const activeCashiers = (business.cashiers || []).filter((c) => c.active);
  const [selectedTarget, setSelectedTarget] = useState<'owner' | CashierProfile | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSelectCashier = (cashier: CashierProfile) => {
    setSelectedTarget(cashier);
    setPin('');
    setError('');
  };

  const handleSelectOwner = () => {
    if (!business.privacyPinHash) {
      onSwitchToOwner();
      onClose();
      return;
    }
    setSelectedTarget('owner');
    setPin('');
    setError('');
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTarget) return;
    if (pin.length !== 4) {
      setError('Enter the 4-digit PIN.');
      return;
    }
    setChecking(true);
    setError('');
    try {
      if (selectedTarget === 'owner') {
        const ok = await verifyOwnerPin(business.id, pin, business.privacyPinHash || '');
        if (ok) {
          onSwitchToOwner();
          onClose();
        } else {
          setError('Incorrect Owner PIN.');
          setPin('');
        }
      } else {
        const candidate = await hashCashierPin(business.id, selectedTarget.id, pin);
        if (candidate === selectedTarget.pinHash) {
          onSwitchToCashier(selectedTarget);
          onClose();
        } else {
          setError(`Incorrect PIN for ${selectedTarget.name}.`);
          setPin('');
        }
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Counter Staff &amp; Owner Mode</h3>
              <p className="text-[11px] text-slate-500">
                Active: {activeCashier ? `Cashier (${activeCashier.name})` : `Owner (${business.ownerName})`}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {selectedTarget ? (
            <form onSubmit={handleVerify} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {selectedTarget === 'owner'
                        ? `Enter Owner PIN (${business.ownerName})`
                        : `Enter PIN for ${selectedTarget.name}`}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {selectedTarget === 'owner'
                        ? 'Restores full Owner access to profits, reports & settings'
                        : 'Locks profit margins & admin tabs while cashier sells at POS'}
                    </p>
                  </div>
                </div>
              </div>

              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                autoFocus
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full text-center tracking-[0.6em] text-2xl font-extrabold py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {error && <p className="text-xs text-red-600 font-semibold text-center">{error}</p>}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTarget(null);
                    setPin('');
                    setError('');
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={checking || pin.length !== 4}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {checking ? 'Verifying…' : 'Confirm Switch'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Owner Mode Card */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Shop Owner</p>
                <button
                  type="button"
                  disabled={!activeCashier}
                  onClick={handleSelectOwner}
                  className={`w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    !activeCashier
                      ? 'border-emerald-500 bg-emerald-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{business.ownerName}</p>
                      <p className="text-[11px] text-slate-500">
                        Full shop control • {business.privacyPinHash ? 'Owner PIN required to unlock' : 'No Owner PIN set'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                    {!activeCashier ? 'Active' : 'Unlock →'}
                  </span>
                </button>
              </div>

              {/* Cashiers List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Cashier Profiles ({activeCashiers.length}/{maxCashiers})
                  </p>
                  {!activeCashier && maxCashiers > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToSettings();
                      }}
                      className="text-[11px] font-bold text-emerald-700 hover:underline"
                    >
                      Manage in Settings
                    </button>
                  )}
                </div>

                {activeCashiers.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      {maxCashiers === 0 ? 'Cashier PINs require Starter or higher' : 'No cashier PINs added yet'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {maxCashiers === 0
                        ? 'Upgrade to Starter (2 cashiers) or Business (10 cashiers) so staff can ring up sales without seeing profits or settings.'
                        : 'Create 4-digit PIN profiles for counter staff so they can sell on POS and collect debts without seeing cost prices or profit totals.'}
                    </p>
                    {!activeCashier && maxCashiers === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequireUpgrade?.('cashier_pins');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Unlock Cashier PINs
                      </button>
                    )}
                    {!activeCashier && maxCashiers > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onGoToSettings();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                      >
                        Add Cashiers in Settings
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {activeCashiers.map((c) => {
                      const isCurrent = activeCashier?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={isCurrent}
                          onClick={() => handleSelectCashier(c)}
                          className={`w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
                            isCurrent
                              ? 'border-emerald-500 bg-emerald-50/70'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                              <UserCheck className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                              <p className="text-[11px] text-slate-500">POS Checkout, Products View &amp; Debtors</p>
                            </div>
                          </div>
                          <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                            {isCurrent ? 'Active' : 'Sign In →'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeCashiers.length > 0 && !business.privacyPinHash && !activeCashier && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  Tip: Set a 4-digit Owner Privacy PIN in Settings before handing the counter phone to staff so cashiers cannot switch back to Owner Mode without your PIN.
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
