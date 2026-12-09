import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { validateUpc } from '../common/validation/upc.validator';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateProductDto } from './dto/create-product.dto';
import type { ListProductsQueryDto } from './dto/list-products-query.dto';
import type { UpdateProductDto } from './dto/update-product.dto';
import { mapProductToResponse, type ProductResponse } from './product.mapper';

export interface PaginatedProductsMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedProductsResponse {
  items: ProductResponse[];
  meta: PaginatedProductsMeta;
}

export interface DeleteProductResponse {
  deleted: true;
  id: number;
}

const PRODUCT_INCLUDE = {
  subCategory: {
    include: {
      category: true,
    },
  },
} as const;

const DUPLICATE_UPC_MESSAGE = 'A product with this UpcCode already exists';
const SUBCATEGORY_MISMATCH_MESSAGE =
  'SubCategory does not exist or does not belong to the selected Category';

function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

function normalizeDescription(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new BadRequestException('upcDescription cannot be empty');
  }
  return trimmed;
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function resolveValidatedUpc(rawUpc: string): string {
  const result = validateUpc(rawUpc);
  if (!result.valid) {
    throw new BadRequestException(result.reason);
  }
  return result.value;
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    query: ListProductsQueryDto,
  ): Promise<PaginatedProductsResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const search = query.search?.trim();
    const categoryCode = query.categoryCode
      ? normalizeCode(query.categoryCode)
      : '';
    const subCategoryCode = query.subCategoryCode
      ? normalizeCode(query.subCategoryCode)
      : '';

    const where: Prisma.ProductWhereInput = {};

    if (search) {
      where.OR = [
        { upcDescription: { contains: search, mode: 'insensitive' } },
        { upcCode: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (categoryCode || subCategoryCode) {
      where.subCategory = {
        ...(subCategoryCode ? { code: subCategoryCode } : {}),
        ...(categoryCode ? { category: { code: categoryCode } } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: [{ updatedDate: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: items.map(mapProductToResponse),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: number): Promise<ProductResponse> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });

    if (!product) {
      throw new NotFoundException(`Product with id ${id} not found`);
    }

    return mapProductToResponse(product);
  }

  async create(
    dto: CreateProductDto,
    currentUser: AuthenticatedUser,
  ): Promise<ProductResponse> {
    const upcDescription = normalizeDescription(dto.upcDescription);
    const upcCode = resolveValidatedUpc(dto.upcCode);
    const subCategory = await this.resolveSubCategory(
      dto.categoryCode,
      dto.subCategoryCode,
    );

    const existingByUpc = await this.prisma.product.findUnique({
      where: { upcCode },
      select: { id: true },
    });
    if (existingByUpc) {
      throw new ConflictException(DUPLICATE_UPC_MESSAGE);
    }

    const now = new Date();

    try {
      const created = await this.prisma.product.create({
        data: {
          upcDescription,
          upcCode,
          subCategoryId: subCategory.id,
          dateAdded: now,
          updatedDate: now,
          addedBy: currentUser.email,
          modifiedBy: currentUser.email,
        },
        include: PRODUCT_INCLUDE,
      });

      return mapProductToResponse(created);
    } catch (error: unknown) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw new ConflictException(DUPLICATE_UPC_MESSAGE);
      }
      throw error;
    }
  }

  async update(
    id: number,
    dto: UpdateProductDto,
    currentUser: AuthenticatedUser,
  ): Promise<ProductResponse> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true, upcDescription: true },
    });

    if (!existing) {
      throw new NotFoundException(`Product with id ${id} not found`);
    }

    const upcDescription =
      dto.upcDescription !== undefined
        ? normalizeDescription(dto.upcDescription)
        : existing.upcDescription;
    const upcCode = resolveValidatedUpc(dto.upcCode);
    const subCategory = await this.resolveSubCategory(
      dto.categoryCode,
      dto.subCategoryCode,
    );

    const conflictingByUpc = await this.prisma.product.findUnique({
      where: { upcCode },
      select: { id: true },
    });
    if (conflictingByUpc && conflictingByUpc.id !== id) {
      throw new ConflictException(DUPLICATE_UPC_MESSAGE);
    }

    try {
      const updated = await this.prisma.product.update({
        where: { id },
        data: {
          upcDescription,
          upcCode,
          subCategoryId: subCategory.id,
          updatedDate: new Date(),
          modifiedBy: currentUser.email,
        },
        include: PRODUCT_INCLUDE,
      });

      return mapProductToResponse(updated);
    } catch (error: unknown) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw new ConflictException(DUPLICATE_UPC_MESSAGE);
      }
      if (isPrismaErrorCode(error, 'P2025')) {
        throw new NotFoundException(`Product with id ${id} not found`);
      }
      throw error;
    }
  }

  async remove(id: number): Promise<DeleteProductResponse> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException(`Product with id ${id} not found`);
    }

    try {
      await this.prisma.product.delete({
        where: { id },
      });
    } catch (error: unknown) {
      if (isPrismaErrorCode(error, 'P2025')) {
        throw new NotFoundException(`Product with id ${id} not found`);
      }
      throw error;
    }

    return {
      deleted: true,
      id,
    };
  }

  private async resolveSubCategory(
    categoryCode: string,
    subCategoryCode: string,
  ): Promise<{ id: number }> {
    const normalizedCategoryCode = normalizeCode(categoryCode);
    const normalizedSubCategoryCode = normalizeCode(subCategoryCode);

    if (!normalizedCategoryCode || !normalizedSubCategoryCode) {
      throw new BadRequestException(SUBCATEGORY_MISMATCH_MESSAGE);
    }

    const subCategory = await this.prisma.subCategory.findUnique({
      where: { code: normalizedSubCategoryCode },
      include: { category: true },
    });

    if (
      !subCategory ||
      subCategory.category.code !== normalizedCategoryCode
    ) {
      throw new BadRequestException(SUBCATEGORY_MISMATCH_MESSAGE);
    }

    return { id: subCategory.id };
  }
}
