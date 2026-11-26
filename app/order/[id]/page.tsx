import { Suspense } from "react";
import { OrderStatus } from "@/components/order-status";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<main className="px-4 py-16 text-muted-foreground">Looking up the order…</main>}>
      <OrderStatus id={id} />
    </Suspense>
  );
}
