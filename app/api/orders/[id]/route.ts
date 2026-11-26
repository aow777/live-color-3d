import { handle } from "@/lib/http";
import { getOrder } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const order = await getOrder(id);
    return Response.json({
      id: order.id,
      status: order.status,
      modelName: order.modelName,
      quote: order.quote,
      customer: { name: order.customer.name, city: order.customer.city, region: order.customer.region },
      tracking: order.tracking ?? null,
      payment: { provider: order.payment.provider },
      createdAt: order.createdAt,
      paidAt: order.paidAt ?? null,
    });
  });
}
