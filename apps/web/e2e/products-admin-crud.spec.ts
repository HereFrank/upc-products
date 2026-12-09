import { expect, test } from "@playwright/test";
import { deleteProductByUpcViaApi, loginAs, TEST_USERS } from "./helpers";

const SEEDED_LEADING_ZERO_UPC = "010433218194";
const E2E_PRODUCT_UPC = "012345678905";
const E2E_PRODUCT_DESCRIPTION = "Producto Playwright E2E";
const E2E_PRODUCT_UPDATED_DESCRIPTION = "Producto Playwright E2E Editado";
const UTC_DATE_REGEX = /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/;

test.describe("Admin catalog CRUD, UPC preservation, and dependent selects (HU-01, HU-02, HU-E3)", () => {
  test.beforeAll(async ({ request }) => {
    await deleteProductByUpcViaApi(request, E2E_PRODUCT_UPC);
  });

  test.afterAll(async ({ request }) => {
    await deleteProductByUpcViaApi(request, E2E_PRODUCT_UPC);
  });

  test("searches leading-zero UPC, inspects product detail, and renders 404 for unknown ID", async ({
    page,
  }) => {
    await loginAs(page, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password);

    await page
      .getByLabel(/Buscar por descripción o código UPC/i)
      .fill(SEEDED_LEADING_ZERO_UPC);
    await page.getByRole("button", { name: "Buscar" }).click();

    await expect(page.getByText(/Total:\s*1\s*producto\b/i)).toBeVisible();

    const productRow = page.locator("tbody tr", {
      hasText: SEEDED_LEADING_ZERO_UPC,
    });
    await expect(productRow).toHaveCount(1);
    await expect(
      productRow.getByText(SEEDED_LEADING_ZERO_UPC, { exact: true }),
    ).toBeVisible();

    await productRow.getByRole("link", { name: "Ver detalle" }).click();
    await expect(page).toHaveURL(/\/products\/\d+$/);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByText(`UPC: ${SEEDED_LEADING_ZERO_UPC}`),
    ).toBeVisible();

    const detailGrid = page.locator("dl");
    await expect(
      detailGrid.locator("div").filter({ hasText: "Código UPC (UpcCode)" }),
    ).toContainText(SEEDED_LEADING_ZERO_UPC);
    await expect(
      detailGrid
        .locator("div")
        .filter({ hasText: "Descripción (UpcDescription)" }),
    ).toBeVisible();
    await expect(
      detailGrid
        .locator("div")
        .filter({ has: page.locator("dt", { hasText: /^Categoría$/ }) }),
    ).toBeVisible();
    await expect(
      detailGrid
        .locator("div")
        .filter({ has: page.locator("dt", { hasText: /^SubCategoría$/ }) }),
    ).toBeVisible();
    await expect(
      detailGrid.locator("div").filter({ hasText: "Fecha de alta (DateAdded)" }),
    ).toContainText(UTC_DATE_REGEX);
    await expect(
      detailGrid
        .locator("div")
        .filter({ hasText: "Fecha de modificación (UpdatedDate)" }),
    ).toContainText(UTC_DATE_REGEX);
    await expect(
      detailGrid.locator("div").filter({ hasText: "Creado por (AddedBy)" }),
    ).toBeVisible();
    await expect(
      detailGrid.locator("div").filter({ hasText: "Modificado por (ModifiedBy)" }),
    ).toBeVisible();

    await page.goto("/products/999999");
    await expect(
      page.getByRole("heading", { name: /Producto no encontrado \(404\)/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/no existe o fue eliminado del catálogo/i),
    ).toBeVisible();
  });

  test("validates form, exercises HU-E3 dependent select, handles 409 duplicate, and completes create-edit-delete lifecycle", async ({
    page,
  }) => {
    await loginAs(page, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password);

    await page.goto("/products/new");
    await expect(
      page.getByRole("heading", { name: "Nuevo producto" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page).toHaveURL(/\/products\/new$/);
    await expect(
      page.getByText("Corrige los campos marcados antes de guardar."),
    ).toBeVisible();
    await expect(
      page.getByText("La descripción del producto es obligatoria."),
    ).toBeVisible();
    await expect(
      page.getByText("El código UPC es obligatorio."),
    ).toBeVisible();
    await expect(
      page.getByText("Selecciona una categoría."),
    ).toBeVisible();
    await expect(
      page.getByText("Selecciona una subcategoría."),
    ).toBeVisible();

    const categorySelect = page.getByLabel(/^Categoría/i);
    const subCategorySelect = page.getByLabel(/^SubCategoría/i);

    await expect(subCategorySelect).toBeDisabled();

    await categorySelect.selectOption("BEB");
    await expect(subCategorySelect).toBeEnabled();
    await expect(
      subCategorySelect.locator('option[value="BEB-AGU"]'),
    ).toBeAttached();
    await subCategorySelect.selectOption("BEB-AGU");
    await expect(subCategorySelect).toHaveValue("BEB-AGU");

    await categorySelect.selectOption("LAC");
    await expect(subCategorySelect).toBeEnabled();
    await expect(subCategorySelect).toHaveValue("");
    await expect(
      subCategorySelect.locator('option[value="BEB-AGU"]'),
    ).toHaveCount(0);
    await expect(
      subCategorySelect.locator('option[value="LAC-LEC"]'),
    ).toBeAttached();

    await categorySelect.selectOption("BEB");
    await expect(subCategorySelect).toBeEnabled();
    await expect(
      subCategorySelect.locator('option[value="BEB-AGU"]'),
    ).toBeAttached();
    await subCategorySelect.selectOption("BEB-AGU");
    await expect(subCategorySelect).toHaveValue("BEB-AGU");

    const descriptionInput = page.getByLabel(/Descripción del producto/i);
    const upcInput = page.getByLabel(/Código UPC/i);

    await descriptionInput.fill("Producto Duplicado E2E");
    await upcInput.fill(SEEDED_LEADING_ZERO_UPC);
    await page.getByRole("button", { name: "Crear producto" }).click();

    await expect(page).toHaveURL(/\/products\/new$/);
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Este código UPC ya existe en el catálogo." })
        .first(),
    ).toBeVisible();

    await descriptionInput.fill(E2E_PRODUCT_DESCRIPTION);
    await upcInput.fill(E2E_PRODUCT_UPC);
    await expect(categorySelect).toHaveValue("BEB");
    await expect(subCategorySelect).toHaveValue("BEB-AGU");
    await page.getByRole("button", { name: "Crear producto" }).click();

    await page.waitForURL(/\/products(\?saved=created)?$/);
    await expect(page.getByRole("status")).toContainText(
      "Producto creado correctamente.",
    );

    const searchInput = page.getByLabel(/Buscar por descripción o código UPC/i);
    await searchInput.fill(E2E_PRODUCT_UPC);
    await page.getByRole("button", { name: "Buscar" }).click();

    const createdRow = page.locator("tbody tr", { hasText: E2E_PRODUCT_UPC });
    await expect(createdRow).toHaveCount(1);
    await expect(createdRow).toContainText(E2E_PRODUCT_DESCRIPTION);

    await createdRow.getByRole("link", { name: "Ver detalle" }).click();
    await expect(page).toHaveURL(/\/products\/\d+$/);
    await expect(
      page.getByRole("heading", { name: E2E_PRODUCT_DESCRIPTION }),
    ).toBeVisible();
    await expect(page.getByText(`UPC: ${E2E_PRODUCT_UPC}`)).toBeVisible();

    await expect(
      page.locator("dl > div").filter({ hasText: "Creado por (AddedBy)" }),
    ).toContainText(TEST_USERS.ADMIN.email);
    await expect(
      page
        .locator("dl > div")
        .filter({ hasText: "Modificado por (ModifiedBy)" }),
    ).toContainText(TEST_USERS.ADMIN.email);

    await page.getByRole("link", { name: "Editar producto" }).click();
    await expect(page).toHaveURL(/\/products\/\d+\/edit$/);
    await expect(
      page.getByRole("heading", { name: "Editar producto" }),
    ).toBeVisible();

    const editDescriptionInput = page.getByLabel(/Descripción del producto/i);
    await expect(editDescriptionInput).toHaveValue(E2E_PRODUCT_DESCRIPTION);
    await editDescriptionInput.fill(E2E_PRODUCT_UPDATED_DESCRIPTION);
    await page.getByRole("button", { name: "Guardar cambios" }).click();

    await page.waitForURL(/\/products(\?saved=updated)?$/);
    await expect(page.getByRole("status")).toContainText(
      "Producto actualizado correctamente.",
    );

    await page.reload();
    await page
      .getByLabel(/Buscar por descripción o código UPC/i)
      .fill(E2E_PRODUCT_UPC);
    await page.getByRole("button", { name: "Buscar" }).click();

    const editedRow = page.locator("tbody tr", { hasText: E2E_PRODUCT_UPC });
    await expect(editedRow).toHaveCount(1);
    await expect(editedRow).toContainText(E2E_PRODUCT_UPDATED_DESCRIPTION);

    await editedRow.getByRole("button", { name: "Eliminar" }).click();

    const confirmDialog = page.getByRole("dialog");
    await expect(confirmDialog).toBeVisible();
    await expect(
      confirmDialog.getByRole("heading", {
        name: "Confirmar eliminación de producto",
      }),
    ).toBeVisible();
    await expect(confirmDialog).toContainText(E2E_PRODUCT_UPDATED_DESCRIPTION);
    await expect(confirmDialog).toContainText(E2E_PRODUCT_UPC);

    await confirmDialog
      .getByRole("button", { name: "Eliminar producto" })
      .click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.getByRole("status")).toContainText(
      "eliminado correctamente",
    );

    await expect(
      page.locator("tbody tr", { hasText: E2E_PRODUCT_UPC }),
    ).toHaveCount(0);
    await expect(
      page.getByText("No se encontraron productos con los filtros aplicados."),
    ).toBeVisible();
  });
});
