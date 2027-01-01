# SpendWise Architecture (Phase 1 & Phase 2)

## Overview

SpendWise uses an **npm workspaces** monorepo organized into three packages:

- **`packages/shared` (`@spendwise/shared`)**: Single source of truth for route constants, TypeScript DTOs, Zod validation schemas, default category/budget seeds, and exact integer-paise INR monetary helpers.
- **`apps/backend` (`@spendwise/backend`)**: Node.js + Express 5 + TypeScript API backed by PostgreSQL and Prisma 7 (`@prisma/adapter-pg`), enforcing JWT authentication, user-level data isolation, and atomic database transactions for financial updates.
- **`apps/mobile` (`@spendwise/mobile`)**: React Native `0.89.1` TypeScript client with Kotlin Android (`com.spendwise`), Zustand auth/session state, `react-native-keychain` JWT persistence, TanStack Query server caching/invalidation, React Hook Form + Zod, React Navigation bottom tabs + stack flows, and Victory Native + Skia charts.

## Workspace Dependency Graph

```text
  @spendwise/mobile (React Native + Kotlin Android)
          │
          ▼
  @spendwise/shared (Schemas, Types, Defaults, INR Helpers)
          ▲
          │
  @spendwise/backend (Express 5 + JWT Auth + Prisma 7 + PostgreSQL)
```

## Database & Financial Data Integrity (`apps/backend/prisma`)

### Schema (`schema.prisma` & `migrations/0001_init`)
- **`User`**: UUID PK, normalized unique `email`, bcrypt `passwordHash`, `currency` (`INR`).
- **`Account`**: `CASH` or `BANK`, `Decimal(14, 2)` balance, optional `institution`, unique `(userId, name)`.
- **`Category`**: `INCOME` or `EXPENSE`, `icon`, `color`, `isDefault`, unique `(userId, type, name)`.
- **`Transaction`**: `Decimal(14, 2)` positive amount, `INCOME` or `EXPENSE`, `paymentMethod` (`CASH`, `UPI`, `BANK_TRANSFER`, `CARD`, `OTHER`), `transactionDate`, optional `notes`, indexed by `(userId, transactionDate DESC)`, `(userId, type, transactionDate)`, `(userId, accountId)`, `(userId, categoryId)`.
- **`Budget`**: Monthly `Decimal(14, 2)` limit scoped by `(userId, year, month, scopeKey)` where `scopeKey` is `'OVERALL'` or the `categoryId` UUID.

### Atomic Balance Rules
- Monetary values are stored as PostgreSQL `NUMERIC(14, 2)` (`Decimal(14, 2)`) and computed via exact integer-paise arithmetic in `@spendwise/shared` and `Prisma.Decimal`.
- Creating, editing, and deleting transactions run inside `Serializable` `prisma.$transaction` blocks:
  - **Create**: Verifies user ownership of account and category (plus matching `category.type === transaction.type`), inserts transaction, and atomically increments/decrements account balance.
  - **Update**: Reverses the previous signed effect and applies the new signed effect (coalesced into a single net delta when the account is unchanged, or updated across both old and new accounts when changed).
  - **Delete**: Executes `deleteMany({ where: { id, userId } })` and checks `count === 1` before reversing the balance adjustment to prevent concurrent double-refunds.
- Deleting accounts or categories referenced by transactions is rejected with `409 Conflict` to preserve historical integrity.

## Mobile Client Architecture (`apps/mobile/src`)

- **`storage/tokenStorage.ts` & `state/authStore.ts`**: Stores JWT tokens in Android Keystore via `react-native-keychain` and hydrates session state on launch.
- **`api/client.ts` & `api/queryKeys.ts`**: Injects `Authorization: Bearer <token>`, clears session on `401`, and coordinates TanStack Query cache invalidation (`invalidateFinanceQueries`) across accounts, transactions, budgets, dashboard, and analytics after mutations.
- **Navigation (`navigation/RootNavigator.tsx`)**: Switches between `AuthStack` (`Login`, `Register`) and protected `MainTabs` (`Dashboard`, `Transactions`, `Budgets`, `Accounts`, `Analytics`) nested inside `RootStack` detail/form routes.
- **Charts (`components/charts/`)**: `IncomeExpenseChart` (`CartesianChart` + `BarGroup`) and `CategoryBreakdownChart` (`PolarChart` + `Pie.Chart`) powered by Victory Native and Skia.

## Phase Roadmap Boundaries

| Capability | Status | Phase |
| --- | --- | --- |
| Monorepo, health endpoint, RN Android setup | Completed | Phase 1 |
| Prisma schema, JWT auth, seeding, user isolation | Completed | Phase 2 |
| Accounts, Categories, Transactions CRUD & balance integrity | Completed | Phase 2 |
| Budgets, utilization alerts, Dashboard, Analytics foundation | Completed | Phase 2 |
| Monthly/quarterly/yearly exportable reports, automated UPI/notification parsing | Implemented | Phase 3 |

## Phase 3 Architecture Additions

### 1. Financial Integrity, Timezone & Transfer Representation
- **Timezone**: All reporting and budget period boundaries (`Monthly`, `Quarterly`, `Yearly`, `Custom`, daily trends, and recurring due date calculations) are normalized to `Asia/Kolkata` (`UTC+05:30`) via `packages/shared/src/utils/kolkataDate.ts`.
- **Transfers (`TransactionType = TRANSFER`)**: Account-to-account transfers adjust source (`-amount`) and destination (`+amount`) account balances inside a single serializable Prisma transaction, while `Category` & `RecurringRule` are restricted to `CategoryType = INCOME | EXPENSE`. Reports and analytics exclude `TRANSFER` rows from income, expense, and savings aggregates.
- **Idempotent Writes**: Statement import confirmation, recurring schedule materialization (`recurring:<ruleId>:<YYYY-MM-DD>`), offline sync (`offline:<clientMutationId>`), and UPI drafts (`upi:<sha256>`) enforce unique `(userId, externalRef)` keys to prevent double-counting.

### 2. Backend Modules & OpenAPI
- **Refresh Tokens & Account Deletion**: SHA-256 hashed refresh tokens in `refresh_tokens` with rotation & reuse detection (`POST /api/v1/auth/refresh`) plus password-verified cascade deletion (`DELETE /api/v1/auth/account`).
- **Reports & Exports**: Deterministic aggregators (`reports.service.ts`) paired with branded PDFKit export (`pdfkit`) and 5-worksheet ExcelJS workbooks (`exceljs`: `Financial Summary`, `Transactions`, `Category Breakdown`, `Monthly Analysis`, `Budget Summary`).
- **Deterministic Insights**: Rule-based explanations (`insights.service.ts`) with mathematical formulas and insufficient-history fallbacks.
- **Budgets**: `MONTHLY`, `QUARTERLY`, and `YEARLY` targets with optional unspent previous-period rollover, budget history, and deduplicated 80% / 100% / exceeded alerts stored in `notification_event_logs` without blocking expense logging.
- **Statement Import & Recurring Scheduler**: Memory-buffered upload parser (`csv-parse`, `exceljs`, `unpdf`), duplicate detection, atomic commit batches (`import_batches`), and an idempotent interval scheduler for `DAILY | WEEKLY | MONTHLY | YEARLY` rules.
- **Backup, Sync & Auditing**: SHA-256 checksummed JSON backup/restore (`MERGE` and confirmed `REPLACE`), offline batch sync (`/api/v1/sync/batch`), audit trail (`audit_logs`), and OpenAPI documentation at `/api/v1/docs` & `/api/v1/openapi.json`.

### 3. Android Native Kotlin Modules
- **`SpendWiseLocalDb.kt` & `SpendWiseStorageModule.kt`**: Pure Android `SQLiteOpenHelper` storing `offline_queue`, `pending_upi_drafts`, `cached_snapshots`, and `app_settings` on-device without C++ NDK build overhead.
- **`SpendWiseNotificationListenerService.kt` & `UpiNotificationParser.kt`**: Opt-in Android notification listener restricted to supported UPI packages, rejecting OTPs/PINs/passwords, persisting only parsed draft metadata locally until user confirmation.
- **`SpendWiseNotificationsModule.kt`**: Android 13+ `POST_NOTIFICATIONS` permission checks and notification channels (`spendwise_alerts`, `spendwise_reminders`).
- **`SpendWiseFilesModule.kt`**: Android Storage Access Framework (`ACTION_CREATE_DOCUMENT`) and `FileProvider` sharing for PDF, Excel, and JSON backups.
