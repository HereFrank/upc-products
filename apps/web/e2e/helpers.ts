import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API_URL = process.env.E2E_API_URL ?? "http://127.0.0.1:3000";

export interface TestUserCredentials {
  readonly email: string;
  readonly password: string;
}

export const TEST_USERS = {
  ADMIN: {
    email: process.env.E2E_ADMIN_EMAIL ?? "admin@prueba.local",
    password: process.env.E2E_ADMIN_PASSWORD ?? "Admin123!",
  },
  MANAGER: {
    email: process.env.E2E_MANAGER_EMAIL ?? "manager@prueba.local",
    password: process.env.E2E_MANAGER_PASSWORD ?? "Manager123!",
  },
} as const satisfies Record<string, TestUserCredentials>;

interface ApiLoginResponse {
  accessToken: string;
}

interface ApiProductSummary {
  id: number;
  upcCode: string;
}

interface ApiPaginatedProductsResponse {
  items: ApiProductSummary[];
}

function isApiLoginResponse(value: unknown): value is ApiLoginResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "accessToken" in value &&
    typeof value.accessToken === "string" &&
    value.accessToken.length > 0
  );
}

function isApiPaginatedProductsResponse(
  value: unknown,
): value is ApiPaginatedProductsResponse {
  if (typeof value !== "object" || value === null || !("items" in value)) {
    return false;
  }

  return Array.isArray(value.items);
}

/**
 * Authenticates a user through the `/login` UI and waits until `/products` is ready.
 */
export async function loginAs(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(/Correo electrónico/i).fill(email);
  await page.getByLabel(/^Contraseña/i).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();

  await expect(page).toHaveURL(/\/products$/);
  await expect(
    page.getByRole("button", { name: "Cerrar sesión" }),
  ).toBeVisible();
}

/**
 * Removes any product matching an exact UPC code directly via the backend API
 * so E2E tests always leave the seeded PostgreSQL catalog clean.
 */
export async function deleteProductByUpcViaApi(
  request: APIRequestContext,
  upcCode: string,
): Promise<void> {
  const loginResponse = await request.post(`${API_URL}/auth/login`, {
    data: {
      email: TEST_USERS.ADMIN.email,
      password: TEST_USERS.ADMIN.password,
    },
  });

  if (!loginResponse.ok()) {
    throw new Error(
      `Failed to authenticate admin for E2E cleanup (${loginResponse.status()}).`,
    );
  }

  const loginPayload: unknown = await loginResponse.json();
  if (!isApiLoginResponse(loginPayload)) {
    throw new Error("Unexpected login payload during E2E cleanup.");
  }

  const authHeaders = {
    Authorization: `Bearer ${loginPayload.accessToken}`,
  };

  const listResponse = await request.get(
    `${API_URL}/products?search=${encodeURIComponent(upcCode)}&limit=100`,
    { headers: authHeaders },
  );

  if (!listResponse.ok()) {
    throw new Error(
      `Failed to query products for E2E cleanup (${listResponse.status()}).`,
    );
  }

  const listPayload: unknown = await listResponse.json();
  if (!isApiPaginatedProductsResponse(listPayload)) {
    throw new Error("Unexpected products list payload during E2E cleanup.");
  }

  const matchingProducts = listPayload.items.filter(
    (item) => item.upcCode === upcCode,
  );

  for (const product of matchingProducts) {
    const deleteResponse = await request.delete(
      `${API_URL}/products/${product.id}`,
      { headers: authHeaders },
    );

    if (!deleteResponse.ok() && deleteResponse.status() !== 404) {
      throw new Error(
        `Failed to delete product ${product.id} (${upcCode}) during E2E cleanup (${deleteResponse.status()}).`,
      );
    }
  }
}
