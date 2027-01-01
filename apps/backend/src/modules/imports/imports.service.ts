import crypto from 'node:crypto';
import {
  fromPaise,
  getKolkataParts,
  kolkataLocalToUtc,
  roundMoney,
  suggestCategoryForText,
  toPaise,
  type CategoryType,
  type ImportBatchDto,
  type ImportConfirmInput,
  type ImportConfirmResponse,
  type ImportPreviewResponse,
  type ImportPreviewRow,
  type PaymentMethod,
  type TransactionDto,
} from '@spendwise/shared';
import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { extractText } from 'unpdf';
import {
  decimalToNumber,
  toDecimalInput,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { recordAudit } from '../audit/audit.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import {
  toTransactionDto,
  TRANSACTION_INCLUDE,
  type TransactionRow,
} from '../transactions/transactions.service.js';

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;

interface ParsedStatementLine {
  dateRaw: string;
  description: string;
  merchant?: string | null;
  amount: number | null;
  type: CategoryType;
  paymentMethod?: PaymentMethod;
  error?: string;
}

function detectFileType(fileName: string): 'CSV' | 'XLSX' | 'PDF' {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) return 'CSV';
  if (lower.endsWith('.xlsx')) return 'XLSX';
  if (lower.endsWith('.pdf')) return 'PDF';
  throw new HttpError(
    400,
    'UNSUPPORTED_STATEMENT_FORMAT',
    'Supported statement formats are CSV, XLSX, and PDF.',
  );
}

function validateFileSignature(fileType: 'CSV' | 'XLSX' | 'PDF', buffer: Buffer): void {
  if (buffer.length === 0) {
    throw new HttpError(400, 'EMPTY_STATEMENT_FILE', 'Uploaded statement file is empty.');
  }
  if (buffer.length > MAX_IMPORT_FILE_BYTES) {
    throw new HttpError(
      400,
      'FILE_TOO_LARGE',
      'Statement file exceeds the 5 MB upload limit.',
    );
  }
  if (fileType === 'XLSX' && !(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    throw new HttpError(400, 'INVALID_XLSX_FILE', 'Invalid XLSX workbook signature.');
  }
  if (
    fileType === 'PDF' &&
    !buffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')
  ) {
    throw new HttpError(400, 'INVALID_PDF_FILE', 'Invalid PDF file signature.');
  }
}

function parseFlexibleDate(raw: string): Date | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(cleaned);
  if (isoMatch) {
    return kolkataLocalToUtc(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
      12,
      0,
      0,
      0,
    );
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(cleaned);
  if (dmyMatch) {
    const rawYear = Number(dmyMatch[3]);
    const fullYear = rawYear < 100 ? 2000 + rawYear : rawYear;
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return kolkataLocalToUtc(fullYear, month, day, 12, 0, 0, 0);
    }
  }

  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseNumericAmount(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? roundMoney(Math.abs(value)) : null;
  }
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/[₹,\s]|rs\.?|inr/gi, '').trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? roundMoney(Math.abs(parsed)) : null;
}

function inferPaymentMethod(description: string): PaymentMethod {
  const lower = description.toLowerCase();
  if (/(upi|gpay|phonepe|paytm|bhim|@ok|@ybl|@ibl)/.test(lower)) return 'UPI';
  if (/(card|pos|visa|mastercard|rupay|atm)/.test(lower)) return 'CARD';
  if (/(cash|withdrawal)/.test(lower)) return 'CASH';
  if (/(neft|imps|rtgs|bank|transfer|ach|ecs)/.test(lower)) return 'BANK_TRANSFER';
  return 'BANK_TRANSFER';
}

function extractRecordsFromObjectRows(
  records: Array<Record<string, unknown>>,
): ParsedStatementLine[] {
  return records.slice(0, MAX_IMPORT_ROWS).map((record) => {
    const entries = new Map<string, unknown>();
    for (const [key, value] of Object.entries(record)) {
      entries.set(key.trim().toLowerCase(), value);
    }

    const pick = (...candidates: string[]): unknown => {
      for (const candidate of candidates) {
        for (const [k, v] of entries.entries()) {
          if (k === candidate || k.includes(candidate)) {
            if (v !== undefined && v !== null && String(v).trim() !== '') {
              return v;
            }
          }
        }
      }
      return undefined;
    };

    const dateVal = pick('transaction date', 'txn date', 'value date', 'date');
    const descVal = pick(
      'description',
      'narration',
      'particulars',
      'remarks',
      'title',
      'details',
    );
    const debitVal = pick('debit', 'withdrawal', 'dr');
    const creditVal = pick('credit', 'deposit', 'cr');
    const amountVal = pick('amount', 'value');
    const typeVal = pick('type', 'dr/cr', 'drcr');
    const merchantVal = pick('merchant', 'payee');

    const dateRaw =
      dateVal instanceof Date ? dateVal.toISOString().slice(0, 10) : String(dateVal ?? '');
    const description = String(descVal ?? '').trim() || 'Imported transaction';
    const debitNum = parseNumericAmount(debitVal);
    const creditNum = parseNumericAmount(creditVal);

    let amount: number | null = null;
    let type: CategoryType = 'EXPENSE';

    if (creditNum && creditNum > 0 && (!debitNum || debitNum === 0)) {
      amount = creditNum;
      type = 'INCOME';
    } else if (debitNum && debitNum > 0) {
      amount = debitNum;
      type = 'EXPENSE';
    } else {
      const rawSigned = String(amountVal ?? '').trim();
      const numeric = parseNumericAmount(amountVal);
      const typeStr = String(typeVal ?? '').trim().toLowerCase();
      if (numeric && numeric > 0) {
        amount = numeric;
        if (
          typeStr.includes('cr') ||
          typeStr.includes('income') ||
          rawSigned.startsWith('+')
        ) {
          type = 'INCOME';
        } else {
          type = 'EXPENSE';
        }
      }
    }

    const errors: string[] = [];
    if (!parseFlexibleDate(dateRaw)) {
      errors.push('Invalid or missing date');
    }
    if (!amount || amount <= 0) {
      errors.push('Missing or invalid amount');
    }

    return {
      dateRaw,
      description,
      merchant: merchantVal ? String(merchantVal).trim() : null,
      amount,
      type,
      paymentMethod: inferPaymentMethod(description),
      error: errors.length > 0 ? errors.join('; ') : undefined,
    };
  });
}

async function parseCsvStatement(buffer: Buffer): Promise<ParsedStatementLine[]> {
  const text = buffer.toString('utf8');
  const rows = parseCsv(text, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as Array<Record<string, unknown>>;
  return extractRecordsFromObjectRows(rows);
}

async function parseXlsxStatement(buffer: Buffer): Promise<ParsedStatementLine[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new HttpError(400, 'EMPTY_WORKBOOK', 'XLSX statement contains no worksheets.');
  }

  const headers: string[] = [];
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    headers[colNumber] = String(cell.text ?? cell.value ?? '').trim();
  });

  const records: Array<Record<string, unknown>> = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1 || records.length >= MAX_IMPORT_ROWS) return;
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    headers.forEach((header, colNumber) => {
      if (!header) return;
      const val = row.getCell(colNumber).value;
      const resolved =
        val && typeof val === 'object' && 'result' in val
          ? (val as { result: unknown }).result
          : val;
      if (resolved !== null && resolved !== undefined && String(resolved).trim() !== '') {
        hasValue = true;
      }
      obj[header] = resolved;
    });
    if (hasValue) {
      records.push(obj);
    }
  });

  return extractRecordsFromObjectRows(records);
}

async function parsePdfStatement(buffer: Buffer): Promise<ParsedStatementLine[]> {
  const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
  const rawText = Array.isArray(extracted.text)
    ? extracted.text.join('\n')
    : String(extracted.text ?? '');
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const parsedLines: ParsedStatementLine[] = [];
  const linePattern =
    /^(\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\s+(.+?)\s+(?:(CR|DR|INCOME|EXPENSE)\s+)?(?:₹|INR|Rs\.?)?\s*([+-]?[0-9][0-9,]*(?:\.[0-9]{1,2})?)(?:\s+(CR|DR))?$/i;

  for (const line of lines) {
    if (parsedLines.length >= MAX_IMPORT_ROWS) break;
    const match = linePattern.exec(line);
    if (!match) continue;
    const dateRaw = match[1] ?? '';
    const description = (match[2] ?? '').trim();
    const hint = (match[3] || match[5] || '').toUpperCase();
    const amountRaw = match[4] ?? '';
    const amount = parseNumericAmount(amountRaw);
    const type: CategoryType =
      hint === 'CR' || hint === 'INCOME' || amountRaw.startsWith('+')
        ? 'INCOME'
        : 'EXPENSE';

    parsedLines.push({
      dateRaw,
      description,
      amount,
      type,
      paymentMethod: inferPaymentMethod(description),
      error: amount ? undefined : 'Unable to parse amount',
    });
  }

  return parsedLines;
}

export class ImportsService {
  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly notificationsService?: NotificationsService,
  ) {}

  async previewStatement(
    userId: string,
    file: { originalname: string; size: number; buffer: Buffer },
    accountId?: string,
  ): Promise<ImportPreviewResponse> {
    const fileType = detectFileType(file.originalname);
    validateFileSignature(fileType, file.buffer);

    let parsedLines: ParsedStatementLine[];
    if (fileType === 'CSV') {
      parsedLines = await parseCsvStatement(file.buffer);
    } else if (fileType === 'XLSX') {
      parsedLines = await parseXlsxStatement(file.buffer);
    } else {
      parsedLines = await parsePdfStatement(file.buffer);
    }

    if (parsedLines.length === 0) {
      throw new HttpError(
        400,
        'NO_STATEMENT_ROWS',
        'No transaction rows could be extracted from the uploaded statement.',
      );
    }

    const [categories, existingTransactions] = await Promise.all([
      this.prisma.category.findMany({ where: { userId } }),
      this.prisma.transaction.findMany({
        where: { userId, ...(accountId ? { accountId } : {}) },
        select: {
          id: true,
          amount: true,
          type: true,
          transactionDate: true,
          title: true,
          externalRef: true,
        },
      }),
    ]);

    const existingRefSet = new Set(
      existingTransactions
        .map((tx) => tx.externalRef)
        .filter((ref): ref is string => Boolean(ref)),
    );
    const existingFingerprintSet = new Set(
      existingTransactions.map((tx) => {
        const day = getKolkataParts(tx.transactionDate).isoDate;
        return `${day}|${toPaise(decimalToNumber(tx.amount))}|${tx.type}`;
      }),
    );

    const categoryLookup = new Map(
      categories.map((cat) => [`${cat.type}:${cat.name.toLowerCase()}`, cat]),
    );
    const occurrenceCount = new Map<string, number>();

    const previewRows: ImportPreviewRow[] = parsedLines.map((line, index) => {
      const parsedDate = parseFlexibleDate(line.dateRaw);
      const isoDate = parsedDate
        ? parsedDate.toISOString()
        : new Date().toISOString();
      const istDay = parsedDate ? getKolkataParts(parsedDate).isoDate : 'invalid';
      const amount = line.amount ?? 0;
      const normalizedTitle = line.description.toLowerCase().replace(/\s+/g, ' ').trim();
      const baseFingerprint = `${istDay}|${amount.toFixed(2)}|${line.type}|${normalizedTitle}`;
      const occ = (occurrenceCount.get(baseFingerprint) ?? 0) + 1;
      occurrenceCount.set(baseFingerprint, occ);

      const externalRef = `import:${crypto
        .createHash('sha256')
        .update(`${baseFingerprint}|${occ}`)
        .digest('hex')
        .slice(0, 24)}`;

      const suggestedName = suggestCategoryForText(line.description, line.type);
      const matchedCategory =
        categoryLookup.get(`${line.type}:${suggestedName.toLowerCase()}`) ??
        categories.find((cat) => cat.type === line.type) ??
        null;

      const heuristicKey = `${istDay}|${toPaise(amount)}|${line.type}`;
      const matchedByRef = existingRefSet.has(externalRef);
      const matchedByHeuristic = !line.error && existingFingerprintSet.has(heuristicKey);
      const isDuplicate = matchedByRef || matchedByHeuristic;

      return {
        rowIndex: index + 1,
        transactionDate: isoDate,
        title: line.description.slice(0, 120),
        merchant: line.merchant ?? null,
        amount,
        type: line.type,
        paymentMethod: line.paymentMethod ?? 'BANK_TRANSFER',
        suggestedCategoryId: matchedCategory?.id ?? null,
        suggestedCategoryName: matchedCategory?.name ?? suggestedName,
        isDuplicate,
        duplicateReason: matchedByRef
          ? 'Already imported previously'
          : matchedByHeuristic
            ? 'Matching amount, type, and date already exists'
            : null,
        externalRef,
        error: line.error ?? null,
      };
    });

    const duplicateRows = previewRows.filter((r) => r.isDuplicate).length;
    const errorRows = previewRows.filter((r) => r.error !== null).length;
    const validRows = previewRows.filter((r) => r.error === null && !r.isDuplicate).length;

    return {
      fileName: file.originalname,
      fileType,
      totalRows: previewRows.length,
      validRows,
      duplicateRows,
      errorRows,
      rows: previewRows,
    };
  }

  async confirmImport(
    userId: string,
    input: ImportConfirmInput,
  ): Promise<ImportConfirmResponse> {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const account = await tx.account.findFirst({
          where: { id: input.accountId, userId },
        });
        if (!account) {
          throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Target account not found');
        }

        const categories = await tx.category.findMany({ where: { userId } });
        const categoryMap = new Map(categories.map((c) => [c.id, c]));

        const incomingRefs = input.rows.map((r) => r.externalRef);
        const existingWithRef = await tx.transaction.findMany({
          where: {
            userId,
            externalRef: { in: incomingRefs },
          },
          select: { externalRef: true },
        });
        const existingRefSet = new Set(
          existingWithRef.map((t) => t.externalRef).filter(Boolean),
        );

        const rowsToImport: ImportConfirmInput['rows'] = [];
        let skippedDuplicates = input.skippedDuplicateCount;

        for (const row of input.rows) {
          const category = categoryMap.get(row.categoryId);
          if (!category) {
            throw new HttpError(
              404,
              'CATEGORY_NOT_FOUND',
              `Category not found for "${row.title}"`,
            );
          }
          if (category.type !== row.type) {
            throw new HttpError(
              400,
              'CATEGORY_TYPE_MISMATCH',
              `Category "${category.name}" does not match ${row.type}`,
            );
          }
          if (existingRefSet.has(row.externalRef)) {
            skippedDuplicates += 1;
            continue;
          }
          existingRefSet.add(row.externalRef);
          rowsToImport.push(row);
        }

        const batch = await tx.importBatch.create({
          data: {
            userId,
            accountId: account.id,
            fileName: input.fileName,
            fileType: input.fileType,
            status: 'COMPLETED',
            totalRows: input.totalRows,
            importedCount: rowsToImport.length,
            skippedDuplicateCount: skippedDuplicates,
            errorCount: input.errorCount,
          },
        });

        let netDeltaPaise = 0;
        const createdTransactions: TransactionDto[] = [];

        for (const row of rowsToImport) {
          const txDate = new Date(row.transactionDate);
          if (Number.isNaN(txDate.getTime())) {
            throw new HttpError(400, 'INVALID_DATE', `Invalid date on "${row.title}"`);
          }
          const created = await tx.transaction.create({
            data: {
              userId,
              accountId: account.id,
              categoryId: row.categoryId,
              importBatchId: batch.id,
              title: row.title,
              merchant: row.merchant?.trim() || null,
              amount: toDecimalInput(row.amount),
              type: row.type,
              source: 'STATEMENT_IMPORT',
              paymentMethod: row.paymentMethod,
              transactionDate: txDate,
              notes: row.notes?.trim() || null,
              externalRef: row.externalRef,
            },
            include: TRANSACTION_INCLUDE,
          });
          const paise = toPaise(row.amount);
          netDeltaPaise += row.type === 'INCOME' ? paise : -paise;
          createdTransactions.push(toTransactionDto(created as TransactionRow));
        }

        if (netDeltaPaise !== 0) {
          const currentPaise = toPaise(decimalToNumber(account.balance));
          await tx.account.update({
            where: { id: account.id },
            data: { balance: toDecimalInput(fromPaise(currentPaise + netDeltaPaise)) },
          });
        }

        await recordAudit(tx, {
          userId,
          action: 'STATEMENT_IMPORT_CONFIRM',
          entityType: 'ImportBatch',
          entityId: batch.id,
          metadata: {
            fileName: batch.fileName,
            importedCount: batch.importedCount,
            skippedDuplicates,
          },
        });

        return {
          batch: {
            id: batch.id,
            accountId: batch.accountId,
            accountName: account.name,
            fileName: batch.fileName,
            fileType: batch.fileType as 'CSV' | 'XLSX' | 'PDF',
            status: batch.status,
            totalRows: batch.totalRows,
            importedCount: batch.importedCount,
            skippedDuplicateCount: batch.skippedDuplicateCount,
            errorCount: batch.errorCount,
            createdAt: batch.createdAt.toISOString(),
          },
          importedTransactions: createdTransactions,
          skippedDuplicates,
        };
      },
      { isolationLevel: 'Serializable' },
    );

    if (this.notificationsService) {
      const prefs = await this.notificationsService.getPreferences(userId);
      if (prefs.importCompleteEnabled) {
        await this.notificationsService.recordAlert(userId, {
          eventKey: `import:${result.batch.id}:completed`,
          type: 'IMPORT_COMPLETE',
          title: 'Statement Import Completed',
          body: `Imported ${result.batch.importedCount} transactions from ${result.batch.fileName} (${result.skippedDuplicates} duplicates skipped).`,
        });
      }
      if (prefs.duplicateAlertEnabled && result.skippedDuplicates > 0) {
        await this.notificationsService.recordAlert(userId, {
          eventKey: `import:${result.batch.id}:duplicates`,
          type: 'DUPLICATE_DETECTED',
          title: 'Duplicate Transactions Skipped',
          body: `${result.skippedDuplicates} duplicate record(s) were safely skipped during ${result.batch.fileName} import.`,
        });
      }
    }

    return result;
  }

  async getImportHistory(userId: string): Promise<ImportBatchDto[]> {
    const batches = await this.prisma.importBatch.findMany({
      where: { userId },
      include: { account: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }],
      take: 50,
    });

    return batches.map((batch) => ({
      id: batch.id,
      accountId: batch.accountId,
      accountName: batch.account.name,
      fileName: batch.fileName,
      fileType: batch.fileType as 'CSV' | 'XLSX' | 'PDF',
      status: batch.status,
      totalRows: batch.totalRows,
      importedCount: batch.importedCount,
      skippedDuplicateCount: batch.skippedDuplicateCount,
      errorCount: batch.errorCount,
      createdAt: batch.createdAt.toISOString(),
    }));
  }
}
