import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CategoryResponse {
  id: number;
  code: string;
  name: string;
}

export interface SubCategoryResponse {
  id: number;
  code: string;
  name: string;
  categoryCode: string;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<CategoryResponse[]> {
    return this.prisma.category.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
      },
    });
  }

  async findSubCategoriesByCategoryCode(
    categoryCode: string,
  ): Promise<SubCategoryResponse[]> {
    const normalizedCode = categoryCode.trim().toUpperCase();
    if (!normalizedCode) {
      throw new NotFoundException('Category not found');
    }

    const category = await this.prisma.category.findUnique({
      where: { code: normalizedCode },
      select: { id: true, code: true },
    });

    if (!category) {
      throw new NotFoundException(`Category "${normalizedCode}" not found`);
    }

    const subCategories = await this.prisma.subCategory.findMany({
      where: { categoryId: category.id },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
      },
    });

    return subCategories.map((subCategory) => ({
      id: subCategory.id,
      code: subCategory.code,
      name: subCategory.name,
      categoryCode: category.code,
    }));
  }
}
