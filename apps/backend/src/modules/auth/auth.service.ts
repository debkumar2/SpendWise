import crypto from 'node:crypto';
import {
  buildPeriodKey,
  DEFAULT_CATEGORIES,
  getKolkataParts,
  INITIAL_MONTHLY_BUDGETS,
  type AuthResponse,
  type LoginInput,
  type RegisterInput,
  type UserDto,
} from '@spendwise/shared';
import bcrypt from 'bcryptjs';
import type { AppConfig } from '../../config/env.js';
import { toDecimalInput, type SpendWisePrismaClient } from '../../db/prisma.js';
import { signAuthToken } from '../../middleware/auth.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { recordAudit } from '../audit/audit.service.js';

const BCRYPT_ROUNDS = 12;

function toUserDto(user: {
  id: string;
  name: string;
  email: string;
  currency: string;
  createdAt: Date;
}): UserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    currency: user.currency,
    createdAt: user.createdAt.toISOString(),
  };
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateRefreshTokenValue(): string {
  return crypto.randomBytes(48).toString('hex');
}

export class AuthService {
  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly config: AppConfig,
  ) {}

  private buildRefreshExpiry(): Date {
    return new Date(
      Date.now() + this.config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
    );
  }

  async register(input: RegisterInput, deviceInfo?: string): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new HttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const kolkataNow = getKolkataParts(new Date());
    const periodKey = buildPeriodKey('MONTHLY', kolkataNow.year, kolkataNow.month);
    const rawRefreshToken = generateRefreshTokenValue();

    const user = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          name: input.name.trim(),
          email,
          passwordHash,
        },
      });

      await tx.category.createMany({
        data: DEFAULT_CATEGORIES.map((category) => ({
          userId: createdUser.id,
          name: category.name,
          type: category.type,
          icon: category.icon,
          color: category.color,
          isDefault: true,
        })),
      });

      const seededCategories = await tx.category.findMany({
        where: { userId: createdUser.id, type: 'EXPENSE' },
      });
      const expenseCategoryByName = new Map(
        seededCategories.map((category) => [category.name, category.id]),
      );

      const budgetData: Array<{
        userId: string;
        categoryId: string | null;
        scopeKey: string;
        periodType: 'MONTHLY';
        periodKey: string;
        month: number;
        year: number;
        amount: ReturnType<typeof toDecimalInput>;
        rolloverEnabled: boolean;
      }> = [];

      for (const seed of INITIAL_MONTHLY_BUDGETS) {
        if (seed.categoryName === null) {
          budgetData.push({
            userId: createdUser.id,
            categoryId: null,
            scopeKey: 'OVERALL',
            periodType: 'MONTHLY',
            periodKey,
            month: kolkataNow.month,
            year: kolkataNow.year,
            amount: toDecimalInput(seed.amount),
            rolloverEnabled: false,
          });
          continue;
        }
        const categoryId = expenseCategoryByName.get(seed.categoryName);
        if (categoryId) {
          budgetData.push({
            userId: createdUser.id,
            categoryId,
            scopeKey: categoryId,
            periodType: 'MONTHLY',
            periodKey,
            month: kolkataNow.month,
            year: kolkataNow.year,
            amount: toDecimalInput(seed.amount),
            rolloverEnabled: false,
          });
        }
      }

      if (budgetData.length > 0) {
        await tx.budget.createMany({ data: budgetData });
      }

      await tx.notificationPreference.create({
        data: { userId: createdUser.id },
      });

      await tx.refreshToken.create({
        data: {
          userId: createdUser.id,
          tokenHash: hashToken(rawRefreshToken),
          deviceInfo: deviceInfo ?? null,
          expiresAt: this.buildRefreshExpiry(),
        },
      });

      await recordAudit(tx, {
        userId: createdUser.id,
        action: 'AUTH_REGISTER',
        entityType: 'User',
        entityId: createdUser.id,
      });

      return createdUser;
    });

    const token = signAuthToken({ sub: user.id, email: user.email }, this.config);
    return {
      user: toUserDto(user),
      token,
      refreshToken: rawRefreshToken,
    };
  }

  async login(input: LoginInput, deviceInfo?: string): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const rawRefreshToken = generateRefreshTokenValue();
    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawRefreshToken),
          deviceInfo: deviceInfo ?? null,
          expiresAt: this.buildRefreshExpiry(),
        },
      });

      await recordAudit(tx, {
        userId: user.id,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: user.id,
      });
    });

    const token = signAuthToken({ sub: user.id, email: user.email }, this.config);
    return {
      user: toUserDto(user),
      token,
      refreshToken: rawRefreshToken,
    };
  }

  async refresh(rawRefreshToken: string, deviceInfo?: string): Promise<AuthResponse> {
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing) {
      throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid');
    }

    if (existing.revokedAt) {
      // Reuse of rotated refresh token: revoke all active sessions for user
      await this.prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new HttpError(401, 'REFRESH_TOKEN_REUSED', 'Session expired. Please log in again.');
    }

    if (existing.expiresAt <= new Date()) {
      throw new HttpError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
    }

    const nextRawRefreshToken = generateRefreshTokenValue();
    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });

      await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: hashToken(nextRawRefreshToken),
          deviceInfo: deviceInfo ?? existing.deviceInfo ?? null,
          expiresAt: this.buildRefreshExpiry(),
        },
      });
    });

    const token = signAuthToken(
      { sub: existing.user.id, email: existing.user.email },
      this.config,
    );

    return {
      user: toUserDto(existing.user),
      token,
      refreshToken: nextRawRefreshToken,
    };
  }

  async logout(userId: string, rawRefreshToken?: string): Promise<void> {
    if (rawRefreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash: hashToken(rawRefreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getCurrentUser(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new HttpError(401, 'UNAUTHORIZED', 'User account no longer exists');
    }
    return toUserDto(user);
  }

  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new HttpError(404, 'USER_NOT_FOUND', 'User account not found');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Password verification failed');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({ where: { userId } });
      await tx.recurringRule.deleteMany({ where: { userId } });
      await tx.importBatch.deleteMany({ where: { userId } });
      await tx.budget.deleteMany({ where: { userId } });
      await tx.account.deleteMany({ where: { userId } });
      await tx.category.deleteMany({ where: { userId } });
      await tx.notificationEventLog.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.auditLog.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });
  }
}
