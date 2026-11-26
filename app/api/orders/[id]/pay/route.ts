import { handle, HttpError, requestOrigin } from "@/lib/http";
import { getOrder } from "@/lib/store";
import { markPaid } from "@/lib/fulfill";
import { sandboxCardResult, paymentOffer } from "@/lib/payments";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const offer = paymentOffer();
    if (!offer.sandbox) throw new HttpError(400, "Sandbox checkout is off. Use the configured test checkout.");
    const { id } = await context.params;
    const order = await getOrder(id);
    if (order.status !== "pending_payment") throw new HttpError(400, "This order is not waiting for payment.");
    const body = (await request.json()) as { pan?: string; exp?: string; cvc?: string };
    const result = sandboxCardResult(String(body.pan ?? ""), String(body.exp ?? ""), String(body.cvc ?? ""));
    if (result === "declined") throw new HttpError(402, "The sandbox bank declined that card.");
    if (result === "invalid") {
      throw new HttpError(400, "Use 4242 4242 4242 4242, a future MM/YY, and a 3-digit CVC. No charge is made.");
    }
    const paid = await markPaid(order.id, "sandbox", "sandbox-4242", requestOrigin(request));
    return Response.json({ order: publicOrder(paid) });
  });
}

function publicOrder(order: Awaited<ReturnType<typeof getOrder>>) {
  return {
    id: order.id,
    status: order.status,
    modelName: order.modelName,
    quote: order.quote,
    customer: { name: order.customer.name, email: order.customer.email, city: order.customer.city },
    tracking: order.tracking ?? null,
    payment: { provider: order.payment.provider },
    createdAt: order.createdAt,
  };
}
