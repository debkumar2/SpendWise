import type { CategoryType } from '../types/finance.js';

export interface SupportedUpiApp {
  packageName: string;
  appName: string;
}

export const SUPPORTED_UPI_APPS: readonly SupportedUpiApp[] = [
  { packageName: 'com.google.android.apps.nbu.paisa.user', appName: 'Google Pay' },
  { packageName: 'com.phonepe.app', appName: 'PhonePe' },
  { packageName: 'com.phonepe.app.business', appName: 'PhonePe Business' },
  { packageName: 'net.one97.paytm', appName: 'Paytm' },
  { packageName: 'com.paytm.business', appName: 'Paytm Business' },
  { packageName: 'in.org.npci.upiapp', appName: 'BHIM' },
  { packageName: 'in.amazon.mShop.android.shopping', appName: 'Amazon Pay' },
  { packageName: 'com.dreamplug.androidapp', appName: 'CRED' },
];

export const SUPPORTED_SMS_AND_BANK_APPS: readonly SupportedUpiApp[] = [
  { packageName: 'com.google.android.apps.messaging', appName: 'Messages' },
  { packageName: 'com.android.mms', appName: 'Messages' },
  { packageName: 'com.android.messaging', appName: 'Messages' },
  { packageName: 'com.samsung.android.messaging', appName: 'Samsung Messages' },
  { packageName: 'com.oneplus.mms', appName: 'Messages' },
  { packageName: 'com.oplus.mms', appName: 'Messages' },
  { packageName: 'com.miui.sms', appName: 'Messages' },
  { packageName: 'com.sbi.lotusintouch', appName: 'SBI YONO' },
  { packageName: 'com.snapwork.hdfc', appName: 'HDFC Bank' },
  { packageName: 'com.csam.icici.bank.imobile', appName: 'iMobile Pay' },
  { packageName: 'com.axis.mobile', appName: 'Axis Mobile' },
  { packageName: 'com.kotak.bank.app', appName: 'Kotak Bank' },
];

const SMS_PACKAGE_SET = new Set([
  'com.google.android.apps.messaging',
  'com.android.mms',
  'com.android.messaging',
  'com.samsung.android.messaging',
  'com.oneplus.mms',
  'com.oplus.mms',
  'com.miui.sms',
]);

const SENSITIVE_CONTENT_PATTERN =
  /\b(otp|one[\s-]*time[\s-]*password|verification[\s-]*code|cvv|mpin|upi[\s-]*pin|password|passcode|login[\s-]*code)\b/i;

const BANK_OR_PAYMENT_CONTEXT_PATTERN =
  /\b(a\/c|acct|account|upi|vpa|neft|imps|rtgs|salary|bank|card|ref|utr|credited|debited|gpay|phonepe|paytm)\b/i;

const AMOUNT_PATTERN = /(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;

const EXPLICIT_INCOME_TO_USER_PATTERN = /\b(?:has\s+)?(?:paid|sent)\s+you\b/i;

const INCOME_HINT_PATTERN =
  /\b(received|credited|deposited|cashback|refund|payment\s+from|money\s+received|payment\s+received)\b/i;

const EXPLICIT_EXPENSE_PATTERN =
  /\b(paid\s+to|sent\s+to|transferred\s+to|payment\s+to|purchase\s+at|debited|spent|withdrawn)\b/i;

const GENERIC_EXPENSE_PATTERN = /\b(paid|sent|payment\s+of)\b/i;

const SENDER_BEFORE_PAID_YOU_PATTERN =
  /(?:^|\n)\s*([A-Za-z][A-Za-z0-9 &._'-]{1,40}?)\s+(?:has\s+)?(?:paid|sent)\s+you\b/i;

const UPI_SLASH_PATTERN = /\bUPI\/([A-Za-z][A-Za-z0-9 &._'-]{1,40})/i;

const MERCHANT_PATTERN =
  /\b(?:paid\s+to|sent\s+to|transferred\s+to|received\s+from|payment\s+from|payment\s+to|by|at|to|from)\s+([A-Za-z][A-Za-z0-9 &._'/-]{1,45})/i;

const GENERIC_TITLE_NOISE =
  /^(google\s*pay|gpay|phonepe|paytm|bhim|amazon\s*pay|cred|messages|samsung\s*messages|sbi\s*yono|hdfc\s*bank|imobile\s*pay|axis\s*mobile|kotak\s*bank|payment|money\s+received|payment\s+received|payment\s+successful|transaction|received|paid|sent|credited|debited|alert|bank\s*alert)$/i;

const GENERIC_SMS_SENDER_NOISE =
  /^(?:your|a\/c|acct|account|bank|hdfc|sbi|icici|axis|kotak|upi|vpa|info|rs|inr|card|debit|credit)$/i;

const ACCOUNT_REFERENCE_NOISE = /\b(?:a\/c|acct|account|card|xx\d+)\b/i;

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
  if (/(amazon|flipkart|myntra|ajio|meesho|nykaa|shopping|mall|store)/.test(lower)) return 'Shopping';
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
  if (/(salon|grooming|personal|gym|fitness)/.test(lower)) return 'Personal';
  return 'Others';
}

export function parseUpiNotificationText(
  packageName: string,
  title: string,
  body: string,
): ParsedUpiNotificationResult | null {
  const supported =
    SUPPORTED_UPI_APPS.find((app) => app.packageName === packageName) ??
    SUPPORTED_SMS_AND_BANK_APPS.find((app) => app.packageName === packageName);
  if (!supported) {
    return null;
  }

  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  const combined = [trimmedTitle, trimmedBody].filter(Boolean).join('\n');
  if (!combined || SENSITIVE_CONTENT_PATTERN.test(combined)) {
    return null;
  }

  if (SMS_PACKAGE_SET.has(packageName) && !BANK_OR_PAYMENT_CONTEXT_PATTERN.test(combined)) {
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

  const hasExplicitIncomeToUser = EXPLICIT_INCOME_TO_USER_PATTERN.test(combined);
  const hasIncomeHint = INCOME_HINT_PATTERN.test(combined);
  const hasExplicitExpense = EXPLICIT_EXPENSE_PATTERN.test(combined);
  const hasGenericExpense = GENERIC_EXPENSE_PATTERN.test(combined);

  let type: CategoryType | null = null;
  if (hasExplicitIncomeToUser) {
    type = 'INCOME';
  } else if (hasIncomeHint && !hasExplicitExpense) {
    type = 'INCOME';
  } else if (hasExplicitExpense || hasGenericExpense) {
    type = 'EXPENSE';
  }

  if (!type) {
    return null;
  }

  const stripNoise = (raw: string | undefined): string | undefined => {
    const cleaned = raw
      ?.replace(/\b(via|using|on|upi|ref|a\/c|acct|account|your|is|was|for|has|have|with|neft|imps|rtgs)\b.*$/i, '')
      .trim();
    if (
      !cleaned ||
      cleaned.length < 2 ||
      GENERIC_SMS_SENDER_NOISE.test(cleaned) ||
      ACCOUNT_REFERENCE_NOISE.test(raw ?? '')
    ) {
      return undefined;
    }
    return cleaned;
  };

  const fromPaidYou = stripNoise(SENDER_BEFORE_PAID_YOU_PATTERN.exec(combined)?.[1]);
  const fromUpiSlash = stripNoise(UPI_SLASH_PATTERN.exec(combined)?.[1]);
  const fromKeyword = stripNoise(MERCHANT_PATTERN.exec(combined)?.[1]);
  const salaryFallback =
    type === 'INCOME' && /\b(salary|payroll|stipend)\b/i.test(combined) ? 'Salary' : undefined;
  const fallbackTitle =
    trimmedTitle.length >= 2 &&
    !GENERIC_TITLE_NOISE.test(trimmedTitle) &&
    !AMOUNT_PATTERN.test(trimmedTitle) &&
    !GENERIC_EXPENSE_PATTERN.test(trimmedTitle) &&
    !INCOME_HINT_PATTERN.test(trimmedTitle)
      ? trimmedTitle.slice(0, 40)
      : undefined;

  const merchant =
    [fromPaidYou, fromUpiSlash, fromKeyword, salaryFallback, fallbackTitle].find(
      (v) => v && v.length >= 2,
    ) ?? supported.appName;
  const suggestedCategoryName = suggestCategoryForText(`${merchant} ${combined}`, type);

  return {
    appName: supported.appName,
    amount: Number(parsedAmount.toFixed(2)),
    type,
    merchant,
    suggestedCategoryName,
  };
}
