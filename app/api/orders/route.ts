import { handle, HttpError, requestOrigin } from "@/lib/http";
import { parseCustomer } from "@/lib/customer";
import { createOrderFromDraft, patchOrder } from "@/lib/store";
import { createPaypalOrder, createStripeCheckout, paymentOffer } from "@/lib/payments";

export async function POST(request: Request) {
  return handle(async () => {
    const body = (await request.json()) as {
      draftId?: string;
      customer?: unknown;
      expectedTotalCents?: number;
      oversizedAck?: boolean;
      method?: "stripe" | "paypal" | "sandbox";
    };
    const offer = paymentOffer();
    if (offer.warning && !offer.stripe && !offer.paypal && !offer.sandbox) throw new HttpError(503, offer.warning);
    const method = body.method ?? (offer.sandbox ? "sandbox" : offer.stripe ? "stripe" : "paypal");
    if (method === "sandbox" && !offer.sandbox) throw new HttpError(400, "Sandbox checkout is off.");
    if (method === "stripe" && !offer.stripe) throw new HttpError(400, "Stripe test checkout is not configured.");
    if (method === "paypal" && !offer.paypal) throw new HttpError(400, "PayPal sandbox is not configured.");
    if (!body.draftId) throw new HttpError(400, "The quote is missing.");
    const order = await createOrderFromDraft({
      draftId: body.draftId,
      customer: parseCustomer(body.customer),
      expectedTotalCents: Number(body.expectedTotalCents),
      oversizedAck: Boolean(body.oversizedAck),
      provider: method,
    });
    const origin = requestOrigin(request);
    if (method === "sandbox") return Response.json({ orderId: order.id, next: "sandbox" });
    if (method === "stripe") {
      const session = await createStripeCheckout({
        order,
        successUrl: `${origin}/order/${order.id}?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${origin}/order/${order.id}?cancelled=1`,
      });
      await patchOrder(order.id, (row) => {
        row.payment.ref = session.id;
      });
      return Response.json({ orderId: order.id, next: "stripe", url: session.url });
    }
    const paypal = await createPaypalOrder(
      order,
      `${origin}/api/paypal/return?order=${order.id}`,
      `${origin}/order/${order.id}?cancelled=1`,
    );
    await patchOrder(order.id, (row) => {
      row.payment.ref = paypal.id;
    });
    return Response.json({ orderId: order.id, next: "paypal", url: paypal.url });
  });
}
