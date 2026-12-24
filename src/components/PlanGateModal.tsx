import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Crown, Lock, Sparkles, X } from 'lucide-react';
import {
  FEATURE_GATES,
  PLAN_MAP,
  STARTER_TRIAL_DAYS,
  type FeatureGateKey
} from '../lib/plans';
import type { PlanType } from '../lib/types';
import { formatNaira } from '../lib/whatsapp';

export function UpgradePromptModal({
  gateKey,
  currentPlan,
  trialEligible = false,
  onStartTrial,
  onUpgrade,
  onClose
}: {
  gateKey: FeatureGateKey;
  currentPlan: PlanType;
  trialEligible?: boolean;
  onStartTrial?: () => Promise<void>;
  onUpgrade: (requiredPlan: Exclude<PlanType, 'free'>) => void;
  onClose: () => void;
}) {
  const [startingTrial, setStartingTrial] = useState(false);
  const gate = FEATURE_GATES[gateKey];
  const reqPlan = PLAN_MAP[gate.requiredPlan];
  const curPlan = PLAN_MAP[currentPlan];
  const canOfferTrial = trialEligible && gate.requiredPlan === 'starter' && Boolean(onStartTrial);

  const handleTrial = async () => {
    if (!onStartTrial) return;
    setStartingTrial(true);
    try {
      await onStartTrial();
      onClose();
    } finally {
      setStartingTrial(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Crown className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{reqPlan.name} Plan Feature</h3>
              <p className="text-[11px] text-slate-500">Current plan: {curPlan.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <p className="text-sm font-bold text-slate-900">{gate.title}</p>
            <p className="text-xs text-slate-600 leading-relaxed">{gate.description}</p>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-emerald-950">
                {reqPlan.name} Plan
              </span>
              <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                {formatNaira(reqPlan.price)}/month
              </span>
            </div>
            <ul className="space-y-1 text-[11px] text-emerald-900">
              {reqPlan.features.map((feat) => (
                <li key={feat} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2 pt-1">
            {canOfferTrial && (
              <button
                type="button"
                disabled={startingTrial}
                onClick={handleTrial}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                {startingTrial ? 'Starting Trial…' : `Start ${STARTER_TRIAL_DAYS}-Day Free Starter Trial`}
              </button>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Not Now
              </button>
              <button
                type="button"
                onClick={() => onUpgrade(gate.requiredPlan)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                Upgrade via OPay
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TabUpgradeGate({
  gateKey,
  currentPlan,
  trialEligible = false,
  onStartTrial,
  onGoToUpgrade
}: {
  gateKey: FeatureGateKey;
  currentPlan: PlanType;
  trialEligible?: boolean;
  onStartTrial?: () => Promise<void>;
  onGoToUpgrade: (requiredPlan: Exclude<PlanType, 'free'>) => void;
}) {
  const [startingTrial, setStartingTrial] = useState(false);
  const gate = FEATURE_GATES[gateKey];
  const reqPlan = PLAN_MAP[gate.requiredPlan];
  const curPlan = PLAN_MAP[currentPlan];
  const canOfferTrial = trialEligible && gate.requiredPlan === 'starter' && Boolean(onStartTrial);

  const handleTrial = async () => {
    if (!onStartTrial) return;
    setStartingTrial(true);
    try {
      await onStartTrial();
    } finally {
      setStartingTrial(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto py-8">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
            Requires {reqPlan.name} ({formatNaira(reqPlan.price)}/mo) • You&apos;re on {curPlan.name}
          </span>
          <h3 className="text-lg font-extrabold text-slate-900 pt-1">{gate.title}</h3>
          <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
            {gate.description}
          </p>
        </div>

        <div className="text-left bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Included in {reqPlan.name}
          </p>
          <ul className="space-y-1.5 text-xs text-slate-700">
            {reqPlan.features.map((feat) => (
              <li key={feat} className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          {canOfferTrial && (
            <button
              type="button"
              disabled={startingTrial}
              onClick={handleTrial}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-emerald-400" />
              {startingTrial ? 'Starting Trial…' : `Start ${STARTER_TRIAL_DAYS}-Day Free Starter Trial`}
            </button>
          )}
          <button
            type="button"
            onClick={() => onGoToUpgrade(gate.requiredPlan)}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700"
          >
            <Crown className="w-4 h-4" />
            Upgrade to {reqPlan.name} via OPay
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
