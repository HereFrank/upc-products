import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductsCatalog } from "@/components/products-catalog";

export const metadata: Metadata = {
  title: "Productos · Catálogo de Productos UPC",
};

function CatalogLoadingFallback() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-border bg-surface-card p-8 text-sm text-ink-muted shadow-xs">
        Cargando catálogo de productos...
      </div>
    </main>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<CatalogLoadingFallback />}>
      <ProductsCatalog />
    </Suspense>
  );
}
