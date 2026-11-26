import { handle, requestOrigin } from "@/lib/http";
import { getOrder } from "@/lib/store";
import { markPaid } from "@/lib/fulfill";
import { capturePaypalOrder } from "@/lib/payments";

export async function GET(request: Request) {
  return handle(async () => {
    const url = new URL(request.url);
    const orderId = url.searchParams.get("order") ?? "";
    const paypalId = url.searchParams.get("token") ?? "";
    const order = await getOrder(orderId);
    const origin = requestOrigin(request);
    if (order.status === "pending_payment" && paypalId && paypalId === order.payment.ref) {
      const captured = await capturePaypalOrder(paypalId);
      if (captured) await markPaid(order.id, "paypal", paypalId, origin);
    }
    return Response.redirect(`${origin}/order/${order.id}`, 303);
  });
}
