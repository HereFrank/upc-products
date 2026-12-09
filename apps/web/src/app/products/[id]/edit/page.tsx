import type { Metadata } from "next";
import { ProductForm } from "@/components/product-form";

export const metadata: Metadata = {
  title: "Editar producto · Catálogo de Productos UPC",
};

interface EditProductPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditProductPage({
  params,
}: EditProductPageProps) {
  const { id } = await params;
  const parsedId = /^\d+$/.test(id) ? Number(id) : null;

  return <ProductForm mode="edit" productId={parsedId} />;
}
