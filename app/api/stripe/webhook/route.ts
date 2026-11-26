import { handle, requestOrigin } from "@/lib/http";
import { getOrder, listOrders } from "@/lib/store";
import { markPaid } from "@/lib/fulfill";
import { stripeSignatureOk } from "@/lib/payments";

export async function POST(request: Request) {
  return handle(async () => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
    const payload = await request.text();
    if (!secret || !stripeSignatureOk(payload, request.headers.get("stripe-signature"), secret)) {
      return Response.json({ error: "Stripe signature was not accepted." }, { status: 400 });
    }
    const event = JSON.parse(payload) as {
      type?: string;
      data?: { object?: { id?: string; metadata?: { orderId?: string }; client_reference_id?: string; payment_status?: string } };
    };
    if (event.type === "checkout.session.completed" && event.data?.object?.payment_status === "paid") {
      const orderId = event.data.object.metadata?.orderId || event.data.object.client_reference_id || "";
      if (orderId) {
        const order = await getOrder(orderId).catch(() => null);
        if (order && order.status === "pending_payment") {
          await markPaid(order.id, "stripe", event.data.object.id, requestOrigin(request));
        }
      }
    }
    return Response.json({ received: true, orders: (await listOrders()).length });
  });
}
