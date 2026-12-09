"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiClientError,
  createProduct,
  getCurrentUser,
  getProduct,
  listCategories,
  listSubCategories,
  updateProduct,
} from "@/lib/api-client";
import { cn } from "@/lib/cn";
import {
  USER_ROLE,
  type AuthUser,
  type Category,
  type SubCategory,
} from "@/lib/types";
import { validateUpc } from "@/lib/upc";
import { AppHeader } from "./app-header";

const FORM_MODE = {
  CREATE: "create",
  EDIT: "edit",
} as const;

type FormMode = (typeof FORM_MODE)[keyof typeof FORM_MODE];

interface ProductFormProps {
  mode: FormMode;
  productId?: number | null;
}

interface FieldErrors {
  upcDescription?: string;
  upcCode?: string;
  categoryCode?: string;
  subCategoryCode?: string;
}

const MAX_DESCRIPTION_LENGTH = 255;

export function ProductForm({ mode, productId = null }: ProductFormProps) {
  const router = useRouter();
  const isEditMode = mode === FORM_MODE.EDIT;

  const [user, setUser] = useState<AuthUser | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);

  const [upcDescription, setUpcDescription] = useState("");
  const [upcCode, setUpcCode] = useState("");
  const [categoryCode, setCategoryCode] = useState("");
  const [subCategoryCode, setSubCategoryCode] = useState("");

  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoadingSubCategories, setIsLoadingSubCategories] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [notFoundError, setNotFoundError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const subCategoryRequestIdRef = useRef(0);

  useEffect(() => {
    let active = true;

    async function loadFormContext(): Promise<void> {
      setIsInitializing(true);
      setNotFoundError(false);
      setLoadError(null);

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

        if (meResult.user.role !== USER_ROLE.ADMIN) {
          return;
        }

        if (isEditMode) {
          if (
            productId === null ||
            !Number.isInteger(productId) ||
            productId <= 0
          ) {
            setNotFoundError(true);
            return;
          }

          const existingProduct = await getProduct(productId);
          if (!active) {
            return;
          }

          setUpcDescription(existingProduct.upcDescription);
          setUpcCode(existingProduct.upcCode);
          setCategoryCode(existingProduct.categoryCode);

          const loadedSubCategories = await listSubCategories(
            existingProduct.categoryCode,
          );
          if (!active) {
            return;
          }

          setSubCategories(loadedSubCategories);
          setSubCategoryCode(existingProduct.subCategoryCode);
        }
      } catch (error: unknown) {
        if (!active) {
          return;
        }

        if (error instanceof ApiClientError) {
          if (error.statusCode === 401) {
            router.replace("/login");
            return;
          }
          if (error.statusCode === 404 || error.statusCode === 400) {
            setNotFoundError(true);
            return;
          }
          setLoadError(error.messages[0]);
        } else {
          setLoadError("No fue posible cargar los datos del formulario.");
        }
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    }

    void loadFormContext();

    return () => {
      active = false;
    };
  }, [isEditMode, productId, router]);

  async function handleCategoryChange(nextCategoryCode: string): Promise<void> {
    setCategoryCode(nextCategoryCode);
    setSubCategoryCode("");
    setSubCategories([]);
    setFieldErrors((prev) => ({
      ...prev,
      categoryCode: undefined,
      subCategoryCode: undefined,
    }));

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
        return;
      }
      if (subCategoryRequestIdRef.current === requestId) {
        setFormError(
          "No fue posible cargar las subcategorías de la categoría seleccionada.",
        );
      }
    } finally {
      if (subCategoryRequestIdRef.current === requestId) {
        setIsLoadingSubCategories(false);
      }
    }
  }

  function validateForm(): {
    valid: boolean;
    trimmedDescription: string;
    normalizedUpc: string;
  } {
    const errors: FieldErrors = {};
    const trimmedDescription = upcDescription.trim();

    if (!trimmedDescription) {
      errors.upcDescription = "La descripción del producto es obligatoria.";
    } else if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
      errors.upcDescription = `La descripción no puede superar los ${MAX_DESCRIPTION_LENGTH} caracteres.`;
    }

    const upcResult = validateUpc(upcCode);
    if (!upcResult.valid) {
      errors.upcCode = upcResult.message;
    }

    if (!categoryCode) {
      errors.categoryCode = "Selecciona una categoría.";
    }

    if (!subCategoryCode) {
      errors.subCategoryCode = "Selecciona una subcategoría.";
    }

    setFieldErrors(errors);

    return {
      valid: Object.keys(errors).length === 0,
      trimmedDescription,
      normalizedUpc: upcResult.valid ? upcResult.value : upcCode.trim(),
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    const validation = validateForm();
    if (!validation.valid) {
      setFormError("Corrige los campos marcados antes de guardar.");
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        upcDescription: validation.trimmedDescription,
        upcCode: validation.normalizedUpc,
        categoryCode,
        subCategoryCode,
      };

      if (isEditMode && productId !== null) {
        await updateProduct(productId, payload);
        router.push("/products?saved=updated");
      } else {
        await createProduct(payload);
        router.push("/products?saved=created");
      }
      router.refresh();
    } catch (error: unknown) {
      if (error instanceof ApiClientError) {
        if (error.statusCode === 401) {
          router.replace("/login");
          return;
        }

        if (error.statusCode === 409) {
          const duplicateMessage = "Este código UPC ya existe en el catálogo.";
          setFieldErrors((prev) => ({ ...prev, upcCode: duplicateMessage }));
          setFormError(duplicateMessage);
        } else if (error.statusCode === 403) {
          setFormError(
            "No tienes permisos para guardar productos (se requiere rol Administrador).",
          );
        } else if (error.statusCode === 404) {
          setFormError("El producto que intentas actualizar ya no existe.");
        } else if (error.statusCode === 400) {
          setFormError(
            error.messages.join(" ") ||
              "Los datos ingresados no superaron la validación del servidor.",
          );
        } else {
          setFormError(error.messages[0] ?? "No se pudo guardar el producto.");
        }
      } else {
        setFormError(
          "No fue posible comunicarse con el servidor al guardar el producto.",
        );
      }
      setIsSubmitting(false);
    }
  }

  const isManagerReadOnly = user !== null && user.role !== USER_ROLE.ADMIN;

  return (
    <div className="min-h-screen bg-surface">
      <AppHeader user={user} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="mb-6">
          <Link
            href="/products"
            className="inline-flex items-center rounded-lg border border-border bg-surface-card px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Volver al catálogo
          </Link>
        </div>

        {isInitializing ? (
          <div
            aria-busy="true"
            className="rounded-2xl border border-border bg-surface-card p-8 text-sm text-ink-muted shadow-xs"
          >
            Cargando formulario...
          </div>
        ) : isManagerReadOnly ? (
          <section
            role="alert"
            className="rounded-2xl border border-amber-300 bg-amber-50 p-6 shadow-xs sm:p-8"
          >
            <h1 className="text-xl font-bold text-amber-950">
              403 — Acceso de solo lectura
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-amber-900">
              Tu cuenta tiene el rol Manager (solo lectura), por lo que no está
              autorizada para crear ni editar productos en el catálogo.
            </p>
            <div className="mt-6">
              <Link
                href="/products"
                className="inline-flex items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Regresar al catálogo
              </Link>
            </div>
          </section>
        ) : notFoundError ? (
          <section className="rounded-2xl border border-border bg-surface-card p-8 shadow-xs">
            <h1 className="text-xl font-bold text-ink">
              Producto no encontrado (404)
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              No se encontró el producto solicitado para editar.
            </p>
            <div className="mt-6">
              <Link
                href="/products"
                className="inline-flex items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Regresar al listado
              </Link>
            </div>
          </section>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-sm font-medium text-rose-900"
          >
            {loadError}
          </div>
        ) : (
          <section className="rounded-2xl border border-border bg-surface-card p-6 shadow-xs sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {isEditMode ? "Editar producto" : "Nuevo producto"}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {isEditMode
                ? "Actualiza la descripción, código UPC o clasificación del producto."
                : "Registra un nuevo producto con un código UPC-A válido de 12 dígitos."}
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="product-description"
                  className="block text-sm font-semibold text-ink"
                >
                  Descripción del producto (UpcDescription){" "}
                  <span aria-hidden="true">*</span>
                </label>
                <input
                  id="product-description"
                  name="upcDescription"
                  type="text"
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(fieldErrors.upcDescription)}
                  aria-describedby={
                    fieldErrors.upcDescription
                      ? "product-description-error"
                      : undefined
                  }
                  value={upcDescription}
                  onChange={(event) => {
                    setUpcDescription(event.target.value);
                    if (fieldErrors.upcDescription) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        upcDescription: undefined,
                      }));
                    }
                  }}
                  placeholder="Ej. Café Molido Orgánico 500 g"
                  className={cn(
                    "mt-1.5 block w-full rounded-lg border bg-surface-card px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0",
                    fieldErrors.upcDescription
                      ? "border-rose-500 focus:border-rose-600 focus:outline-rose-600"
                      : "border-border focus:border-brand focus:outline-brand",
                  )}
                />
                {fieldErrors.upcDescription && (
                  <p
                    id="product-description-error"
                    role="alert"
                    className="mt-1.5 text-xs font-medium text-rose-700"
                  >
                    {fieldErrors.upcDescription}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="product-upc"
                  className="block text-sm font-semibold text-ink"
                >
                  Código UPC (12 dígitos) <span aria-hidden="true">*</span>
                </label>
                <input
                  id="product-upc"
                  name="upcCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(fieldErrors.upcCode)}
                  aria-describedby={
                    fieldErrors.upcCode
                      ? "product-upc-help product-upc-error"
                      : "product-upc-help"
                  }
                  value={upcCode}
                  onChange={(event) => {
                    setUpcCode(event.target.value);
                    if (fieldErrors.upcCode) {
                      setFieldErrors((prev) => ({ ...prev, upcCode: undefined }));
                    }
                  }}
                  placeholder="012345678905"
                  className={cn(
                    "mt-1.5 block w-full rounded-lg border bg-surface-card px-3.5 py-2.5 font-mono text-sm text-ink tabular-nums placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0",
                    fieldErrors.upcCode
                      ? "border-rose-500 focus:border-rose-600 focus:outline-rose-600"
                      : "border-border focus:border-brand focus:outline-brand",
                  )}
                />
                <p id="product-upc-help" className="mt-1.5 text-xs text-ink-muted">
                  Debe contener exactamente 12 dígitos numéricos (incluyendo ceros
                  iniciales) y cumplir el dígito verificador UPC-A módulo 10.
                </p>
                {fieldErrors.upcCode && (
                  <p
                    id="product-upc-error"
                    role="alert"
                    className="mt-1.5 text-xs font-medium text-rose-700"
                  >
                    {fieldErrors.upcCode}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="product-category"
                    className="block text-sm font-semibold text-ink"
                  >
                    Categoría <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="product-category"
                    name="categoryCode"
                    required
                    aria-required="true"
                    aria-invalid={Boolean(fieldErrors.categoryCode)}
                    aria-describedby={
                      fieldErrors.categoryCode
                        ? "product-category-error"
                        : undefined
                    }
                    value={categoryCode}
                    onChange={(event) =>
                      void handleCategoryChange(event.target.value)
                    }
                    className={cn(
                      "mt-1.5 block w-full rounded-lg border bg-surface-card px-3 py-2.5 text-sm text-ink focus:outline-2 focus:outline-offset-0",
                      fieldErrors.categoryCode
                        ? "border-rose-500 focus:border-rose-600 focus:outline-rose-600"
                        : "border-border focus:border-brand focus:outline-brand",
                    )}
                  >
                    <option value="">Selecciona una categoría</option>
                    {categories.map((category) => (
                      <option key={category.code} value={category.code}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.categoryCode && (
                    <p
                      id="product-category-error"
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-rose-700"
                    >
                      {fieldErrors.categoryCode}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="product-subcategory"
                    className="block text-sm font-semibold text-ink"
                  >
                    SubCategoría <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="product-subcategory"
                    name="subCategoryCode"
                    required
                    aria-required="true"
                    disabled={!categoryCode || isLoadingSubCategories}
                    aria-invalid={Boolean(fieldErrors.subCategoryCode)}
                    aria-describedby={
                      fieldErrors.subCategoryCode
                        ? "product-subcategory-error"
                        : undefined
                    }
                    value={subCategoryCode}
                    onChange={(event) => {
                      setSubCategoryCode(event.target.value);
                      if (fieldErrors.subCategoryCode) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          subCategoryCode: undefined,
                        }));
                      }
                    }}
                    className={cn(
                      "mt-1.5 block w-full rounded-lg border bg-surface-card px-3 py-2.5 text-sm text-ink focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted",
                      fieldErrors.subCategoryCode
                        ? "border-rose-500 focus:border-rose-600 focus:outline-rose-600"
                        : "border-border focus:border-brand focus:outline-brand",
                    )}
                  >
                    <option value="">
                      {!categoryCode
                        ? "Primero selecciona una categoría"
                        : isLoadingSubCategories
                          ? "Cargando subcategorías..."
                          : "Selecciona una subcategoría"}
                    </option>
                    {subCategories.map((subCategory) => (
                      <option key={subCategory.code} value={subCategory.code}>
                        {subCategory.name}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.subCategoryCode && (
                    <p
                      id="product-subcategory-error"
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-rose-700"
                    >
                      {fieldErrors.subCategoryCode}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
                <Link
                  href="/products"
                  className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-card px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Cancelar
                </Link>

                <button
                  type="submit"
                  disabled={isSubmitting || isLoadingSubCategories}
                  className="inline-flex items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Guardando..."
                    : isEditMode
                      ? "Guardar cambios"
                      : "Crear producto"}
                </button>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
