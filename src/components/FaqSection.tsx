import React, { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
  category: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    category: 'Payments',
    question: 'How do payments work inside SM-STOCKS?',
    answer:
      'There are two sides to payments: (1) Customer checkout in POS — Cash, Bank Transfer, POS, Split (Cash + Transfer), and Credit are record-keeping methods. Customers pay your shop directly (cash in your drawer, transfer to your bank account, or card swipe on your POS machine). SM-STOCKS does not hold or deduct fees from your sales. (2) SM-STOCKS subscription plans — the Free plan supports up to 40 products forever (and includes a one-time 7-day free Starter trial). To unlock Starter (₦2,000/mo), Business (₦5,000/mo), or Premium (₦10,000/mo) for 30 days, open Upgrade Plan, transfer to OPay 9169492412 (Sultan Adeyemi), submit your payment request, and send your receipt screenshot to WhatsApp 09169492412 for activation.'
  },
  {
    category: 'Payments',
    question: 'How do customers pay me by Bank Transfer?',
    answer:
      'Save your shop bank name, account number, and account name in Settings. Those details automatically appear on receipts, WhatsApp messages, and debt reminders, and you get a one-tap copy button inside POS during Transfer or Split checkouts so customers can pay straight into your bank account.'
  },
  {
    category: 'Payments',
    question: 'How do Credit sales, deposits, and customer limits work?',
    answer:
      'At POS checkout, choose Credit and pick a customer from your directory (or add a new one). You can collect a partial deposit right away, track the remaining balance in the Debtors Book, set a credit limit with automatic warning banners when a customer is near or over their limit, log repayments later, and send polite WhatsApp balance reminders.'
  },
  {
    category: 'Sales & Counter',
    question: 'What happens if I refund or void a mistaken sale?',
    answer:
      'Open the receipt or sales list and tap Void / Refund Sale. SM-STOCKS automatically restores the sold quantities back into your inventory, reverses any unpaid balance on a credit customer account, and removes the voided sale from your revenue, profit, and daily closing totals while keeping an audit record.'
  },
  {
    category: 'Stock & Pricing',
    question: 'Can I track both carton/pack prices and single piece prices?',
    answer:
      'Yes. Each product can track both single pieces and cartons/packs with their own buying and selling prices so you can restock in bulk and sell by piece or full carton without doing manual conversions. You can also update prices in bulk by percentage or fixed Naira amount and run phone stock-count audits to fix shortages.'
  },
  {
    category: 'Cash & Reports',
    question: 'How does the Daily Closing Summary and cash drawer check work?',
    answer:
      'Enter your opening cash float for the day and the actual cash you counted at closing. SM-STOCKS calculates your expected closing cash from Cash sales, Split cash portions, Cash debt repayments, and Expenses, shows any shortage or overage variance, breaks down sales by cashier, and generates a clean WhatsApp closing summary you can send in one tap.'
  },
  {
    category: 'Offline & Data',
    question: 'Can I install SM-STOCKS on my phone and use it offline?',
    answer:
      'Yes. SM-STOCKS can be installed straight to your phone home screen so it opens full-screen like a native app. If internet drops at the counter, POS sales are safely saved to your offline queue badge and automatically sync to Google Cloud the moment your connection returns. You can also export or restore a full JSON backup anytime from Settings.'
  },
  {
    category: 'Privacy & Access',
    question: 'How do I protect my cost prices and give cashiers separate PINs?',
    answer:
      'Set your 4-digit Owner PIN in Settings to hide purchase costs, profit margins, financial reports, and Settings. You can also create separate 4-digit Cashier PIN profiles for counter staff—every receipt and daily closing report records which cashier handled the sale while keeping owner profits hidden.'
  }
];

export default function FaqSection({ compact = false }: { compact?: boolean }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggle = (idx: number) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  if (compact) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <HelpCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Frequently Asked Questions</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Quick answers on how payments, credit tracking, backups, refunds, and phone updates work.
            </p>
          </div>
        </div>
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={item.question} className="bg-white">
                <button
                  type="button"
                  onClick={() => toggle(idx)}
                  aria-expanded={isOpen}
                  className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <span className="text-xs font-bold text-slate-900">{item.question}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-3.5 pt-0.5 text-xs text-slate-600 leading-relaxed border-t border-slate-100 bg-slate-50/40">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="text-center max-w-xl mx-auto">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          Frequently Asked Questions
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          Everything you need to know about payments, credit sales, offline use, and keeping your shop data safe.
        </p>
      </div>

      <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={item.question}>
              <button
                type="button"
                onClick={() => toggle(idx)}
                aria-expanded={isOpen}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    {item.category}
                  </span>
                  <p className="text-sm sm:text-base font-bold text-slate-900">{item.question}</p>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-slate-500 shrink-0 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-5 pt-1 text-sm text-slate-600 leading-relaxed border-t border-slate-100 bg-slate-50/50">
                  {item.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
