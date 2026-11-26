import { patchOrder } from "./store";
import { notifyPaid } from "./notify";
import type { Order } from "./types";

export async function markPaid(
  orderId: string,
  provider: Order["payment"]["provider"],
  ref: string | undefined,
  origin: string,
) {
  const existing = await patchOrder(orderId, (order) => {
    if (order.status !== "pending_payment") return;
    order.status = "paid";
    order.paidAt = new Date().toISOString();
    order.payment = { provider, ref };
  });
  if (existing.status !== "paid") return existing;
  if (!existing.paidAt) return existing;
  return notifyPaid(orderId, origin);
}
