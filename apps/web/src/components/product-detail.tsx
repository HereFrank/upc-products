"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiClientError,
  deleteProduct,
  getCurrentUser,
  getProduct,
} from "@/lib/api-client";
import { formatUtcDateTime } from "@/lib/format";
import { USER_ROLE, type AuthUser, type Product } from "@/lib/types";
import { AppHeader } from "./app-header";
import { DeleteConfirmModal } from "./delete-confirm-modal";

interface ProductDetailProps {
  productId: number | null;
}

export function ProductDetail({ productId }: ProductDetailProps) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDetail(): Promise<void> {
      setIsLoading(true);
      setNotFoundError(false);
      setLoadError(null);

      try {
        const meResult = await getCurrentUser();
        if (!active) {
          return;
        }
        setUser(meResult.user);

        if (productId === null || !Number.isInteger(productId) || productId <= 0) {
          setNotFoundError(true);
          return;
        }

        const loadedProduct = await getProduct(productId);
        if (!active) {
          return;
        }
        setProduct(loadedProduct);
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
          setLoadError("No fue posible cargar el detalle del producto.");
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadDetail();

    return () => {
      active = false;
    };
  }, [productId, router]);

  async function handleConfirmDelete(): Promise<void> {
    if (!product || isDeleting) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);

    try {
      await deleteProduct(product.id);
      router.push("/products?saved=deleted");
      router.refresh();
    } catch (error: unknown) {
      if (error instanceof ApiClientError) {
        if (error.statusCode === 401) {
          router.replace("/login");
          return;
        }
        if (error.statusCode === 403) {
          setDeleteError("No tienes permisos para eliminar productos.");
        } else if (error.statusCode === 404) {
          setDeleteError("El producto ya fue eliminado.");
        } else {
          setDeleteError(error.messages[0]);
        }
      } else {
        setDeleteError("No fue posible eliminar el producto.");
      }
      setIsDeleting(false);
    }
  }

  const isAdmin = user?.role === USER_ROLE.ADMIN;

  return (
    <div className="min-h-screen bg-surface">
      <AppHeader user={user} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/products"
            className="inline-flex items-center rounded-lg border border-border bg-surface-card px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Volver al catálogo
          </Link>

          {isAdmin && product && (
            <div className="flex items-center gap-2">
              <Link
                href={`/products/${product.id}/edit`}
                className="inline-flex items-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Editar producto
              </Link>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setIsDeleteModalOpen(true);
                }}
                className="inline-flex items-center rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
              >
                Eliminar
              </button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div
            aria-busy="true"
            className="rounded-2xl border border-border bg-surface-card p-8 text-sm text-ink-muted shadow-xs"
          >
            Cargando información del producto...
          </div>
        ) : notFoundError ? (
          <section className="rounded-2xl border border-border bg-surface-card p-8 shadow-xs">
            <h1 className="text-xl font-bold text-ink">
              Producto no encontrado (404)
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              El producto que buscas no existe o fue eliminado del catálogo.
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
        ) : product ? (
          <article className="rounded-2xl border border-border bg-surface-card p-6 shadow-xs sm:p-8">
            <div className="border-b border-border pb-5">
              <span className="inline-flex items-center rounded-full bg-surface-muted px-3 py-1 font-mono text-xs font-semibold text-ink-muted tabular-nums">
                ID #{product.id}
              </span>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">
                {product.upcDescription}
              </h1>
              <p className="mt-1 font-mono text-sm font-semibold text-brand tabular-nums">
                UPC: {product.upcCode}
              </p>
            </div>

            <dl className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Id
                </dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                  {product.id}
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Código UPC (UpcCode)
                </dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                  {product.upcCode}
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4 sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Descripción (UpcDescription)
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink">
                  {product.upcDescription}
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Categoría
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink">
                  {product.categoryName}{" "}
                  <span className="font-mono text-xs text-ink-muted">
                    ({product.categoryCode})
                  </span>
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  SubCategoría
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink">
                  {product.subCategoryName}{" "}
                  <span className="font-mono text-xs text-ink-muted">
                    ({product.subCategoryCode})
                  </span>
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Fecha de alta (DateAdded)
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-ink tabular-nums">
                  {formatUtcDateTime(product.dateAdded)}
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Fecha de modificación (UpdatedDate)
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-ink tabular-nums">
                  {formatUtcDateTime(product.updatedDate)}
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Creado por (AddedBy)
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink">
                  {product.addedBy}
                </dd>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Modificado por (ModifiedBy)
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink">
                  {product.modifiedBy}
                </dd>
              </div>
            </dl>
          </article>
        ) : null}
      </main>

      <DeleteConfirmModal
        product={isDeleteModalOpen ? product : null}
        isDeleting={isDeleting}
        errorMessage={deleteError}
        onCancel={() => {
          if (!isDeleting) {
            setIsDeleteModalOpen(false);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
