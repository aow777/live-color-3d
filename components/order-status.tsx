"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatMoney } from "@/lib/pricing";

type PublicOrder = {
  id: string;
  status: string;
  modelName: string;
  quote: { totalCents: number; colors: number; grams: number };
  customer: { name: string; city: string; region: string };
  tracking: string | null;
  payment: { provider: string };
  error?: string;
};

export function OrderStatus({ id }: { id: string }) {
  const params = useSearchParams();
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const sessionId = params.get("session_id");
    const run = async () => {
      if (sessionId) {
        await fetch(`/api/orders/${id}/confirm`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
      }
      const response = await fetch(`/api/orders/${id}`);
      const data = (await response.json()) as PublicOrder;
      if (!response.ok) throw new Error(data.error || "That order was not found.");
      setOrder(data);
    };
    run().catch((err: Error) => setError(err.message));
  }, [id, params]);

  if (error) return <main className="mx-auto max-w-xl px-4 py-16 text-destructive">{error}</main>;
  if (!order) return <main className="mx-auto max-w-xl px-4 py-16 text-muted-foreground">Looking up the order…</main>;
  const cancelled = params.get("cancelled") === "1" && order.status === "pending_payment";

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-12">
      <p className="font-mono text-xs tracking-[0.2em] text-primary">{order.id}</p>
      <h1 className="text-3xl font-medium">
        {order.status === "pending_payment" ? "This print isn’t paid for yet" : "Your coloring is going to the printer"}
      </h1>
      {cancelled && <p className="note">Checkout was cancelled. You can try the payment again from the quote if it is still open, or contact William.</p>}
      <div className="glass rounded-2xl p-5">
        <p>{order.modelName}</p>
        <p className="mt-1 font-mono text-primary">{formatMoney(order.quote.totalCents)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {order.status} · {order.payment.provider} · ships toward {order.customer.city}, {order.customer.region}
        </p>
        {order.tracking && <p className="mt-2 text-sm">Tracking {order.tracking}</p>}
      </div>
      {order.status === "pending_payment" && order.payment.provider === "sandbox" && (
        <Link href={`/checkout/sandbox/${order.id}`} className="text-primary">
          Finish sandbox payment
        </Link>
      )}
      <Link href="/" className="text-sm text-muted-foreground">
        Back to the book
      </Link>
    </main>
  );
}
