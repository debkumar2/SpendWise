import {
  customReportQuerySchema,
  exportReportQuerySchema,
  monthlyReportQuerySchema,
  quarterlyReportQuerySchema,
  yearlyReportQuerySchema,
  type CustomReportQuery,
  type ExportReportQuery,
  type MonthlyReportQuery,
  type QuarterlyReportQuery,
  type YearlyReportQuery,
} from '@spendwise/shared';
import { Router, type RequestHandler } from 'express';
import { getAuthContext } from '../../middleware/auth.js';
import { getValidatedQuery, validateQuery } from '../../middleware/validate.js';
import type { AuthService } from '../auth/auth.service.js';
import type { BudgetsService } from '../budgets/budgets.service.js';
import {
  generateReportExcelBuffer,
  generateReportPdfBuffer,
  type ExportableReportBundle,
} from './reports.export.js';
import type { ReportsService } from './reports.service.js';

async function buildExportBundle(
  userId: string,
  query: ExportReportQuery,
  reportsService: ReportsService,
  budgetsService: BudgetsService,
  authService: AuthService,
): Promise<{ bundle: ExportableReportBundle; fileStem: string }> {
  const user = await authService.getCurrentUser(userId);
  const budgetsSummary = await budgetsService.getBudgetsSummary(
    userId,
    query.month,
    query.year,
    query.periodType === 'quarterly'
      ? 'QUARTERLY'
      : query.periodType === 'yearly'
        ? 'YEARLY'
        : 'MONTHLY',
    query.quarter,
  );
  const budgets = [
    ...(budgetsSummary.overallBudget ? [budgetsSummary.overallBudget] : []),
    ...budgetsSummary.categoryBudgets,
  ];

  if (query.periodType === 'quarterly') {
    const report = await reportsService.getQuarterlyReport(
      userId,
      query.quarter,
      query.year,
    );
    return {
      fileStem: `spendwise-quarterly-Q${report.quarter}-${report.year}`,
      bundle: {
        title: 'Quarterly Financial Report',
        periodLabel: report.periodLabel,
        userName: user.name,
        userEmail: user.email,
        generatedAtIso: report.generatedAt,
        totals: report.totals,
        categories: report.categoryBreakdown,
        monthlyAnalysis: report.monthlyComparison,
        budgets,
        transactions: report.transactions,
      },
    };
  }

  if (query.periodType === 'yearly') {
    const report = await reportsService.getYearlyReport(userId, query.year);
    const custom = await reportsService.getCustomReport(userId, {
      startDate: `${report.year}-01-01`,
      endDate: `${report.year}-12-31`,
    });
    return {
      fileStem: `spendwise-yearly-${report.year}`,
      bundle: {
        title: 'Yearly Financial Report',
        periodLabel: report.periodLabel,
        userName: user.name,
        userEmail: user.email,
        generatedAtIso: report.generatedAt,
        totals: report.totals,
        categories: report.topSpendingCategories,
        monthlyAnalysis: report.monthlyComparison,
        budgets,
        transactions: custom.transactions,
      },
    };
  }

  if (query.periodType === 'custom') {
    const report = await reportsService.getCustomReport(userId, {
      startDate: query.startDate,
      endDate: query.endDate,
      type: query.type,
      categoryId: query.categoryId,
      accountId: query.accountId,
    });
    return {
      fileStem: 'spendwise-custom-report',
      bundle: {
        title: 'Custom Financial Report',
        periodLabel: `${report.startDate.slice(0, 10)} to ${report.endDate.slice(0, 10)}`,
        userName: user.name,
        userEmail: user.email,
        generatedAtIso: report.generatedAt,
        totals: report.totals,
        categories: report.categoryBreakdown,
        monthlyAnalysis: [],
        budgets,
        transactions: report.transactions,
      },
    };
  }

  const report = await reportsService.getMonthlyReport(userId, query.month, query.year);
  return {
    fileStem: `spendwise-monthly-${report.year}-${String(report.month).padStart(2, '0')}`,
    bundle: {
      title: 'Monthly Financial Report',
      periodLabel: report.periodLabel,
      userName: user.name,
      userEmail: user.email,
      generatedAtIso: report.generatedAt,
      totals: report.totals,
      categories: report.categoryBreakdown,
      monthlyAnalysis: [
        {
          monthKey: `${report.year}-${String(report.month).padStart(2, '0')}`,
          label: report.periodLabel,
          income: report.totals.income,
          expense: report.totals.expenses,
          net: report.totals.savings,
        },
      ],
      budgets,
      transactions: report.transactions,
    },
  };
}

export function createReportsRouter(
  reportsService: ReportsService,
  budgetsService: BudgetsService,
  authService: AuthService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/monthly', validateQuery(monthlyReportQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<MonthlyReportQuery>(res);
    const report = await reportsService.getMonthlyReport(userId, query.month, query.year);
    res.status(200).json(report);
  });

  router.get(
    '/quarterly',
    validateQuery(quarterlyReportQuerySchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const query = getValidatedQuery<QuarterlyReportQuery>(res);
      const report = await reportsService.getQuarterlyReport(
        userId,
        query.quarter,
        query.year,
      );
      res.status(200).json(report);
    },
  );

  router.get('/yearly', validateQuery(yearlyReportQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<YearlyReportQuery>(res);
    const report = await reportsService.getYearlyReport(userId, query.year);
    res.status(200).json(report);
  });

  router.get('/custom', validateQuery(customReportQuerySchema), async (_req, res) => {
    const { userId } = getAuthContext(res);
    const query = getValidatedQuery<CustomReportQuery>(res);
    const report = await reportsService.getCustomReport(userId, query);
    res.status(200).json(report);
  });

  router.get(
    '/export/pdf',
    validateQuery(exportReportQuerySchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const query = getValidatedQuery<ExportReportQuery>(res);
      const { bundle, fileStem } = await buildExportBundle(
        userId,
        query,
        reportsService,
        budgetsService,
        authService,
      );
      const buffer = await generateReportPdfBuffer(bundle);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileStem}.pdf"`);
      res.status(200).send(buffer);
    },
  );

  router.get(
    '/export/xlsx',
    validateQuery(exportReportQuerySchema),
    async (_req, res) => {
      const { userId } = getAuthContext(res);
      const query = getValidatedQuery<ExportReportQuery>(res);
      const { bundle, fileStem } = await buildExportBundle(
        userId,
        query,
        reportsService,
        budgetsService,
        authService,
      );
      const buffer = await generateReportExcelBuffer(bundle);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileStem}.xlsx"`);
      res.status(200).send(buffer);
    },
  );

  return router;
}
