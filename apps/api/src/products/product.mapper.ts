import type { Product } from '@prisma/client';
import { formatUtcIso } from '../common/validation/date.validator';

export interface ProductCategoryRelation {
  code: string;
  name: string;
}

export interface ProductSubCategoryRelation {
  code: string;
  name: string;
  category: ProductCategoryRelation;
}

export interface ProductWithRelations extends Product {
  subCategory: ProductSubCategoryRelation;
}

export interface ProductResponse {
  id: number;
  upcDescription: string;
  upcCode: string;
  categoryCode: string;
  categoryName: string;
  subCategoryCode: string;
  subCategoryName: string;
  dateAdded: string;
  updatedDate: string;
  addedBy: string;
  modifiedBy: string;
}

/**
 * Maps a persisted Product with its SubCategory and Category relations to the API response shape.
 */
export function mapProductToResponse(
  product: ProductWithRelations,
): ProductResponse {
  return {
    id: product.id,
    upcDescription: product.upcDescription,
    upcCode: product.upcCode,
    categoryCode: product.subCategory.category.code,
    categoryName: product.subCategory.category.name,
    subCategoryCode: product.subCategory.code,
    subCategoryName: product.subCategory.name,
    dateAdded: formatUtcIso(product.dateAdded),
    updatedDate: formatUtcIso(product.updatedDate),
    addedBy: product.addedBy,
    modifiedBy: product.modifiedBy,
  };
}
