import { CURRENCY_SYMBOL } from '../constants/app.js';
import {
  BUDGET_EXCEEDED_THRESHOLD_PERCENT,
  BUDGET_WARNING_THRESHOLD_PERCENT,
} from '../constants/defaults.js';
import type { BudgetAlertLevel } from '../types/finance.js';

/**
 * Converts a rupee value (number or numeric string) into exact integer paise.
 */
export function toPaise(amount: number | string): number {
  const numeric = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(numeric)) {
    throw new Error(`Invalid monetary amount: ${String(amount)}`);
  }
  return Math.round(numeric * 100);
}

/**
 * Converts integer paise back to a 2-decimal rupee number.
 */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) {
    throw new Error(`Invalid paise value: ${String(paise)}`);
  }
  return Number((Math.round(paise) / 100).toFixed(2));
}

export function roundMoney(amount: number): number {
  return fromPaise(toPaise(amount));
}

export function addMoney(a: number, b: number): number {
  return fromPaise(toPaise(a) + toPaise(b));
}

export function subtractMoney(a: number, b: number): number {
  return fromPaise(toPaise(a) - toPaise(b));
}

export function sumMoney(values: readonly number[]): number {
  let totalPaise = 0;
  for (const value of values) {
    totalPaise += toPaise(value);
  }
  return fromPaise(totalPaise);
}

export function hasAtMostTwoDecimals(value: number): boolean {
  if (!Number.isFinite(value)) {
    return false;
  }
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

export function calculateUtilizationPercent(spent: number, limit: number): number {
  const limitPaise = toPaise(limit);
  if (limitPaise <= 0) {
    return toPaise(spent) > 0 ? 100 : 0;
  }
  const spentPaise = Math.max(0, toPaise(spent));
  return Number(((spentPaise / limitPaise) * 100).toFixed(1));
}

export function getBudgetAlertLevel(spent: number, limit: number): BudgetAlertLevel {
  const limitPaise = toPaise(limit);
  const spentPaise = Math.max(0, toPaise(spent));
  if (limitPaise <= 0) {
    return spentPaise > 0 ? 'EXCEEDED' : 'OK';
  }
  if (spentPaise * 100 >= limitPaise * BUDGET_EXCEEDED_THRESHOLD_PERCENT) {
    return 'EXCEEDED';
  }
  if (spentPaise * 100 >= limitPaise * BUDGET_WARNING_THRESHOLD_PERCENT) {
    return 'APPROACHING';
  }
  return 'OK';
}

function formatIndianIntegerPart(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

export interface FormatInrOptions {
  showDecimals?: boolean;
  showSign?: boolean;
}

export function formatINR(amount: number, options: FormatInrOptions = {}): string {
  const { showDecimals = true, showSign = false } = options;
  const paise = toPaise(amount);
  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);

  const wholePart = Math.floor(absPaise / 100).toString();
  const fracPart = String(absPaise % 100).padStart(2, '0');
  const formattedWhole = formatIndianIntegerPart(wholePart);

  const numericText =
    showDecimals || fracPart !== '00' ? `${formattedWhole}.${fracPart}` : formattedWhole;

  const sign = isNegative ? '-' : showSign && paise > 0 ? '+' : '';
  return `${sign}${CURRENCY_SYMBOL}${numericText}`;
}
