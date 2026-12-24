import React from 'react';
import { Check, Minus } from 'lucide-react';
import { PLAN_CAPABILITY_MATRIX, PLAN_LIST } from '../lib/plans';
import type { PlanType } from '../lib/types';

export const PlanComparisonTable: React.FC<{
  activePlan?: PlanType;
  selectedPlan?: PlanType;
  onSelectPlan?: (plan: PlanType) => void;
  compact?: boolean;
}> = ({ activePlan, selectedPlan, onSelectPlan, compact = false }) => {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90">
              <th className={`font-semibold text-slate-700 ${compact ? 'px-3.5 py-3 text-xs' : 'px-4 py-3.5 text-sm'}`}>
                Capability
              </th>
              {PLAN_LIST.map((plan) => {
                const isCurrent = activePlan === plan.id;
                const isPicked = selectedPlan === plan.id;
                return (
                  <th
                    key={plan.id}
                    className={`text-center align-bottom ${compact ? 'px-2.5 py-3' : 'px-3 py-3.5'} ${
                      plan.highlight ? 'bg-emerald-50/60' : ''
                    } ${isPicked ? 'ring-1 ring-inset ring-emerald-500/40' : ''}`}
                  >
                    <div className="flex flex-col items-center gap-0.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        {plan.name}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                        {plan.price === 0 ? '₦0' : `₦${plan.price.toLocaleString('en-NG')}/mo`}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-semibold text-emerald-700">Current plan</span>
                      )}
                      {onSelectPlan && plan.id !== 'free' && !isCurrent && (
                        <button
                          type="button"
                          onClick={() => onSelectPlan(plan.id)}
                          className={`mt-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                            isPicked
                              ? 'bg-emerald-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700'
                          }`}
                        >
                          {isPicked ? 'Selected' : `Choose ${plan.name}`}
                        </button>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {PLAN_CAPABILITY_MATRIX.map((group) => (
              <React.Fragment key={group.category}>
                <tr className="bg-slate-50/60">
                  <td
                    colSpan={5}
                    className={`font-bold uppercase tracking-wider text-slate-500 ${
                      compact ? 'px-3.5 py-2 text-[10px]' : 'px-4 py-2 text-[11px]'
                    }`}
                  >
                    {group.category}
                  </td>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.label} className="hover:bg-slate-50/50">
                    <td
                      className={`font-medium text-slate-800 ${
                        compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-2.5 text-sm'
                      }`}
                    >
                      {row.label}
                    </td>
                    {PLAN_LIST.map((plan) => {
                      const val = row.values[plan.id];
                      return (
                        <td
                          key={plan.id}
                          className={`text-center ${compact ? 'px-2.5 py-2.5 text-xs' : 'px-3 py-2.5 text-xs'} ${
                            plan.highlight ? 'bg-emerald-50/30' : ''
                          }`}
                        >
                          {val === true ? (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            </span>
                          ) : val === false ? (
                            <span className="inline-flex items-center justify-center text-slate-300">
                              <Minus className="h-4 w-4" />
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-800">{val}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
