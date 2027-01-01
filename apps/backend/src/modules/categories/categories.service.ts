import type {
  CategoriesListResponse,
  CategoryDto,
  CategoryType,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@spendwise/shared';
import type { SpendWisePrismaClient } from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';

function toCategoryDto(category: {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}): CategoryDto {
  return {
    id: category.id,
    name: category.name,
    type: category.type,
    icon: category.icon,
    color: category.color,
    isDefault: category.isDefault,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

export class CategoriesService {
  constructor(private readonly prisma: SpendWisePrismaClient) {}

  async listCategories(
    userId: string,
    type?: CategoryType,
  ): Promise<CategoriesListResponse> {
    const categories = await this.prisma.category.findMany({
      where: {
        userId,
        ...(type ? { type } : {}),
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });

    return {
      items: categories.map(toCategoryDto),
    };
  }

  async createCategory(userId: string, input: CreateCategoryInput): Promise<CategoryDto> {
    const existing = await this.prisma.category.findFirst({
      where: { userId, type: input.type, name: input.name },
    });
    if (existing) {
      throw new HttpError(
        409,
        'CATEGORY_EXISTS',
        `A ${input.type.toLowerCase()} category named "${input.name}" already exists`,
      );
    }

    const created = await this.prisma.category.create({
      data: {
        userId,
        name: input.name,
        type: input.type,
        icon: input.icon,
        color: input.color,
        isDefault: false,
      },
    });

    return toCategoryDto(created);
  }

  async updateCategory(
    userId: string,
    categoryId: string,
    input: UpdateCategoryInput,
  ): Promise<CategoryDto> {
    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
    }

    if (input.name && input.name !== existing.name) {
      const duplicate = await this.prisma.category.findFirst({
        where: { userId, type: existing.type, name: input.name },
      });
      if (duplicate) {
        throw new HttpError(
          409,
          'CATEGORY_EXISTS',
          `A ${existing.type.toLowerCase()} category named "${input.name}" already exists`,
        );
      }
    }

    const updated = await this.prisma.category.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      },
    });

    return toCategoryDto(updated);
  }

  async deleteCategory(userId: string, categoryId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.category.findFirst({
        where: { id: categoryId, userId },
      });
      if (!existing) {
        throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
      }

      const [txCount, recurringCount] = await Promise.all([
        tx.transaction.count({
          where: { categoryId: existing.id, userId },
        }),
        tx.recurringRule.count({
          where: { categoryId: existing.id, userId },
        }),
      ]);

      if (txCount > 0 || recurringCount > 0) {
        throw new HttpError(
          409,
          'CATEGORY_IN_USE',
          'Cannot delete a category referenced by existing transactions or recurring rules',
        );
      }

      await tx.category.delete({ where: { id: existing.id } });
    });
  }
}
