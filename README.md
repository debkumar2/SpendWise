# SpendWise

SpendWise is an Android-first personal finance, expense management, and UPI automation monorepo built with React Native (TypeScript + Kotlin Android native modules), Node.js + Express + TypeScript, PostgreSQL, and Prisma ORM.

This repository implements **Phase 1 (Project Foundation)**, **Phase 2 (Core Expense Management)**, and **Phase 3 (Advanced Financial Intelligence & Automation)**.

## Monorepo Layout

```text
SpendWise/
├── .env.example                 # Example backend runtime, PostgreSQL, and JWT variables
├── .github/workflows/ci.yml     # GitHub Actions CI for build, lint, tests, and Android Gradle
├── .gitignore                   # Root ignore rules for Node, TypeScript, Metro, Android, and Prisma
├── package.json                 # npm workspaces root configuration
├── tsconfig.base.json           # Shared TypeScript compiler baseline
├── docs/
│   └── ARCHITECTURE.md          # System architecture, DB schema, timezone & integrity guarantees
├── packages/
│   └── shared/                  # @spendwise/shared — Zod schemas, types, Asia/Kolkata dates, UPI parser, INR math
└── apps/
    ├── backend/                 # @spendwise/backend — Express 5 API + Prisma 7 PostgreSQL + Swagger/OpenAPI
    └── mobile/                  # @spendwise/mobile — React Native 0.89 + TypeScript + Kotlin native Android + Detox E2E
```

## Prerequisites

- **Node.js** `>= 24.0.0` and **npm** `>= 11.0.0`
- **PostgreSQL** (`15+` / local PostgreSQL 18)
- **Git**
- **JDK 17+** (Temurin 17) for Android Gradle builds
- **Android Studio** + **Android SDK** (platform-tools, build-tools, NDK `27.1.12297006`, CMake, and SDK platform matching `apps/mobile/android/build.gradle`)

### Windows Java & Android Environment Setup

```powershell
$env:JAVA_HOME = "C:\Users\<user>\.gradle\jdks\eclipse_adoptium-17-amd64-windows.2"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
```

Create `apps/mobile/android/local.properties` (gitignored):

```properties
sdk.dir=C\:\\Users\\<user>\\AppData\\Local\\Android\\Sdk
```

## Setup

1. Install workspace dependencies from `SpendWise/`:

   ```bash
   npm install
   ```

2. Build `@spendwise/shared` and generate the Prisma client:

   ```bash
   npm run build
   ```

3. Configure environment variables for the backend:

   ```bash
   cp .env.example .env
   # Update DATABASE_URL with your PostgreSQL credentials and set a strong JWT_SECRET
   ```

4. Apply PostgreSQL migrations (`0001_init` & `0002_phase3`):

   ```bash
   npx --workspace=@spendwise/backend prisma migrate deploy
   ```

5. Start the backend API server (includes idempotent recurring scheduler & Swagger UI at `/api/v1/docs`):

   ```bash
   npm run dev:backend
   ```

6. Run the Android app:

   ```bash
   npm run start:mobile
   npm run android
   ```

## Phase 3 Capabilities

- **Financial Reporting (`Asia/Kolkata`)**: Monthly (with opening/closing balances), Quarterly (`Q1–Q4`), Yearly (YoY & highest/lowest spending months), and Custom filtered reports. Account-to-account `TRANSFER` records adjust balances without counting as income or expenses.
- **PDF & 5-Sheet Excel Export**: Branded PDF reports (`pdfkit`) and 5-tab `.xlsx` workbooks (`Financial Summary`, `Transactions`, `Category Breakdown`, `Monthly Analysis`, `Budget Summary`) via `exceljs`, exportable with Android Storage Access Framework / `FileProvider`.
- **Advanced Analytics & Deterministic Insights**: Income vs expense bars, monthly & daily expense/savings line charts, budget utilization gauges, Travel & Personal spending analysis, and deterministic rule-based insights with explicit calculation explanations.
- **Advanced Budgets**: Monthly, Quarterly, and Yearly periods, optional previous-period unspent rollover, budget history, and deduplicated 80% / 100% / exceeded alerts that never block expense logging.
- **Privacy-First UPI Notification Detection**: Optional Kotlin `NotificationListenerService` for supported UPI apps (Google Pay, PhonePe, Paytm, BHIM, Amazon Pay). Ignores OTPs/PINs/passwords, never sends raw notification content to the backend, and holds drafts in local Android SQLite until confirmed by the user.
- **Bank Statement Import**: Multi-step `CSV`, `XLSX`, and `PDF` preview with duplicate detection, category suggestion, inline editing, idempotent commit, and import history.
- **Recurring Transactions**: Daily, Weekly, Monthly, and Yearly schedules with pause/resume and idempotent backend execution.
- **Offline SQLite Queue, Backup & Restore**: Pure Kotlin `SQLiteOpenHelper` offline queue & batch conflict sync (`/api/v1/sync/batch`), SHA-256 checksummed JSON backups (`/api/v1/backup/export` & `/restore`), refresh-token rotation (`/api/v1/auth/refresh`), and password-verified account deletion (`DELETE /api/v1/auth/account`).

## Workspace Commands

| Command | Description |
| --- | --- |
| `npm run typecheck` | Run `tsc --noEmit` across `shared`, `backend`, and `mobile` |
| `npm run build` | Build `@spendwise/shared` and generate Prisma + build `@spendwise/backend` |
| `npm test` | Run tests across `shared`, `backend`, and `mobile` |
| `npm run lint` | Run ESLint on `@spendwise/mobile` |
| `npm run dev:backend` | Start backend in watch mode (`tsx watch src/server.ts`) |
| `npm run prisma:validate` | Validate `apps/backend/prisma/schema.prisma` |
| `npm run start:mobile` | Start Metro bundler for `@spendwise/mobile` |
| `npm run android` | Build and launch `@spendwise/mobile` on Android |

### Android Gradle & Detox Commands

From `apps/mobile/android`:

```powershell
.\gradlew.bat testDebugUnitTest
.\gradlew.bat assembleDebug
.\gradlew.bat assembleRelease
```

From `apps/mobile`:

```bash
npx detox test --configuration android.emu.debug
```

## Backend API Endpoints (`/api/v1`)

- **Health & Docs**: `GET /health`, `GET /docs`, `GET /openapi.json`
- **Auth**: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me`, `POST /auth/logout`, `DELETE /auth/account`
- **Accounts**: `GET /accounts`, `POST /accounts`, `GET /accounts/:id`, `PATCH /accounts/:id`, `DELETE /accounts/:id`
- **Categories**: `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id`
- **Transactions & Transfers**: `GET /transactions` (advanced search, filters, range, sort, pagination), `POST /transactions`, `POST /transactions/transfer`, `GET /transactions/:id`, `PATCH /transactions/:id`, `DELETE /transactions/:id`
- **Budgets**: `GET /budgets`, `GET /budgets/history`, `POST /budgets`, `PATCH /budgets/:id`, `DELETE /budgets/:id`
- **Dashboard & Analytics**: `GET /dashboard/summary`, `GET /analytics/overview`
- **Reports & Exports**: `GET /reports/monthly`, `GET /reports/quarterly`, `GET /reports/yearly`, `GET /reports/custom`, `GET /reports/export/pdf`, `GET /reports/export/xlsx`
- **Insights & Notifications**: `GET /insights`, `GET /notifications/preferences`, `PATCH /notifications/preferences`, `GET /notifications/alerts`, `POST /notifications/alerts/:id/read`
- **Imports, Recurring, Backup & Sync**: `POST /imports/preview`, `POST /imports/confirm`, `GET /imports/history`, `GET/POST/PATCH/DELETE /recurring`, `POST /recurring/:id/pause`, `POST /recurring/:id/resume`, `POST /recurring/process-due`, `GET /backup/export`, `POST /backup/restore`, `POST /sync/batch`
"# SpendWise" 
