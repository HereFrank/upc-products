import { expect, test } from "@playwright/test";
import { API_URL, loginAs, TEST_USERS } from "./helpers";

test.describe("Authentication, security controls, and health check (HU-03, HU-E2)", () => {
  test("redirects unauthenticated navigation from /products to /login", async ({
    page,
  }) => {
    await page.goto("/products");

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: "Iniciar sesión" }),
    ).toBeVisible();
  });

  test("returns identical generic error message for non-existent email and wrong password", async ({
    page,
  }) => {
    await page.goto("/login");

    const emailInput = page.getByLabel(/Correo electrónico/i);
    const passwordInput = page.getByLabel(/^Contraseña/i);
    const submitButton = page.getByRole("button", { name: "Iniciar sesión" });
    const alertBanner = page.locator("form").getByRole("alert");

    await emailInput.fill("usuario-inexistente@prueba.local");
    await passwordInput.fill("WrongPassword123!");
    await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().includes("/api/auth/login") &&
          response.request().method() === "POST",
      ),
      submitButton.click(),
    ]);

    await expect(alertBanner).toBeVisible();
    await expect(alertBanner).toContainText(/\S+/);
    const nonExistentEmailError = (await alertBanner.textContent())?.trim();

    await emailInput.fill(TEST_USERS.ADMIN.email);
    await passwordInput.fill("WrongPassword123!");
    await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().includes("/api/auth/login") &&
          response.request().method() === "POST",
      ),
      submitButton.click(),
    ]);

    await expect(alertBanner).toBeVisible();
    await expect(alertBanner).toContainText(/\S+/);
    const wrongPasswordError = (await alertBanner.textContent())?.trim();

    expect(nonExistentEmailError).toBe(
      "Credenciales inválidas. Verifica tu correo electrónico y contraseña.",
    );
    expect(wrongPasswordError).toBe(nonExistentEmailError);
  });

  test("persists HttpOnly session across reloads, avoids localStorage/document.cookie leaks, and clears session on logout", async ({
    page,
  }) => {
    await loginAs(page, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password);

    await expect(page).toHaveURL(/\/products$/);
    await expect(
      page.getByRole("heading", { name: "Listado de productos" }),
    ).toBeVisible();
    await expect(page.getByText(TEST_USERS.ADMIN.email)).toBeVisible();
    await expect(page.getByText("Administrador")).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/products$/);
    await expect(
      page.getByRole("heading", { name: "Listado de productos" }),
    ).toBeVisible();
    await expect(page.getByText(TEST_USERS.ADMIN.email)).toBeVisible();

    const localStorageLength = await page.evaluate(
      () => window.localStorage.length,
    );
    expect(localStorageLength).toBe(0);

    const browserCookies = await page.evaluate(() => document.cookie);
    expect(browserCookies).not.toContain("upc_access_token");

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: "Iniciar sesión" }),
    ).toBeVisible();

    await page.goto("/products");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("verifies /health returns 200 ok/up/up and GET /auth/login returns 404", async ({
    request,
  }) => {
    const healthResponse = await request.get(`${API_URL}/health`);
    expect(healthResponse.status()).toBe(200);

    const healthBody: unknown = await healthResponse.json();
    expect(healthBody).toMatchObject({
      status: "ok",
      api: "up",
      database: "up",
    });

    const getLoginResponse = await request.get(`${API_URL}/auth/login`);
    expect(getLoginResponse.status()).toBe(404);
  });
});
