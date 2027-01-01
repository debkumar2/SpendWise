import { formatINR, type PaymentMethod, type TransactionType } from '@spendwise/shared';

export function formatCurrency(amount: number, showDecimals = false): string {
  return formatINR(amount, { showDecimals });
}

export function formatSignedCurrency(amount: number, type: TransactionType): string {
  const formatted = formatINR(amount, { showDecimals: false });
  if (type === 'INCOME') return `+${formatted}`;
  if (type === 'EXPENSE') return `-${formatted}`;
  return formatted;
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const day = date.getDate();
  const month = months[date.getMonth()] ?? 'Jan';
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function toIsoDateInput(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'CASH':
      return 'Cash';
    case 'UPI':
      return 'UPI';
    case 'BANK_TRANSFER':
      return 'Bank Transfer';
    case 'CARD':
      return 'Card';
    case 'OTHER':
      return 'Other';
  }
}
