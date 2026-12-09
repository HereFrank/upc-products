import type {
  ApiErrorPayload,
  Category,
  DeleteProductResponse,
  ListProductsParams,
  LogoutResponse,
  MeResponse,
  PaginatedProductsResponse,
  Product,
  ProductPayload,
  SubCategory,
} from "./types";

const DEFAULT_ERROR_MESSAGES: Record<number, string> = {
  400: "Los datos enviados no son válidos. Revisa los campos e intenta nuevamente.",
  401: "Tu sesión expiró o las credenciales son incorrectas.",
  403: "No tienes permisos para realizar esta acción.",
  404: "El recurso solicitado no existe o fue eliminado.",
  409: "Este código UPC ya existe en el catálogo.",
  500: "Ocurrió un error interno en el servidor. Intenta nuevamente.",
  502: "No fue posible comunicarse con el servicio del catálogo.",
};

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly messages: string[];
  readonly requestId?: string;

  constructor(
    statusCode: number,
    messages: string[],
    requestId?: string,
  ) {
    super(messages[0] ?? DEFAULT_ERROR_MESSAGES[statusCode] ?? "Error de solicitud.");
    this.name = "ApiClientError";
    this.statusCode = statusCode;
    this.messages = messages;
    this.requestId = requestId;
  }
}

function isApiErrorRecord(value: unknown): value is Partial<ApiErrorPayload> {
  return typeof value === "object" && value !== null;
}

function extractErrorMessages(statusCode: number, payload: unknown): {
  messages: string[];
  requestId?: string;
} {
  if (isApiErrorRecord(payload)) {
    const requestId =
      typeof payload.requestId === "string" ? payload.requestId : undefined;
    const rawMessage = payload.message;

    if (typeof rawMessage === "string" && rawMessage.trim().length > 0) {
      return { messages: [rawMessage.trim()], requestId };
    }

    if (Array.isArray(rawMessage)) {
      const normalized = rawMessage
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      if (normalized.length > 0) {
        return { messages: normalized, requestId };
      }
    }

    return {
      messages: [
        DEFAULT_ERROR_MESSAGES[statusCode] ?? "Ocurrió un error inesperado.",
      ],
      requestId,
    };
  }

  return {
    messages: [
      DEFAULT_ERROR_MESSAGES[statusCode] ?? "Ocurrió un error inesperado.",
    ],
  };
}

async function parseJsonSafely(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function requestBff<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });

  const payload = await parseJsonSafely(response);

  if (!response.ok) {
    const { messages, requestId } = extractErrorMessages(
      response.status,
      payload,
    );
    throw new ApiClientError(response.status, messages, requestId);
  }

  return payload as T;
}

/**
 * Authenticates the user through the Next.js BFF login endpoint.
 */
export function loginRequest(
  email: string,
  password: string,
): Promise<MeResponse> {
  return requestBff<MeResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

/**
 * Terminates the active session by clearing the HttpOnly cookie through the BFF.
 */
export function logoutRequest(): Promise<LogoutResponse> {
  return requestBff<LogoutResponse>("/api/auth/logout", {
    method: "POST",
  });
}

/**
 * Fetches the currently authenticated user profile from the BFF.
 */
export function getCurrentUser(): Promise<MeResponse> {
  return requestBff<MeResponse>("/api/auth/me", {
    method: "GET",
  });
}

/**
 * Lists all product categories ordered by code.
 */
export function listCategories(): Promise<Category[]> {
  return requestBff<Category[]>("/api/catalog/categories", {
    method: "GET",
  });
}

/**
 * Lists subcategories belonging to a specific category code.
 */
export function listSubCategories(categoryCode: string): Promise<SubCategory[]> {
  return requestBff<SubCategory[]>(
    `/api/catalog/categories/${encodeURIComponent(categoryCode)}/subcategories`,
    {
      method: "GET",
    },
  );
}

/**
 * Lists paginated products filtered by optional search term, category, and subcategory.
 */
export function listProducts(
  params: ListProductsParams = {},
): Promise<PaginatedProductsResponse> {
  const searchParams = new URLSearchParams();

  if (params.search && params.search.trim().length > 0) {
    searchParams.set("search", params.search.trim());
  }

  if (params.categoryCode && params.categoryCode.trim().length > 0) {
    searchParams.set("categoryCode", params.categoryCode.trim());
  }

  if (params.subCategoryCode && params.subCategoryCode.trim().length > 0) {
    searchParams.set("subCategoryCode", params.subCategoryCode.trim());
  }

  searchParams.set("page", String(params.page ?? 1));
  searchParams.set("limit", String(params.limit ?? 25));

  return requestBff<PaginatedProductsResponse>(
    `/api/catalog/products?${searchParams.toString()}`,
    {
      method: "GET",
    },
  );
}

/**
 * Fetches a single product by its numeric identifier.
 */
export function getProduct(id: number): Promise<Product> {
  return requestBff<Product>(`/api/catalog/products/${id}`, {
    method: "GET",
  });
}

/**
 * Creates a new catalog product with validated client fields only.
 */
export function createProduct(payload: ProductPayload): Promise<Product> {
  return requestBff<Product>("/api/catalog/products", {
    method: "POST",
    body: JSON.stringify({
      upcDescription: payload.upcDescription,
      upcCode: payload.upcCode,
      categoryCode: payload.categoryCode,
      subCategoryCode: payload.subCategoryCode,
    }),
  });
}

/**
 * Replaces an existing catalog product by identifier.
 */
export function updateProduct(
  id: number,
  payload: ProductPayload,
): Promise<Product> {
  return requestBff<Product>(`/api/catalog/products/${id}`, {
    method: "PUT",
    body: JSON.stringify({
      upcDescription: payload.upcDescription,
      upcCode: payload.upcCode,
      categoryCode: payload.categoryCode,
      subCategoryCode: payload.subCategoryCode,
    }),
  });
}

/**
 * Deletes an existing catalog product by identifier.
 */
export function deleteProduct(id: number): Promise<DeleteProductResponse> {
  return requestBff<DeleteProductResponse>(`/api/catalog/products/${id}`, {
    method: "DELETE",
  });
}
