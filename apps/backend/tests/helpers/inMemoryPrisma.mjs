import crypto from 'node:crypto';
import { Prisma } from '../../dist/generated/prisma/client.js';

function cloneDecimal(d) {
  return new Prisma.Decimal(d.toString());
}

function cloneState(state) {
  return {
    users: state.users.map((r) => ({ ...r })),
    refreshTokens: state.refreshTokens.map((r) => ({
      ...r,
      expiresAt: new Date(r.expiresAt.getTime()),
      revokedAt: r.revokedAt ? new Date(r.revokedAt.getTime()) : null,
    })),
    accounts: state.accounts.map((r) => ({
      ...r,
      balance: cloneDecimal(r.balance),
    })),
    categories: state.categories.map((r) => ({ ...r })),
    transactions: state.transactions.map((r) => ({
      ...r,
      amount: cloneDecimal(r.amount),
      transactionDate: new Date(r.transactionDate.getTime()),
    })),
    budgets: state.budgets.map((r) => ({
      ...r,
      amount: cloneDecimal(r.amount),
    })),
    recurringRules: state.recurringRules.map((r) => ({
      ...r,
      amount: cloneDecimal(r.amount),
      startDate: new Date(r.startDate.getTime()),
      nextDueDate: new Date(r.nextDueDate.getTime()),
      lastProcessedDate: r.lastProcessedDate
        ? new Date(r.lastProcessedDate.getTime())
        : null,
    })),
    importBatches: state.importBatches.map((r) => ({ ...r })),
    notificationPreferences: state.notificationPreferences.map((r) => ({
      ...r,
      largeTransactionThreshold: cloneDecimal(r.largeTransactionThreshold),
    })),
    notificationEventLogs: state.notificationEventLogs.map((r) => ({
      ...r,
      readAt: r.readAt ? new Date(r.readAt.getTime()) : null,
    })),
    auditLogs: state.auditLogs.map((r) => ({ ...r })),
  };
}

function makeUniqueError() {
  const err = new Error('Unique constraint failed');
  err.code = 'P2002';
  return err;
}

function isDecimalLike(val) {
  return (
    val instanceof Prisma.Decimal ||
    (typeof val === 'object' &&
      val !== null &&
      typeof val.toNumber === 'function' &&
      typeof val.toFixed === 'function')
  );
}

function matchesWhere(row, where, state) {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesWhere(row, sub, state))) return false;
      continue;
    }
    if (key === 'AND' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesWhere(row, sub, state))) return false;
      continue;
    }
    const val = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date) && !isDecimalLike(cond)) {
      if ('in' in cond && Array.isArray(cond.in)) {
        if (!cond.in.includes(val)) return false;
        continue;
      }
      if ('contains' in cond) {
        const hay = String(val ?? '');
        const needle = String(cond.contains);
        if (cond.mode === 'insensitive') {
          if (!hay.toLowerCase().includes(needle.toLowerCase())) return false;
        } else if (!hay.includes(needle)) {
          return false;
        }
        continue;
      }
      if ('gte' in cond || 'lte' in cond || 'lt' in cond || 'gt' in cond) {
        const t = val instanceof Date ? val.getTime() : Number(val);
        if (
          cond.gte !== undefined &&
          t < (cond.gte instanceof Date ? cond.gte.getTime() : Number(cond.gte))
        ) {
          return false;
        }
        if (
          cond.gt !== undefined &&
          t <= (cond.gt instanceof Date ? cond.gt.getTime() : Number(cond.gt))
        ) {
          return false;
        }
        if (
          cond.lte !== undefined &&
          t > (cond.lte instanceof Date ? cond.lte.getTime() : Number(cond.lte))
        ) {
          return false;
        }
        if (
          cond.lt !== undefined &&
          t >= (cond.lt instanceof Date ? cond.lt.getTime() : Number(cond.lt))
        ) {
          return false;
        }
        continue;
      }
    }
    if (isDecimalLike(val) || isDecimalLike(cond)) {
      if (Number(val) !== Number(cond)) return false;
      continue;
    }
    if (val instanceof Date && cond instanceof Date) {
      if (val.getTime() !== cond.getTime()) return false;
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

function sortRows(rows, orderBy) {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      for (const [field, dir] of Object.entries(spec)) {
        const av = a[field];
        const bv = b[field];
        let cmp = 0;
        if (av === null && bv === null) {
          cmp = 0;
        } else if (av === null) {
          cmp = -1;
        } else if (bv === null) {
          cmp = 1;
        } else if (av instanceof Date && bv instanceof Date) {
          cmp = av.getTime() - bv.getTime();
        } else if (typeof av === 'boolean' && typeof bv === 'boolean') {
          cmp = Number(av) - Number(bv);
        } else if (
          (typeof av === 'number' || isDecimalLike(av)) &&
          (typeof bv === 'number' || isDecimalLike(bv))
        ) {
          cmp = Number(av) - Number(bv);
        } else {
          cmp = String(av).localeCompare(String(bv));
        }
        if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

function applySelectOrInclude(row, args, state, table) {
  const out = { ...row };
  if (args?.include) {
    if (table === 'accounts' && args.include._count?.select?.transactions) {
      out._count = {
        transactions: state.transactions.filter((t) => t.accountId === row.id).length,
      };
    }
    if (table === 'refreshTokens' && args.include.user) {
      out.user = state.users.find((u) => u.id === row.userId) ?? null;
    }
    if (table === 'transactions') {
      if (args.include.account) {
        const acc = state.accounts.find((a) => a.id === row.accountId) ?? null;
        out.account = acc ? { id: acc.id, name: acc.name, type: acc.type } : null;
      }
      if (args.include.transferAccount) {
        const tAcc = row.transferAccountId
          ? state.accounts.find((a) => a.id === row.transferAccountId) ?? null
          : null;
        out.transferAccount = tAcc
          ? { id: tAcc.id, name: tAcc.name, type: tAcc.type }
          : null;
      }
      if (args.include.category) {
        const cat = row.categoryId
          ? state.categories.find((c) => c.id === row.categoryId) ?? null
          : null;
        out.category = cat
          ? { id: cat.id, name: cat.name, type: cat.type, icon: cat.icon, color: cat.color }
          : null;
      }
    }
    if (table === 'budgets' && args.include.category) {
      const cat = row.categoryId
        ? state.categories.find((c) => c.id === row.categoryId) ?? null
        : null;
      out.category = cat
        ? { id: cat.id, name: cat.name, icon: cat.icon, color: cat.color }
        : null;
    }
    if (table === 'recurringRules') {
      if (args.include.account) {
        const acc = state.accounts.find((a) => a.id === row.accountId) ?? null;
        out.account = acc ? { id: acc.id, name: acc.name } : null;
      }
      if (args.include.category) {
        const cat = state.categories.find((c) => c.id === row.categoryId) ?? null;
        out.category = cat
          ? { id: cat.id, name: cat.name, icon: cat.icon, color: cat.color }
          : null;
      }
    }
    if (table === 'importBatches' && args.include.account) {
      const acc = state.accounts.find((a) => a.id === row.accountId) ?? null;
      out.account = acc ? { name: acc.name } : { name: 'Unknown' };
    }
  }
  if (args?.select) {
    const selected = {};
    for (const [k, v] of Object.entries(args.select)) {
      if (!v) continue;
      if (k === 'category' && table === 'transactions') {
        const cat = row.categoryId
          ? state.categories.find((c) => c.id === row.categoryId) ?? null
          : null;
        selected.category = cat
          ? { id: cat.id, name: cat.name, icon: cat.icon, color: cat.color }
          : null;
      } else {
        selected[k] = out[k];
      }
    }
    return selected;
  }
  return out;
}

export function createInMemoryPrisma() {
  let state = {
    users: [],
    refreshTokens: [],
    accounts: [],
    categories: [],
    transactions: [],
    budgets: [],
    recurringRules: [],
    importBatches: [],
    notificationPreferences: [],
    notificationEventLogs: [],
    auditLogs: [],
  };

  function buildClient(getState) {
    return {
      user: {
        async findUnique({ where }) {
          const s = getState();
          return (
            s.users.find((u) =>
              where.id ? u.id === where.id : u.email === where.email,
            ) ?? null
          );
        },
        async create({ data }) {
          const s = getState();
          if (s.users.some((u) => u.email === data.email)) throw makeUniqueError();
          const now = new Date();
          const user = {
            id: crypto.randomUUID(),
            name: data.name,
            email: data.email,
            passwordHash: data.passwordHash,
            currency: data.currency ?? 'INR',
            createdAt: now,
            updatedAt: now,
          };
          s.users.push(user);
          return { ...user };
        },
        async delete({ where }) {
          const s = getState();
          const idx = s.users.findIndex((u) => u.id === where.id);
          if (idx === -1) throw new Error('User not found');
          const [removed] = s.users.splice(idx, 1);
          return removed;
        },
      },
      refreshToken: {
        async findUnique(args) {
          const s = getState();
          const row = s.refreshTokens.find((r) =>
            args.where.id
              ? r.id === args.where.id
              : r.tokenHash === args.where.tokenHash,
          );
          return row ? applySelectOrInclude(row, args, s, 'refreshTokens') : null;
        },
        async create({ data }) {
          const s = getState();
          if (s.refreshTokens.some((r) => r.tokenHash === data.tokenHash)) {
            throw makeUniqueError();
          }
          const now = new Date();
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            tokenHash: data.tokenHash,
            deviceInfo: data.deviceInfo ?? null,
            expiresAt: new Date(data.expiresAt),
            revokedAt: data.revokedAt ? new Date(data.revokedAt) : null,
            createdAt: now,
          };
          s.refreshTokens.push(row);
          return { ...row };
        },
        async update({ where, data }) {
          const s = getState();
          const row = s.refreshTokens.find((r) => r.id === where.id);
          if (!row) throw new Error('RefreshToken not found');
          if (data.revokedAt !== undefined) row.revokedAt = data.revokedAt;
          return { ...row };
        },
        async updateMany({ where, data }) {
          const s = getState();
          let count = 0;
          for (const row of s.refreshTokens) {
            if (matchesWhere(row, where, s)) {
              if (data.revokedAt !== undefined) row.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.refreshTokens.length;
          s.refreshTokens = s.refreshTokens.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.refreshTokens.length };
        },
      },
      account: {
        async findMany(args = {}) {
          const s = getState();
          const rows = sortRows(
            s.accounts.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          return rows.map((r) => applySelectOrInclude(r, args, s, 'accounts'));
        },
        async findFirst(args = {}) {
          const s = getState();
          const row = s.accounts.find((r) => matchesWhere(r, args.where, s));
          return row ? applySelectOrInclude(row, args, s, 'accounts') : null;
        },
        async create({ data, include }) {
          const s = getState();
          if (s.accounts.some((a) => a.userId === data.userId && a.name === data.name)) {
            throw makeUniqueError();
          }
          const now = new Date();
          const acc = {
            id: crypto.randomUUID(),
            userId: data.userId,
            name: data.name,
            type: data.type,
            balance: cloneDecimal(data.balance ?? 0),
            institution: data.institution ?? null,
            createdAt: now,
            updatedAt: now,
          };
          s.accounts.push(acc);
          return applySelectOrInclude(acc, { include }, s, 'accounts');
        },
        async update({ where, data, include }) {
          const s = getState();
          const acc = s.accounts.find((a) => a.id === where.id);
          if (!acc) throw new Error('Account not found');
          if (data.name !== undefined) acc.name = data.name;
          if (data.type !== undefined) acc.type = data.type;
          if (data.institution !== undefined) acc.institution = data.institution;
          if (data.balance !== undefined) {
            if (typeof data.balance === 'object' && data.balance !== null && 'increment' in data.balance) {
              acc.balance = acc.balance.plus(cloneDecimal(data.balance.increment));
            } else if (typeof data.balance === 'object' && data.balance !== null && 'decrement' in data.balance) {
              acc.balance = acc.balance.minus(cloneDecimal(data.balance.decrement));
            } else {
              acc.balance = cloneDecimal(data.balance);
            }
          }
          acc.updatedAt = new Date();
          return applySelectOrInclude(acc, { include }, s, 'accounts');
        },
        async delete({ where }) {
          const s = getState();
          const idx = s.accounts.findIndex((a) => a.id === where.id);
          if (idx === -1) throw new Error('Account not found');
          const [removed] = s.accounts.splice(idx, 1);
          return removed;
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.accounts.length;
          s.accounts = s.accounts.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.accounts.length };
        },
      },
      category: {
        async findMany(args = {}) {
          const s = getState();
          const rows = sortRows(
            s.categories.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          return rows.map((r) => ({ ...r }));
        },
        async findFirst(args = {}) {
          const s = getState();
          const row = s.categories.find((r) => matchesWhere(r, args.where, s));
          return row ? { ...row } : null;
        },
        async createMany({ data }) {
          const s = getState();
          const now = new Date();
          for (const item of data) {
            if (
              s.categories.some(
                (c) =>
                  c.userId === item.userId && c.type === item.type && c.name === item.name,
              )
            ) {
              throw makeUniqueError();
            }
            s.categories.push({
              id: crypto.randomUUID(),
              userId: item.userId,
              name: item.name,
              type: item.type,
              icon: item.icon,
              color: item.color,
              isDefault: Boolean(item.isDefault),
              createdAt: now,
              updatedAt: now,
            });
          }
          return { count: data.length };
        },
        async create({ data }) {
          const s = getState();
          if (
            s.categories.some(
              (c) =>
                c.userId === data.userId && c.type === data.type && c.name === data.name,
            )
          ) {
            throw makeUniqueError();
          }
          const now = new Date();
          const cat = {
            id: crypto.randomUUID(),
            userId: data.userId,
            name: data.name,
            type: data.type,
            icon: data.icon,
            color: data.color,
            isDefault: Boolean(data.isDefault),
            createdAt: now,
            updatedAt: now,
          };
          s.categories.push(cat);
          return { ...cat };
        },
        async update({ where, data }) {
          const s = getState();
          const cat = s.categories.find((c) => c.id === where.id);
          if (!cat) throw new Error('Category not found');
          if (data.name !== undefined) cat.name = data.name;
          if (data.icon !== undefined) cat.icon = data.icon;
          if (data.color !== undefined) cat.color = data.color;
          cat.updatedAt = new Date();
          return { ...cat };
        },
        async delete({ where }) {
          const s = getState();
          const idx = s.categories.findIndex((c) => c.id === where.id);
          if (idx === -1) throw new Error('Category not found');
          const [removed] = s.categories.splice(idx, 1);
          return removed;
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.categories.length;
          s.categories = s.categories.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.categories.length };
        },
      },
      transaction: {
        async count({ where } = {}) {
          const s = getState();
          return s.transactions.filter((r) => matchesWhere(r, where, s)).length;
        },
        async findMany(args = {}) {
          const s = getState();
          let rows = sortRows(
            s.transactions.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          if (args.skip) rows = rows.slice(args.skip);
          if (args.take !== undefined) rows = rows.slice(0, args.take);
          return rows.map((r) => applySelectOrInclude(r, args, s, 'transactions'));
        },
        async findFirst(args = {}) {
          const s = getState();
          const row = s.transactions.find((r) => matchesWhere(r, args.where, s));
          return row ? applySelectOrInclude(row, args, s, 'transactions') : null;
        },
        async create({ data, include }) {
          const s = getState();
          if (
            data.externalRef &&
            s.transactions.some(
              (t) => t.userId === data.userId && t.externalRef === data.externalRef,
            )
          ) {
            throw makeUniqueError();
          }
          const now = new Date();
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            accountId: data.accountId,
            transferAccountId: data.transferAccountId ?? null,
            categoryId: data.categoryId ?? null,
            recurringRuleId: data.recurringRuleId ?? null,
            importBatchId: data.importBatchId ?? null,
            title: data.title,
            merchant: data.merchant ?? null,
            amount: cloneDecimal(data.amount),
            type: data.type,
            source: data.source ?? 'MANUAL',
            paymentMethod: data.paymentMethod,
            transactionDate: new Date(data.transactionDate),
            notes: data.notes ?? null,
            externalRef: data.externalRef ?? null,
            createdAt: now,
            updatedAt: now,
          };
          s.transactions.push(row);
          return applySelectOrInclude(row, { include }, s, 'transactions');
        },
        async update({ where, data, include }) {
          const s = getState();
          const row = s.transactions.find((t) => t.id === where.id);
          if (!row) throw new Error('Transaction not found');
          if (data.title !== undefined) row.title = data.title;
          if (data.merchant !== undefined) row.merchant = data.merchant;
          if (data.amount !== undefined) row.amount = cloneDecimal(data.amount);
          if (data.type !== undefined) row.type = data.type;
          if (data.categoryId !== undefined) row.categoryId = data.categoryId;
          if (data.accountId !== undefined) row.accountId = data.accountId;
          if (data.transferAccountId !== undefined) row.transferAccountId = data.transferAccountId;
          if (data.paymentMethod !== undefined) row.paymentMethod = data.paymentMethod;
          if (data.transactionDate !== undefined) row.transactionDate = new Date(data.transactionDate);
          if (data.notes !== undefined) row.notes = data.notes;
          row.updatedAt = new Date();
          return applySelectOrInclude(row, { include }, s, 'transactions');
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.transactions.length;
          s.transactions = s.transactions.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.transactions.length };
        },
      },
      budget: {
        async findMany(args = {}) {
          const s = getState();
          const rows = sortRows(
            s.budgets.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          return rows.map((r) => applySelectOrInclude(r, args, s, 'budgets'));
        },
        async findFirst(args = {}) {
          const s = getState();
          const row = s.budgets.find((r) => matchesWhere(r, args.where, s));
          return row ? applySelectOrInclude(row, args, s, 'budgets') : null;
        },
        async createMany({ data }) {
          const s = getState();
          const now = new Date();
          for (const item of data) {
            s.budgets.push({
              id: crypto.randomUUID(),
              userId: item.userId,
              categoryId: item.categoryId ?? null,
              scopeKey: item.scopeKey,
              periodType: item.periodType ?? 'MONTHLY',
              periodKey: item.periodKey ?? `${item.year}-${String(item.month).padStart(2, '0')}`,
              month: item.month,
              year: item.year,
              amount: cloneDecimal(item.amount),
              rolloverEnabled: Boolean(item.rolloverEnabled),
              createdAt: now,
              updatedAt: now,
            });
          }
          return { count: data.length };
        },
        async create({ data, include }) {
          const s = getState();
          const now = new Date();
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            categoryId: data.categoryId ?? null,
            scopeKey: data.scopeKey,
            periodType: data.periodType ?? 'MONTHLY',
            periodKey: data.periodKey,
            month: data.month,
            year: data.year,
            amount: cloneDecimal(data.amount),
            rolloverEnabled: Boolean(data.rolloverEnabled),
            createdAt: now,
            updatedAt: now,
          };
          s.budgets.push(row);
          return applySelectOrInclude(row, { include }, s, 'budgets');
        },
        async upsert({ where, create, update, include }) {
          const s = getState();
          const k = where.userId_periodType_periodKey_scopeKey;
          let existing = s.budgets.find(
            (b) =>
              b.userId === k.userId &&
              b.periodType === k.periodType &&
              b.periodKey === k.periodKey &&
              b.scopeKey === k.scopeKey,
          );
          const now = new Date();
          if (existing) {
            if (update.amount !== undefined) existing.amount = cloneDecimal(update.amount);
            if (update.rolloverEnabled !== undefined) existing.rolloverEnabled = Boolean(update.rolloverEnabled);
            existing.updatedAt = now;
          } else {
            existing = {
              id: crypto.randomUUID(),
              userId: create.userId,
              categoryId: create.categoryId ?? null,
              scopeKey: create.scopeKey,
              periodType: create.periodType ?? 'MONTHLY',
              periodKey: create.periodKey,
              month: create.month,
              year: create.year,
              amount: cloneDecimal(create.amount),
              rolloverEnabled: Boolean(create.rolloverEnabled),
              createdAt: now,
              updatedAt: now,
            };
            s.budgets.push(existing);
          }
          return applySelectOrInclude(existing, { include }, s, 'budgets');
        },
        async update({ where, data, include }) {
          const s = getState();
          const row = s.budgets.find((b) => b.id === where.id);
          if (!row) throw new Error('Budget not found');
          if (data.amount !== undefined) row.amount = cloneDecimal(data.amount);
          if (data.rolloverEnabled !== undefined) row.rolloverEnabled = Boolean(data.rolloverEnabled);
          row.updatedAt = new Date();
          return applySelectOrInclude(row, { include }, s, 'budgets');
        },
        async delete({ where }) {
          const s = getState();
          const idx = s.budgets.findIndex((b) => b.id === where.id);
          if (idx === -1) throw new Error('Budget not found');
          const [removed] = s.budgets.splice(idx, 1);
          return removed;
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.budgets.length;
          s.budgets = s.budgets.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.budgets.length };
        },
      },
      recurringRule: {
        async count({ where } = {}) {
          const s = getState();
          return s.recurringRules.filter((r) => matchesWhere(r, where, s)).length;
        },
        async findMany(args = {}) {
          const s = getState();
          const rows = sortRows(
            s.recurringRules.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          return rows.map((r) => applySelectOrInclude(r, args, s, 'recurringRules'));
        },
        async findFirst(args = {}) {
          const s = getState();
          const row = s.recurringRules.find((r) => matchesWhere(r, args.where, s));
          return row ? applySelectOrInclude(row, args, s, 'recurringRules') : null;
        },
        async create({ data, include }) {
          const s = getState();
          const now = new Date();
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            accountId: data.accountId,
            categoryId: data.categoryId,
            title: data.title,
            merchant: data.merchant ?? null,
            amount: cloneDecimal(data.amount),
            type: data.type,
            paymentMethod: data.paymentMethod,
            frequency: data.frequency,
            startDate: new Date(data.startDate),
            nextDueDate: new Date(data.nextDueDate),
            lastProcessedDate: data.lastProcessedDate
              ? new Date(data.lastProcessedDate)
              : null,
            isPaused: Boolean(data.isPaused),
            notes: data.notes ?? null,
            createdAt: now,
            updatedAt: now,
          };
          s.recurringRules.push(row);
          return applySelectOrInclude(row, { include }, s, 'recurringRules');
        },
        async update({ where, data, include }) {
          const s = getState();
          const row = s.recurringRules.find((r) => r.id === where.id);
          if (!row) throw new Error('RecurringRule not found');
          if (data.title !== undefined) row.title = data.title;
          if (data.merchant !== undefined) row.merchant = data.merchant;
          if (data.amount !== undefined) row.amount = cloneDecimal(data.amount);
          if (data.type !== undefined) row.type = data.type;
          if (data.accountId !== undefined) row.accountId = data.accountId;
          if (data.categoryId !== undefined) row.categoryId = data.categoryId;
          if (data.paymentMethod !== undefined) row.paymentMethod = data.paymentMethod;
          if (data.frequency !== undefined) row.frequency = data.frequency;
          if (data.nextDueDate !== undefined) row.nextDueDate = new Date(data.nextDueDate);
          if (data.lastProcessedDate !== undefined) {
            row.lastProcessedDate = data.lastProcessedDate
              ? new Date(data.lastProcessedDate)
              : null;
          }
          if (data.isPaused !== undefined) row.isPaused = Boolean(data.isPaused);
          if (data.notes !== undefined) row.notes = data.notes;
          row.updatedAt = new Date();
          return applySelectOrInclude(row, { include }, s, 'recurringRules');
        },
        async delete({ where }) {
          const s = getState();
          const idx = s.recurringRules.findIndex((r) => r.id === where.id);
          if (idx === -1) throw new Error('RecurringRule not found');
          const [removed] = s.recurringRules.splice(idx, 1);
          return removed;
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.recurringRules.length;
          s.recurringRules = s.recurringRules.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.recurringRules.length };
        },
      },
      importBatch: {
        async findMany(args = {}) {
          const s = getState();
          let rows = sortRows(
            s.importBatches.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          if (args.take !== undefined) rows = rows.slice(0, args.take);
          return rows.map((r) => applySelectOrInclude(r, args, s, 'importBatches'));
        },
        async create({ data }) {
          const s = getState();
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            accountId: data.accountId,
            fileName: data.fileName,
            fileType: data.fileType,
            status: data.status ?? 'COMPLETED',
            totalRows: data.totalRows,
            importedCount: data.importedCount,
            skippedDuplicateCount: data.skippedDuplicateCount,
            errorCount: data.errorCount,
            createdAt: new Date(),
          };
          s.importBatches.push(row);
          return { ...row };
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.importBatches.length;
          s.importBatches = s.importBatches.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.importBatches.length };
        },
      },
      notificationPreference: {
        async findUnique({ where }) {
          const s = getState();
          const row = s.notificationPreferences.find((p) =>
            where.id ? p.id === where.id : p.userId === where.userId,
          );
          return row ? { ...row } : null;
        },
        async create({ data }) {
          const s = getState();
          if (s.notificationPreferences.some((p) => p.userId === data.userId)) {
            throw makeUniqueError();
          }
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            budget80Enabled: data.budget80Enabled ?? true,
            budget100Enabled: data.budget100Enabled ?? true,
            budgetExceededEnabled: data.budgetExceededEnabled ?? true,
            recurringReminderEnabled: data.recurringReminderEnabled ?? true,
            largeTransactionEnabled: data.largeTransactionEnabled ?? true,
            largeTransactionThreshold: cloneDecimal(data.largeTransactionThreshold ?? 5000),
            monthlyReportEnabled: data.monthlyReportEnabled ?? true,
            importCompleteEnabled: data.importCompleteEnabled ?? true,
            duplicateAlertEnabled: data.duplicateAlertEnabled ?? true,
            upiDetectionEnabled: data.upiDetectionEnabled ?? false,
            updatedAt: new Date(),
          };
          s.notificationPreferences.push(row);
          return { ...row };
        },
        async update({ where, data }) {
          const s = getState();
          const row = s.notificationPreferences.find((p) =>
            where.id ? p.id === where.id : p.userId === where.userId,
          );
          if (!row) throw new Error('NotificationPreference not found');
          Object.assign(row, {
            ...(data.budget80Enabled !== undefined ? { budget80Enabled: data.budget80Enabled } : {}),
            ...(data.budget100Enabled !== undefined ? { budget100Enabled: data.budget100Enabled } : {}),
            ...(data.budgetExceededEnabled !== undefined ? { budgetExceededEnabled: data.budgetExceededEnabled } : {}),
            ...(data.recurringReminderEnabled !== undefined ? { recurringReminderEnabled: data.recurringReminderEnabled } : {}),
            ...(data.largeTransactionEnabled !== undefined ? { largeTransactionEnabled: data.largeTransactionEnabled } : {}),
            ...(data.largeTransactionThreshold !== undefined
              ? { largeTransactionThreshold: cloneDecimal(data.largeTransactionThreshold) }
              : {}),
            ...(data.monthlyReportEnabled !== undefined ? { monthlyReportEnabled: data.monthlyReportEnabled } : {}),
            ...(data.importCompleteEnabled !== undefined ? { importCompleteEnabled: data.importCompleteEnabled } : {}),
            ...(data.duplicateAlertEnabled !== undefined ? { duplicateAlertEnabled: data.duplicateAlertEnabled } : {}),
            ...(data.upiDetectionEnabled !== undefined ? { upiDetectionEnabled: data.upiDetectionEnabled } : {}),
            updatedAt: new Date(),
          });
          return { ...row };
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.notificationPreferences.length;
          s.notificationPreferences = s.notificationPreferences.filter(
            (r) => !matchesWhere(r, where, s),
          );
          return { count: before - s.notificationPreferences.length };
        },
      },
      notificationEventLog: {
        async findMany(args = {}) {
          const s = getState();
          let rows = sortRows(
            s.notificationEventLogs.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          if (args.take !== undefined) rows = rows.slice(0, args.take);
          return rows.map((r) => ({ ...r }));
        },
        async findFirst(args = {}) {
          const s = getState();
          const row = s.notificationEventLogs.find((r) => matchesWhere(r, args.where, s));
          return row ? { ...row } : null;
        },
        async create({ data }) {
          const s = getState();
          if (
            s.notificationEventLogs.some(
              (e) => e.userId === data.userId && e.eventKey === data.eventKey,
            )
          ) {
            throw makeUniqueError();
          }
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            eventKey: data.eventKey,
            type: data.type,
            title: data.title,
            body: data.body,
            readAt: data.readAt ?? null,
            createdAt: new Date(),
          };
          s.notificationEventLogs.push(row);
          return { ...row };
        },
        async update({ where, data }) {
          const s = getState();
          const row = s.notificationEventLogs.find((e) => e.id === where.id);
          if (!row) throw new Error('NotificationEventLog not found');
          if (data.readAt !== undefined) row.readAt = data.readAt;
          return { ...row };
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.notificationEventLogs.length;
          s.notificationEventLogs = s.notificationEventLogs.filter(
            (r) => !matchesWhere(r, where, s),
          );
          return { count: before - s.notificationEventLogs.length };
        },
      },
      auditLog: {
        async findMany(args = {}) {
          const s = getState();
          const rows = sortRows(
            s.auditLogs.filter((r) => matchesWhere(r, args.where, s)),
            args.orderBy,
          );
          return rows.map((r) => ({ ...r }));
        },
        async create({ data }) {
          const s = getState();
          const row = {
            id: crypto.randomUUID(),
            userId: data.userId,
            action: data.action,
            entityType: data.entityType,
            entityId: data.entityId ?? null,
            metadata: data.metadata ?? null,
            createdAt: new Date(),
          };
          s.auditLogs.push(row);
          return { ...row };
        },
        async deleteMany({ where }) {
          const s = getState();
          const before = s.auditLogs.length;
          s.auditLogs = s.auditLogs.filter((r) => !matchesWhere(r, where, s));
          return { count: before - s.auditLogs.length };
        },
      },
      async $transaction(fn) {
        const snapshot = cloneState(state);
        const txClient = buildClient(() => snapshot);
        const result = await fn(txClient);
        state = snapshot;
        return result;
      },
    };
  }

  return {
    prisma: buildClient(() => state),
    getRawState: () => state,
  };
}
