import type { Business, Customer, CustomerPayment, Product, Sale, SaleItem } from './types';

export function formatNaira(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₦${Math.round(safe).toLocaleString('en-NG')}`;
}

export function toLocalDateKey(input?: Date | string | null): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalMonthKey(input?: Date | string | null): string {
  return toLocalDateKey(input).slice(0, 7);
}

export function getDaysUntilDate(dateStr?: string | null): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function isExpiredDate(dateStr?: string | null): boolean {
  const days = getDaysUntilDate(dateStr);
  return days !== null && days < 0;
}

export function isExpiringSoonDate(dateStr?: string | null, withinDays = 30): boolean {
  const days = getDaysUntilDate(dateStr);
  return days !== null && days >= 0 && days <= withinDays;
}

export function parseCsvText(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const text = String(raw || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export function formatBankDetails(business: Business): string {
  const parts = [business.bankName, business.accountNumber, business.accountName].filter(Boolean);
  return parts.length >= 2 ? parts.join(' • ') : '';
}

export function formatStockDisplay(product: Product): string {
  const qty = product.quantity || 0;
  const perPack = Number(product.unitsPerPack || 0);
  const packName = product.packName || 'Pack';
  if (perPack > 1) {
    const packs = Math.floor(qty / perPack);
    const singles = qty % perPack;
    if (packs > 0 && singles > 0) return `${packs} ${packName}${packs > 1 ? 's' : ''} + ${singles} pcs`;
    if (packs > 0) return `${packs} ${packName}${packs > 1 ? 's' : ''} (${qty} pcs)`;
  }
  return `${qty} pcs`;
}

/**
 * Normalizes Nigerian phone numbers (e.g. 0803..., 803..., +234803...)
 * into WhatsApp-ready international format (234803...).
 */
export function normalizeWhatsAppPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('234') && digits.length >= 13) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `234${digits.slice(1)}`;
  if (digits.length === 10) return `234${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildReceiptMessage(business: Business, sale: Sale, items: SaleItem[]): string {
  const dateStr = sale.createdAt
    ? new Date(sale.createdAt).toLocaleString('en-NG', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

  const lines: string[] = [
    `*${business.name}*`,
    business.address ? business.address : '',
    business.phone ? `Tel: ${business.phone}` : '',
    '------------------------------',
    sale.status === 'voided' ? `⚠️ *VOIDED / REFUNDED*${sale.voidReason ? ` (${sale.voidReason})` : ''}` : '',
    `Receipt: *${sale.receiptNumber}*`,
    dateStr ? `Date: ${dateStr}` : '',
    sale.cashierName ? `Served by: ${sale.cashierName}` : '',
    `Customer: ${sale.customerName || 'Walk-in Customer'}`,
    `Payment: ${sale.paymentMethod}`,
    '------------------------------'
  ].filter(Boolean);

  for (const item of items) {
    const qtyLabel =
      item.packsSold && item.packsSold > 0
        ? `${item.packsSold} ${item.unitLabel || 'Pack'}${item.packsSold > 1 ? 's' : ''}`
        : `${item.quantity}x`;
    lines.push(`${qtyLabel} ${item.productName} — ${formatNaira(item.subtotal)}`);
  }

  lines.push('------------------------------');
  if (sale.discountAmount && sale.discountAmount > 0) {
    lines.push(`Subtotal: ${formatNaira(sale.subtotalAmount || sale.totalAmount + sale.discountAmount)}`);
    lines.push(`Discount: -${formatNaira(sale.discountAmount)}`);
  }
  lines.push(`*TOTAL: ${formatNaira(sale.totalAmount)}*`);

  if (sale.paymentMethod === 'Split') {
    if ((sale.splitCash || 0) > 0) lines.push(`Cash: ${formatNaira(sale.splitCash || 0)}`);
    if ((sale.splitTransfer || 0) > 0) lines.push(`Transfer: ${formatNaira(sale.splitTransfer || 0)}`);
    if ((sale.splitPos || 0) > 0) lines.push(`POS: ${formatNaira(sale.splitPos || 0)}`);
  }

  if (sale.paymentMethod === 'Credit' || sale.balanceDue > 0) {
    lines.push(`Paid: ${formatNaira(sale.amountPaid)}`);
    lines.push(`*Balance Due: ${formatNaira(sale.balanceDue)}*`);
  }

  if (business.bankName || business.accountNumber) {
    lines.push('');
    lines.push('*Bank Transfer Details:*');
    if (business.bankName) lines.push(`Bank: ${business.bankName}`);
    if (business.accountNumber) lines.push(`Account No: ${business.accountNumber}`);
    if (business.accountName) lines.push(`Account Name: ${business.accountName}`);
  }

  lines.push('');
  lines.push((business.receiptFooter || '').trim() || 'Thank you for your patronage!');
  return lines.join('\n');
}

export function buildDebtReminderMessage(business: Business, customer: Customer): string {
  const lines = [
    `Hello ${customer.name},`,
    '',
    `Friendly reminder from *${business.name}* regarding your outstanding store balance of *${formatNaira(customer.balanceOwed)}*.`,
    '',
    `Total Credit: ${formatNaira(customer.totalCredit)}`,
    `Total Paid: ${formatNaira(customer.totalPaid)}`,
    `*Balance Remaining: ${formatNaira(customer.balanceOwed)}*`,
    '',
    'Kindly let us know when it is convenient to settle or make a partial payment. Thank you for always supporting our shop!'
  ];
  if (business.bankName && business.accountNumber) {
    lines.push('');
    lines.push(`*Pay via Transfer:* ${business.bankName} — ${business.accountNumber}${business.accountName ? ` (${business.accountName})` : ''}`);
  }
  if (business.phone) {
    lines.push('');
    lines.push(`For enquiries: ${business.phone}`);
  }
  return lines.join('\n');
}

export function buildCustomerStatementMessage(
  business: Business,
  customer: Customer,
  sales: Sale[],
  payments: CustomerPayment[]
): string {
  const today = new Date().toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const lines: string[] = [
    `*Customer Account Statement — ${business.name}*`,
    `Date: ${today}`,
    `Customer: *${customer.name}*${customer.phone ? ` (${customer.phone})` : ''}`,
    '------------------------------',
    `Total Credit Taken: ${formatNaira(customer.totalCredit)}`,
    `Total Repaid: ${formatNaira(customer.totalPaid)}`,
    `*Current Balance Owed: ${formatNaira(customer.balanceOwed)}*`,
    customer.creditLimit && customer.creditLimit > 0
      ? `Credit Limit: ${formatNaira(customer.creditLimit)}`
      : ''
  ].filter(Boolean);

  if (sales.length > 0) {
    lines.push('', '*Recent Credit Invoices:*');
    for (const s of sales.slice(0, 6)) {
      lines.push(
        `• ${toLocalDateKey(s.createdAt)} | ${s.receiptNumber} — Total ${formatNaira(s.totalAmount)} (Bal: ${formatNaira(s.balanceDue)})`
      );
    }
  }

  if (payments.length > 0) {
    lines.push('', '*Recent Repayments:*');
    for (const p of payments.slice(0, 6)) {
      lines.push(`• ${p.paymentDate} — Paid ${formatNaira(p.amount)} (${p.paymentMethod})`);
    }
  }

  if (business.bankName && business.accountNumber && customer.balanceOwed > 0) {
    lines.push('', `*Pay via Transfer:* ${business.bankName} — ${business.accountNumber}${business.accountName ? ` (${business.accountName})` : ''}`);
  }
  if (business.phone) lines.push('', `Contact: ${business.phone}`);
  return lines.join('\n');
}

export function buildPaymentReceivedMessage(
  business: Business,
  customer: Customer,
  amountPaidNow: number,
  paymentMethod: string,
  newBalance: number
): string {
  return [
    `*Payment Confirmation — ${business.name}*`,
    '',
    `Hello ${customer.name},`,
    `We have received your payment of *${formatNaira(amountPaidNow)}* (${paymentMethod}).`,
    `Remaining balance: *${formatNaira(Math.max(0, newBalance))}*`,
    '',
    newBalance <= 0
      ? 'Your balance is now fully cleared. Thank you very much!'
      : 'Thank you for your continued trust and patronage!'
  ].join('\n');
}

export function buildRestockOrderMessage(
  business: Business,
  supplierName: string,
  items: Array<{ product: Product; orderQty: number; unitLabel: string }>
): string {
  const dateStr = new Date().toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const lines = [
    `*Restock Order — ${business.name}*`,
    `Date: ${dateStr}`,
    supplierName ? `Hello ${supplierName},` : 'Hello,',
    '',
    'Please prepare the following items for restock:',
    '------------------------------'
  ];

  items.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. ${item.product.name} — *${item.orderQty} ${item.unitLabel}${item.orderQty > 1 ? 's' : ''}* (Current: ${formatStockDisplay(item.product)})`
    );
  });

  lines.push('------------------------------');
  lines.push('Please confirm availability and current prices. Thank you!');
  if (business.phone) lines.push(`Contact: ${business.phone}`);
  return lines.join('\n');
}

export interface DailyClosingSummary {
  dateLabel: string;
  salesCount: number;
  revenue: number;
  discounts: number;
  openingFloat: number;
  cashTotal: number;
  transferTotal: number;
  posTotal: number;
  creditBalance: number;
  expenses: number;
  estimatedDrawerCash: number;
  actualCashCounted?: number | null;
  grossProfit: number;
  netProfit: number;
  debtCollectedToday: number;
  debtCashToday: number;
  lowStockCount: number;
  staffBreakdown?: Array<{ name: string; count: number; total: number }>;
  privacyLocked?: boolean;
}

export function buildDailyClosingMessage(business: Business, s: DailyClosingSummary): string {
  const hasActual = typeof s.actualCashCounted === 'number' && Number.isFinite(s.actualCashCounted);
  const variance = hasActual ? (s.actualCashCounted as number) - s.estimatedDrawerCash : 0;
  const staffLines =
    s.staffBreakdown && s.staffBreakdown.length > 0
      ? [
          '',
          '*Sales by Staff / Cashier:*',
          ...s.staffBreakdown.map(
            (st) => `• ${st.name}: ${st.count} sale${st.count === 1 ? '' : 's'} (${formatNaira(st.total)})`
          )
        ]
      : [];

  return [
    `*End-of-Day Closing Report — ${business.name}*`,
    `Date: ${s.dateLabel}`,
    '------------------------------',
    `Sales Count: *${s.salesCount}*`,
    `Total Sales Revenue: *${formatNaira(s.revenue)}*`,
    s.discounts > 0 ? `Discounts Given: -${formatNaira(s.discounts)}` : '',
    '',
    '*Payment Breakdown:*',
    `• Cash: ${formatNaira(s.cashTotal)}`,
    `• Bank Transfer: ${formatNaira(s.transferTotal)}`,
    `• POS: ${formatNaira(s.posTotal)}`,
    `• New Credit Issued: ${formatNaira(s.creditBalance)}`,
    s.debtCollectedToday > 0 ? `• Debt Repayments Collected: ${formatNaira(s.debtCollectedToday)}` : '',
    ...staffLines,
    '',
    '*Cash Drawer Reconciliation:*',
    `• Opening Cash Float: ${formatNaira(s.openingFloat)}`,
    `• Cash In (Sales + Cash Debt): +${formatNaira(s.cashTotal + s.debtCashToday)}`,
    `• Expenses Today: -${formatNaira(s.expenses)}`,
    `*Expected Cash in Drawer: ${formatNaira(s.estimatedDrawerCash)}*`,
    hasActual ? `Actual Cash Counted: ${formatNaira(s.actualCashCounted as number)}` : '',
    hasActual
      ? `Drawer Variance: ${variance === 0 ? 'Balanced (₦0)' : variance > 0 ? `Over +${formatNaira(variance)}` : `Short -${formatNaira(Math.abs(variance))}`}`
      : '',
    '------------------------------',
    !s.privacyLocked ? `Gross Profit: ${formatNaira(s.grossProfit)}` : '',
    !s.privacyLocked ? `*Net Profit Today: ${formatNaira(s.netProfit)}*` : '',
    `Low-Stock Items to Reorder: ${s.lowStockCount}`
  ]
    .filter(Boolean)
    .join('\n');
}
