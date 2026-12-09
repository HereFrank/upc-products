import type { Metadata } from "next";
import { ProductForm } from "@/components/product-form";

export const metadata: Metadata = {
  title: "Nuevo producto · Catálogo de Productos UPC",
};

export default function NewProductPage() {
  return <ProductForm mode="create" />;
}
