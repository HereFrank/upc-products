export const USER_ROLE = {
  ADMIN: "admin",
  MANAGER: "manager",
} as const;

export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
}

export interface MeResponse {
  user: AuthUser;
}

export interface LogoutResponse {
  ok: true;
}

export interface Category {
  id: number;
  code: string;
  name: string;
}

export interface SubCategory {
  id: number;
  code: string;
  name: string;
  categoryCode: string;
}

export interface Product {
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

export interface PaginatedProductsMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedProductsResponse {
  items: Product[];
  meta: PaginatedProductsMeta;
}

export interface ProductPayload {
  upcDescription: string;
  upcCode: string;
  categoryCode: string;
  subCategoryCode: string;
}

export interface DeleteProductResponse {
  deleted: true;
  id: number;
}

export interface ListProductsParams {
  search?: string;
  categoryCode?: string;
  subCategoryCode?: string;
  page?: number;
  limit?: number;
}

export interface ApiErrorPayload {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId?: string;
  timestamp?: string;
}
