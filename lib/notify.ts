import type { Order } from "./types";
import { brand } from "./brand";
import { orderSummary } from "./payments";
import { getOrder, patchOrder } from "./store";

export function downloadUrl(origin: string, order: Order): string {
  const base = (process.env.PUBLIC_BASE_URL || origin).replace(/\/$/, "");
  return `${base}/api/orders/${order.id}/file?token=${encodeURIComponent(order.fileToken)}`;
}

export function orderPayload(order: Order, origin: string, event: "order.paid" | "order.updated") {
  return {
    event,
    sandbox: order.payment.provider === "sandbox",
    product: brand.name,
    maker: brand.maker,
    shop: brand.maker,
    printer: order.quote.bed.printer,
    order: {
      id: order.id,
      status: order.status,
      createdAt: order.createdAt,
      paidAt: order.paidAt ?? null,
      customer: order.customer,
      model: { name: order.modelName, source: order.source, catalogId: order.catalogId ?? null },
      quote: {
        currency: order.quote.currency,
        totalCents: order.quote.totalCents,
        grams: order.quote.grams,
        colors: order.quote.colors,
        lines: order.quote.lines,
        filaments: order.quote.filaments,
        sizeMm: order.quote.sizeMm,
        fitsBed: order.quote.fitsBed,
        placeholderRates: order.quote.placeholderRates,
      },
      tracking: order.tracking ?? null,
      payment: order.payment,
      downloadUrl: downloadUrl(origin, order),
    },
  };
}

async function postWebhook(order: Order, origin: string, event: "order.paid" | "order.updated") {
  const url = process.env.ORDER_WEBHOOK_URL?.trim();
  if (!url) return { ok: false, error: "ORDER_WEBHOOK_URL is unset" };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": `${brand.name}-orders` },
      body: JSON.stringify(orderPayload(order, origin, event)),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { ok: false, error: `Webhook responded ${response.status}` };
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Webhook failed" };
  }
}

async function sendEmail(order: Order, origin: string) {
  const to = process.env.ORDER_NOTIFY_EMAIL?.trim();
  if (!to) return { ok: false, error: "ORDER_NOTIFY_EMAIL is unset" };
  const smtp = process.env.SMTP_URL?.trim();
  if (!smtp) return { ok: false, error: "SMTP_URL is unset" };
  try {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport(smtp);
    await transport.sendMail({
      from: process.env.SMTP_FROM?.trim() || to,
      to,
      subject: `${brand.name} paid order ${order.id}`,
      text: `${orderSummary(order)}\n\n3MF: ${downloadUrl(origin, order)}`,
    });
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Email failed" };
  }
}

export async function notifyPaid(orderId: string, origin: string) {
  const current = await getOrder(orderId);
  if (current.webhook?.ok && current.webhook.event === "order.paid") return current;
  const hook = await postWebhook(current, origin, "order.paid");
  const email = await sendEmail(current, origin);
  return patchOrder(orderId, (order) => {
    order.webhook = { event: "order.paid", ok: hook.ok, at: new Date().toISOString(), error: hook.error };
    order.email = { ok: email.ok, at: new Date().toISOString(), error: email.error };
  });
}

export async function notifyUpdated(orderId: string, origin: string) {
  const current = await getOrder(orderId);
  const hook = await postWebhook(current, origin, "order.updated");
  if (!process.env.ORDER_WEBHOOK_URL?.trim()) return current;
  return patchOrder(orderId, (order) => {
    order.webhook = { event: "order.updated", ok: hook.ok, at: new Date().toISOString(), error: hook.error };
  });
}
