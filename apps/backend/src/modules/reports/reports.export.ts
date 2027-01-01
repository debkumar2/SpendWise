import {
  formatINR,
  getKolkataParts,
  type BudgetDto,
  type CategorySpendingPoint,
  type MonthlySpendingSummary,
  type TransactionDto,
} from '@spendwise/shared';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface ExportableReportBundle {
  title: string;
  periodLabel: string;
  userName: string;
  userEmail: string;
  generatedAtIso: string;
  totals: {
    income: number;
    expenses: number;
    savings: number;
    openingBalance?: number;
    closingBalance?: number;
    transactionCount: number;
  };
  categories: CategorySpendingPoint[];
  monthlyAnalysis: MonthlySpendingSummary[];
  budgets: BudgetDto[];
  transactions: TransactionDto[];
}

function formatPdfMoney(amount: number): string {
  // PDFKit built-in Helvetica lacks the Unicode ₹ glyph; render INR cleanly so glyphs never break.
  return formatINR(amount, { showDecimals: true }).replace('₹', 'INR ');
}

function formatIstDateTime(iso: string): string {
  const parts = getKolkataParts(new Date(iso));
  return `${parts.isoDate} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')} IST`;
}

export async function generateReportPdfBuffer(
  bundle: ExportableReportBundle,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 44 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Branded Header Banner
    doc.rect(44, 40, 507, 64).fill('#0F766E');
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('SpendWise Financial Report', 60, 52);
    doc
      .font('Helvetica')
      .fontSize(10)
      .text(`${bundle.title}  |  Period: ${bundle.periodLabel}`, 60, 78);

    doc.fillColor('#334155').fontSize(9);
    doc.text(
      `Account Owner: ${bundle.userName} (${bundle.userEmail})`,
      44,
      116,
    );
    doc.text(`Generated: ${formatIstDateTime(bundle.generatedAtIso)}`, 44, 129);

    // KPI Summary Cards
    const cardTop = 150;
    const cardWidth = 161;
    const kpis = [
      { label: 'Total Income', value: formatPdfMoney(bundle.totals.income), color: '#15803D' },
      { label: 'Total Expenses', value: formatPdfMoney(bundle.totals.expenses), color: '#BE123C' },
      { label: 'Net Savings', value: formatPdfMoney(bundle.totals.savings), color: '#0F766E' },
    ];
    kpis.forEach((kpi, idx) => {
      const x = 44 + idx * (cardWidth + 12);
      doc.roundedRect(x, cardTop, cardWidth, 54, 6).fillAndStroke('#F8FAFC', '#CBD5E1');
      doc.fillColor('#64748B').font('Helvetica').fontSize(9).text(kpi.label, x + 12, cardTop + 10);
      doc
        .fillColor(kpi.color)
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(kpi.value, x + 12, cardTop + 26, { width: cardWidth - 20 });
    });

    let cursorY = cardTop + 72;

    if (
      bundle.totals.openingBalance !== undefined &&
      bundle.totals.closingBalance !== undefined
    ) {
      doc
        .fillColor('#0F172A')
        .font('Helvetica')
        .fontSize(10)
        .text(
          `Opening Balance: ${formatPdfMoney(bundle.totals.openingBalance)}   |   Closing Balance: ${formatPdfMoney(bundle.totals.closingBalance)}`,
          44,
          cursorY,
        );
      cursorY += 22;
    }

    // Visual Category Bar Chart
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text('Category Expense Breakdown', 44, cursorY);
    cursorY += 18;

    if (bundle.categories.length === 0) {
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(10)
        .text('No expenses recorded in this period.', 44, cursorY);
      cursorY += 20;
    } else {
      const topCats = bundle.categories.slice(0, 8);
      const maxAmount = Math.max(...topCats.map((c) => c.amount), 1);

      for (const cat of topCats) {
        if (cursorY > 740) {
          doc.addPage();
          cursorY = 48;
        }
        doc
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(cat.categoryName, 44, cursorY, { width: 110 });
        const barWidth = Math.max(4, Math.round((cat.amount / maxAmount) * 230));
        doc.rect(160, cursorY + 2, 230, 8).fill('#E2E8F0');
        doc.rect(160, cursorY + 2, barWidth, 8).fill(cat.color || '#0F766E');
        doc
          .fillColor('#334155')
          .font('Helvetica')
          .fontSize(9)
          .text(
            `${formatPdfMoney(cat.amount)} (${cat.percentage.toFixed(1)}%)`,
            400,
            cursorY,
            { width: 150, align: 'right' },
          );
        cursorY += 18;
      }
      cursorY += 10;
    }

    // Transaction Summary Table
    if (cursorY > 700) {
      doc.addPage();
      cursorY = 48;
    }
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(
        `Transaction Summary (${bundle.transactions.length} records)`,
        44,
        cursorY,
      );
    cursorY += 18;

    const previewTx = bundle.transactions.slice(0, 40);
    if (previewTx.length === 0) {
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(10)
        .text('No transactions in this period.', 44, cursorY);
    } else {
      doc.rect(44, cursorY, 507, 18).fill('#F1F5F9');
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('Date (IST)', 50, cursorY + 5)
        .text('Title', 120, cursorY + 5)
        .text('Category', 280, cursorY + 5)
        .text('Type', 375, cursorY + 5)
        .text('Amount', 440, cursorY + 5, { width: 105, align: 'right' });
      cursorY += 22;

      for (const tx of previewTx) {
        if (cursorY > 760) {
          doc.addPage();
          cursorY = 48;
        }
        const istDate = getKolkataParts(new Date(tx.transactionDate)).isoDate;
        doc
          .fillColor('#334155')
          .font('Helvetica')
          .fontSize(8)
          .text(istDate, 50, cursorY, { width: 65 })
          .text(tx.title, 120, cursorY, { width: 155, ellipsis: true })
          .text(tx.category?.name ?? 'Transfer', 280, cursorY, {
            width: 90,
            ellipsis: true,
          })
          .text(tx.type, 375, cursorY, { width: 60 })
          .text(formatPdfMoney(tx.amount), 440, cursorY, {
            width: 105,
            align: 'right',
          });
        cursorY += 15;
      }
    }

    doc.end();
  });
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  row.alignment = { vertical: 'middle' };
}

export async function generateReportExcelBuffer(
  bundle: ExportableReportBundle,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SpendWise';
  workbook.created = new Date(bundle.generatedAtIso);

  // Worksheet 1: Financial Summary
  const summarySheet = workbook.addWorksheet('Financial Summary');
  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 28 },
    { header: 'Value', key: 'value', width: 32 },
  ];
  styleHeaderRow(summarySheet.getRow(1));
  summarySheet.addRows([
    { metric: 'Report Title', value: bundle.title },
    { metric: 'Period', value: bundle.periodLabel },
    { metric: 'Timezone', value: 'Asia/Kolkata (IST)' },
    { metric: 'Generated At', value: formatIstDateTime(bundle.generatedAtIso) },
    { metric: 'Total Income (INR)', value: bundle.totals.income },
    { metric: 'Total Expenses (INR)', value: bundle.totals.expenses },
    { metric: 'Net Savings (INR)', value: bundle.totals.savings },
    ...(bundle.totals.openingBalance !== undefined
      ? [{ metric: 'Opening Balance (INR)', value: bundle.totals.openingBalance }]
      : []),
    ...(bundle.totals.closingBalance !== undefined
      ? [{ metric: 'Closing Balance (INR)', value: bundle.totals.closingBalance }]
      : []),
    { metric: 'Transaction Count', value: bundle.totals.transactionCount },
  ]);

  // Worksheet 2: Transactions
  const txSheet = workbook.addWorksheet('Transactions');
  txSheet.columns = [
    { header: 'Date (IST)', key: 'date', width: 14 },
    { header: 'Title', key: 'title', width: 28 },
    { header: 'Merchant', key: 'merchant', width: 20 },
    { header: 'Type', key: 'type', width: 12 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Account', key: 'account', width: 20 },
    { header: 'Payment Method', key: 'paymentMethod', width: 16 },
    { header: 'Source', key: 'source', width: 18 },
    { header: 'Amount (INR)', key: 'amount', width: 16 },
    { header: 'Notes', key: 'notes', width: 28 },
  ];
  styleHeaderRow(txSheet.getRow(1));
  for (const tx of bundle.transactions) {
    txSheet.addRow({
      date: getKolkataParts(new Date(tx.transactionDate)).isoDate,
      title: tx.title,
      merchant: tx.merchant ?? '',
      type: tx.type,
      category: tx.category?.name ?? 'Transfer',
      account: tx.transferAccount
        ? `${tx.account.name} -> ${tx.transferAccount.name}`
        : tx.account.name,
      paymentMethod: tx.paymentMethod,
      source: tx.source,
      amount: tx.amount,
      notes: tx.notes ?? '',
    });
  }

  // Worksheet 3: Category Breakdown
  const catSheet = workbook.addWorksheet('Category Breakdown');
  catSheet.columns = [
    { header: 'Category', key: 'category', width: 24 },
    { header: 'Total Spent (INR)', key: 'amount', width: 18 },
    { header: 'Share (%)', key: 'percentage', width: 14 },
  ];
  styleHeaderRow(catSheet.getRow(1));
  for (const cat of bundle.categories) {
    catSheet.addRow({
      category: cat.categoryName,
      amount: cat.amount,
      percentage: cat.percentage,
    });
  }

  // Worksheet 4: Monthly Analysis
  const monthlySheet = workbook.addWorksheet('Monthly Analysis');
  monthlySheet.columns = [
    { header: 'Month', key: 'month', width: 18 },
    { header: 'Income (INR)', key: 'income', width: 16 },
    { header: 'Expenses (INR)', key: 'expense', width: 16 },
    { header: 'Net Savings (INR)', key: 'net', width: 18 },
  ];
  styleHeaderRow(monthlySheet.getRow(1));
  for (const row of bundle.monthlyAnalysis) {
    monthlySheet.addRow({
      month: row.label,
      income: row.income,
      expense: row.expense,
      net: row.net,
    });
  }

  // Worksheet 5: Budget Summary
  const budgetSheet = workbook.addWorksheet('Budget Summary');
  budgetSheet.columns = [
    { header: 'Scope', key: 'scope', width: 24 },
    { header: 'Period', key: 'period', width: 16 },
    { header: 'Base Limit (INR)', key: 'limit', width: 16 },
    { header: 'Rollover (INR)', key: 'rollover', width: 16 },
    { header: 'Effective Limit (INR)', key: 'effective', width: 18 },
    { header: 'Spent (INR)', key: 'spent', width: 16 },
    { header: 'Remaining (INR)', key: 'remaining', width: 16 },
    { header: 'Utilization (%)', key: 'utilization', width: 16 },
    { header: 'Alert', key: 'alert', width: 14 },
  ];
  styleHeaderRow(budgetSheet.getRow(1));
  for (const budget of bundle.budgets) {
    budgetSheet.addRow({
      scope: budget.categoryName ?? 'Overall',
      period: `${budget.periodType} (${budget.periodKey})`,
      limit: budget.limitAmount,
      rollover: budget.rolloverAmount,
      effective: budget.effectiveLimitAmount,
      spent: budget.spentAmount,
      remaining: budget.remainingAmount,
      utilization: budget.utilizationPercent,
      alert: budget.alertLevel,
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
