import type { CategoryType } from '../types/finance.js';

export interface SupportedUpiApp {
  packageName: string;
  appName: string;
}

export const SUPPORTED_UPI_APPS: readonly SupportedUpiApp[] = [
  { packageName: 'com.google.android.apps.nbu.paisa.user', appName: 'Google Pay' },
  { packageName: 'com.phonepe.app', appName: 'PhonePe' },
  { packageName: 'net.one97.paytm', appName: 'Paytm' },
  { packageName: 'in.org.npci.upiapp', appName: 'BHIM' },
  { packageName: 'in.amazon.mShop.android.shopping', appName: 'Amazon Pay' },
];

const SENSITIVE_CONTENT_PATTERN =
  /\b(otp|one[\s-]*time[\s-]*password|verification[\s-]*code|cvv|mpin|upi[\s-]*pin|password|passcode|login[\s-]*code)\b/i;

const AMOUNT_PATTERN = /(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;

const EXPENSE_HINT_PATTERN =
  /\b(paid|sent|debited|spent|payment\s+to|transferred\s+to|purchase\s+at)\b/i;

const INCOME_HINT_PATTERN =
  /\b(received|credited|deposited|cashback|refund|payment\s+from)\b/i;

const MERCHANT_PATTERN =
  /\b(?:paid\s+to|sent\s+to|transferred\s+to|received\s+from|payment\s+to|at|to|from)\s+([A-Za-z0-9][A-Za-z0-9 &._'-]{1,40})/i;

export interface ParsedUpiNotificationResult {
  appName: string;
  amount: number;
  type: CategoryType;
  merchant: string;
  suggestedCategoryName: string;
}

export function suggestCategoryForText(text: string, type: CategoryType): string {
  const lower = text.toLowerCase();

  if (type === 'INCOME') {
    if (/(salary|payroll|stipend)/.test(lower)) return 'Salary';
    if (/(freelance|consulting|invoice)/.test(lower)) return 'Freelance';
    if (/(dividend|interest|mutual\s*fund|zerodha|groww)/.test(lower)) return 'Investment';
    if (/(business|settlement|merchant\s*payout)/.test(lower)) return 'Business';
    return 'Other Income';
  }

  if (/(swiggy|zomato|restaurant|cafe|coffee|food|biryani|pizza|grocer|blinkit|zepto|bigbasket|dmart)/.test(lower)) {
    return 'Food';
  }
  if (/(uber|ola|rapido|metro|irctc|flight|indigo|air\s*india|petrol|fuel|bus|rail|redbus|travel)/.test(lower)) {
    return 'Travel';
  }
  if (/(amazon|flipkart|myntra|ajio|meesho|nykaa|shopping|mall|store)/.test(lower)) {
    return 'Shopping';
  }
  if (/(electricity|water|gas|broadband|jio|airtel|vi\b|recharge|bill|rent|wifi|dth)/.test(lower)) {
    return 'Bills';
  }
  if (/(netflix|spotify|bookmyshow|pvr|inox|prime|hotstar|movie|game)/.test(lower)) {
    return 'Entertainment';
  }
  if (/(pharmacy|apollo|medplus|hospital|clinic|doctor|1mg|pharmeasy|health)/.test(lower)) {
    return 'Health';
  }
  if (/(udemy|coursera|school|college|tuition|books|exam|education)/.test(lower)) {
    return 'Education';
  }
  if (/(salon|grooming|personal|gym|fitness)/.test(lower)) {
    return 'Personal';
  }
  return 'Others';
}

export function parseUpiNotificationText(
  packageName: string,
  title: string,
  body: string,
): ParsedUpiNotificationResult | null {
  const supported = SUPPORTED_UPI_APPS.find((app) => app.packageName === packageName);
  if (!supported) {
    return null;
  }

  const combined = [title.trim(), body.trim()].filter(Boolean).join('\n');
  if (!combined || SENSITIVE_CONTENT_PATTERN.test(combined)) {
    return null;
  }

  const amountMatch = AMOUNT_PATTERN.exec(combined);
  if (!amountMatch?.[1]) {
    return null;
  }

  const parsedAmount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return null;
  }

  let type: CategoryType | null = null;
  if (INCOME_HINT_PATTERN.test(combined) && !EXPENSE_HINT_PATTERN.test(combined)) {
    type = 'INCOME';
  } else if (EXPENSE_HINT_PATTERN.test(combined)) {
    type = 'EXPENSE';
  } else if (INCOME_HINT_PATTERN.test(combined)) {
    type = 'INCOME';
  }

  if (!type) {
    return null;
  }

  const merchantMatch = MERCHANT_PATTERN.exec(combined);
  const rawMerchant = merchantMatch?.[1]
    ?.replace(/\b(via|using|on|upi|ref|a\/c|account|your|is|was|for)\b.*$/i, '')
    .trim();

  const merchant = rawMerchant && rawMerchant.length >= 2 ? rawMerchant : supported.appName;
  const suggestedCategoryName = suggestCategoryForText(`${merchant} ${combined}`, type);

  return {
    appName: supported.appName,
    amount: Number(parsedAmount.toFixed(2)),
    type,
    merchant,
    suggestedCategoryName,
  };
}
