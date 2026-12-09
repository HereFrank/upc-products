"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiClientError,
  deleteProduct,
  getCurrentUser,
  listCategories,
  listProducts,
  listSubCategories,
} from "@/lib/api-client";
import { formatUtcDateTime } from "@/lib/format";
import {
  USER_ROLE,
  type AuthUser,
  type Category,
  type PaginatedProductsMeta,
  type Product,
  type SubCategory,
} from "@/lib/types";
import { AppHeader } from "./app-header";
import { DeleteConfirmModal } from "./delete-confirm-modal";

const PAGE_LIMIT = 25;

const SAVED_MESSAGES: Record<string, string> = {
  created: "Producto creado correctamente.",
  updated: "Producto actualizado correctamente.",
  deleted: "Producto eliminado correctamente.",
};

export function ProductsCatalog() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const savedFlag = searchParams.get("saved");

  const [user, setUser] = useState<AuthUser | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedSubCategory, setSelectedSubCategory] = useState("");
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<PaginatedProductsMeta>({
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    totalPages: 0,
  });

  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [isLoadingSubCategories, setIsLoadingSubCategories] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const subCategoryRequestIdRef = useRef(0);

  useEffect(() => {
    if (!savedFlag) {
      return;
    }

    const message = SAVED_MESSAGES[savedFlag];
    if (message) {
      setFeedbackMessage(message);
    }

    router.replace("/products");
  }, [savedFlag, router]);

  useEffect(() => {
    let active = true;

    async function loadSessionAndCategories(): Promise<void> {
      try {
        const [meResult, categoriesResult] = await Promise.all([
          getCurrentUser(),
          listCategories(),
        ]);

        if (!active) {
          return;
        }

        setUser(meResult.user);
        setCategories(categoriesResult);
      } catch (error: unknown) {
        if (!active) {
          return;
        }

        if (error instanceof ApiClientError && error.statusCode === 401) {
          router.replace("/login");
          return;
        }

        setLoadError(
          error instanceof ApiClientError
            ? error.messages[0]
            : "No se pudo cargar la información del usuario.",
        );
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    }

    void loadSessionAndCategories();

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    let active = true;

    async function loadProductsPage(): Promise<void> {
      setIsLoadingProducts(true);
      setLoadError(null);

      try {
        const result = await listProducts({
          search: appliedSearch,
          categoryCode: selectedCategory,
          subCategoryCode: selectedSubCategory,
          page,
          limit: PAGE_LIMIT,
        });

        if (!active) {
          return;
        }

        setProducts(result.items);
        setMeta(result.meta);
      } catch (error: unknown) {
        if (!active) {
          return;
        }

        if (error instanceof ApiClientError && error.statusCode === 401) {
          router.replace("/login");
          return;
        }

        setLoadError(
          error instanceof ApiClientError
            ? error.messages[0]
            : "No fue posible cargar el catálogo de productos.",
        );
      } finally {
        if (active) {
          setIsLoadingProducts(false);
        }
      }
    }

    void loadProductsPage();

    return () => {
      active = false;
    };
  }, [
    appliedSearch,
    selectedCategory,
    selectedSubCategory,
    page,
    reloadToken,
    router,
  ]);

  async function handleCategoryChange(nextCategoryCode: string): Promise<void> {
    setSelectedCategory(nextCategoryCode);
    setSelectedSubCategory("");
    setSubCategories([]);
    setPage(1);

    const requestId = subCategoryRequestIdRef.current + 1;
    subCategoryRequestIdRef.current = requestId;

    if (!nextCategoryCode) {
      setIsLoadingSubCategories(false);
      return;
    }

    setIsLoadingSubCategories(true);
    try {
      const loadedSubCategories = await listSubCategories(nextCategoryCode);
      if (subCategoryRequestIdRef.current === requestId) {
        setSubCategories(loadedSubCategories);
      }
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        router.replace("/login");
      }
    } finally {
      if (subCategoryRequestIdRef.current === requestId) {
        setIsLoadingSubCategories(false);
      }
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function handleClearFilters(): void {
    subCategoryRequestIdRef.current += 1;
    setSearchInput("");
    setAppliedSearch("");
    setSelectedCategory("");
    setSelectedSubCategory("");
    setSubCategories([]);
    setIsLoadingSubCategories(false);
    setPage(1);
  }

  function openDeleteModal(product: Product): void {
    setDeleteError(null);
    setDeleteTarget(product);
  }

  function closeDeleteModal(): void {
    if (isDeleting) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deleteTarget || isDeleting) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);

    try {
      await deleteProduct(deleteTarget.id);
      const removedDescription = deleteTarget.upcDescription;
      setDeleteTarget(null);
      setFeedbackMessage(
        `Producto "${removedDescription}" eliminado correctamente.`,
      );

      if (products.length === 1 && page > 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        setReloadToken((prev) => prev + 1);
      }
    } catch (error: unknown) {
      if (error instanceof ApiClientError) {
        if (error.statusCode === 401) {
          router.replace("/login");
          return;
        }
        if (error.statusCode === 403) {
          setDeleteError("No tienes permisos para eliminar productos.");
        } else if (error.statusCode === 404) {
          setDeleteError("El producto ya no existe en el catálogo.");
        } else {
          setDeleteError(error.messages[0] ?? "No se pudo eliminar el producto.");
        }
      } else {
        setDeleteError("Ocurrió un error al intentar eliminar el producto.");
      }
    } finally {
      setIsDeleting(false);
    }
  }

  const isAdmin = user?.role === USER_ROLE.ADMIN;
  const hasActiveFilters = Boolean(
    appliedSearch || selectedCategory || selectedSubCategory,
  );
  const totalPagesDisplay = Math.max(meta.totalPages, 1);

  return (
    <div className="min-h-screen bg-surface">
      <AppHeader user={user} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Listado de productos
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Consulta, filtra y verifica productos registrados con código UPC-A.
            </p>
          </div>

          {isAdmin && (
            <Link
              href="/products/new"
              className="inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Nuevo producto
            </Link>
          )}
        </div>

        {feedbackMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
          >
            <span>{feedbackMessage}</span>
            <button
              type="button"
              onClick={() => setFeedbackMessage(null)}
              aria-label="Cerrar notificación"
              className="rounded-md px-2 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700"
            >
              Cerrar
            </button>
          </div>
        )}

        <section
          aria-label="Filtros del catálogo"
          className="mt-6 rounded-2xl border border-border bg-surface-card p-5 shadow-xs"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end"
          >
            <div className="md:col-span-5">
              <label
                htmlFor="catalog-search"
                className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                Buscar por descripción o código UPC
              </label>
              <input
                id="catalog-search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Ej. Café tostado o 012345678905"
                className="mt-1.5 block w-full rounded-lg border border-border bg-surface-card px-3.5 py-2 text-sm text-ink placeholder:text-slate-400 focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="catalog-category"
                className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                Categoría
              </label>
              <select
                id="catalog-category"
                value={selectedCategory}
                onChange={(event) => void handleCategoryChange(event.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand"
              >
                <option value="">Todas las categorías</option>
                {categories.map((category) => (
                  <option key={category.code} value={category.code}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="catalog-subcategory"
                className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                SubCategoría
              </label>
              <select
                id="catalog-subcategory"
                value={selectedSubCategory}
                disabled={!selectedCategory || isLoadingSubCategories}
                onChange={(event) => {
                  setSelectedSubCategory(event.target.value);
                  setPage(1);
                }}
                className="mt-1.5 block w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted"
              >
                <option value="">
                  {isLoadingSubCategories
                    ? "Cargando..."
                    : "Todas"}
                </option>
                {subCategories.map((subCategory) => (
                  <option key={subCategory.code} value={subCategory.code}>
                    {subCategory.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2 md:col-span-2 md:justify-end">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:flex-none"
              >
                Buscar
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-card px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Limpiar
                </button>
              )}
            </div>
          </form>
        </section>

        {loadError && (
          <div
            role="alert"
            className="mt-6 flex flex-col gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-4 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="font-medium">{loadError}</span>
            <button
              type="button"
              onClick={() => setReloadToken((prev) => prev + 1)}
              className="inline-flex items-center justify-center rounded-lg border border-rose-300 bg-surface-card px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rose-700"
            >
              Reintentar
            </button>
          </div>
        )}

        <section
          aria-label="Tabla de productos"
          aria-busy={isInitializing || isLoadingProducts}
          className="mt-6 overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs"
        >
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-left text-sm">
              <thead className="bg-surface-muted text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3.5">
                    Descripción (UpcDescription)
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Código UPC
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Categoría
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    SubCategoría
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Fecha de alta (UTC)
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Fecha de modificación (UTC)
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right">
                    Acciones
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border bg-surface-card">
                {(isInitializing || isLoadingProducts) && products.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-sm text-ink-muted"
                    >
                      Cargando productos del catálogo...
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-sm text-ink-muted"
                    >
                      {hasActiveFilters
                        ? "No se encontraron productos con los filtros aplicados."
                        : "Aún no hay productos registrados en el catálogo."}
                    </td>
                  </tr>
                ) : (
                  products.map((product) => (
                    <tr
                      key={product.id}
                      className="transition-colors hover:bg-surface"
                    >
                      <td className="max-w-xs px-4 py-3.5 font-medium text-ink">
                        <span className="line-clamp-2">
                          {product.upcDescription}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-ink tabular-nums">
                        {product.upcCode}
                      </td>
                      <td className="px-4 py-3.5 text-ink">
                        {product.categoryName}
                      </td>
                      <td className="px-4 py-3.5 text-ink-muted">
                        {product.subCategoryName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-ink-muted tabular-nums">
                        {formatUtcDateTime(product.dateAdded)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-ink-muted tabular-nums">
                        {formatUtcDateTime(product.updatedDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Link
                            href={`/products/${product.id}`}
                            className="rounded-md border border-border bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"
                          >
                            Ver detalle
                          </Link>

                          {isAdmin && (
                            <>
                              <Link
                                href={`/products/${product.id}/edit`}
                                className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"
                              >
                                Editar
                              </Link>
                              <button
                                type="button"
                                onClick={() => openDeleteModal(product)}
                                className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rose-700"
                              >
                                Eliminar
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-center justify-between gap-3 border-t border-border bg-surface px-4 py-3.5 text-sm sm:flex-row">
            <p className="text-ink-muted">
              Total:{" "}
              <span className="font-semibold text-ink">{meta.total}</span>{" "}
              {meta.total === 1 ? "producto" : "productos"} · Página{" "}
              <span className="font-semibold text-ink">{meta.page}</span> de{" "}
              <span className="font-semibold text-ink">{totalPagesDisplay}</span>
            </p>

            <nav
              aria-label="Paginación de productos"
              className="flex items-center gap-2"
            >
              <button
                type="button"
                disabled={page <= 1 || isLoadingProducts}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-card px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
              >
                Anterior
              </button>

              <button
                type="button"
                disabled={
                  meta.totalPages === 0 ||
                  page >= meta.totalPages ||
                  isLoadingProducts
                }
                onClick={() => setPage((prev) => prev + 1)}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-card px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
              >
                Siguiente
              </button>
            </nav>
          </div>
        </section>
      </main>

      <DeleteConfirmModal
        product={deleteTarget}
        isDeleting={isDeleting}
        errorMessage={deleteError}
        onCancel={closeDeleteModal}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
