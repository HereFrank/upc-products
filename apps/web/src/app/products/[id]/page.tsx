import type { Metadata } from "next";
import { ProductDetail } from "@/components/product-detail";

export const metadata: Metadata = {
  title: "Detalle de producto · Catálogo de Productos UPC",
};

interface ProductDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { id } = await params;
  const parsedId = /^\d+$/.test(id) ? Number(id) : null;

  return <ProductDetail productId={parsedId} />;
}
