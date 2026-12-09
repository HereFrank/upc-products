import { expect, test } from "@playwright/test";
import { loginAs, TEST_USERS } from "./helpers";

test.describe("Manager read-only RBAC enforcement (HU-04)", () => {
  test("hides write controls in UI, blocks /products/new, and enforces 403 on write BFF endpoints", async ({
    page,
  }) => {
    await loginAs(page, TEST_USERS.MANAGER.email, TEST_USERS.MANAGER.password);

    await expect(page.getByText(TEST_USERS.MANAGER.email)).toBeVisible();
    await expect(page.getByText("Manager — Solo lectura")).toBeVisible();

    const firstDetailLink = page
      .getByRole("link", { name: "Ver detalle" })
      .first();
    await expect(firstDetailLink).toBeVisible();

    await expect(page.getByRole("link", { name: "Nuevo producto" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("link", { name: "Editar" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Eliminar" })).toHaveCount(0);

    await firstDetailLink.click();
    await expect(page).toHaveURL(/\/products\/\d+$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await expect(page.getByRole("link", { name: /Editar/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Eliminar/i })).toHaveCount(
      0,
    );

    await page.goto("/products/new");
    await expect(
      page.getByRole("heading", { name: /403 — Acceso de solo lectura/i }),
    ).toBeVisible();
    await expect(page.getByText(/rol Manager \(solo lectura\)/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Crear producto" }),
    ).toHaveCount(0);

    const postResponse = await page.request.post("/api/catalog/products", {
      data: {
        upcDescription: "Intento Manager RBAC",
        upcCode: "012345678905",
        categoryCode: "BEB",
        subCategoryCode: "BEB-AGU",
      },
    });
    expect(postResponse.status()).toBe(403);

    const deleteResponse = await page.request.delete("/api/catalog/products/1");
    expect(deleteResponse.status()).toBe(403);
  });
});
