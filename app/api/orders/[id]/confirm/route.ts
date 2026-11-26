import { handle, requestOrigin } from "@/lib/http";
import { getOrder } from "@/lib/store";
import { markPaid } from "@/lib/fulfill";
import { stripeSessionPaid } from "@/lib/payments";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const order = await getOrder(id);
    const body = (await request.json()) as { sessionId?: string };
    const sessionId = body.sessionId || order.payment.ref || "";
    if (order.status === "pending_payment") {
      const paid = await stripeSessionPaid(sessionId, order.id);
      if (paid) await markPaid(order.id, "stripe", sessionId, requestOrigin(request));
    }
    const fresh = await getOrder(id);
    return Response.json({
      id: fresh.id,
      status: fresh.status,
      modelName: fresh.modelName,
      quote: fresh.quote,
      customer: { name: fresh.customer.name, email: fresh.customer.email, city: fresh.customer.city },
      tracking: fresh.tracking ?? null,
      payment: { provider: fresh.payment.provider },
      createdAt: fresh.createdAt,
    });
  });
}
