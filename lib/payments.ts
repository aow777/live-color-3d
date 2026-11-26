import { createHmac, timingSafeEqual } from "node:crypto";
import type { Order } from "./types";
import { brand } from "./brand";
import { formatMoney } from "./pricing";

export type PaymentOffer = {
  stripe: boolean;
  paypal: boolean;
  sandbox: boolean;
  warning: string | null;
};

export function paymentOffer(): PaymentOffer {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const paypalId = process.env.PAYPAL_CLIENT_ID?.trim() ?? "";
  const paypalSecret = process.env.PAYPAL_CLIENT_SECRET?.trim() ?? "";
  if (stripeKey.startsWith("sk_live_") || stripeKey.startsWith("rk_live_")) {
    return {
      stripe: false,
      paypal: false,
      sandbox: false,
      warning: "A live Stripe key is set. STLWKR refuses live charges. Replace it with an sk_test_ key.",
    };
  }
  const mode = (process.env.PAYMENT_MODE || "auto").toLowerCase();
  const stripe = stripeKey.startsWith("sk_test_") && mode !== "paypal" && mode !== "sandbox";
  const paypal = Boolean(paypalId && paypalSecret) && mode !== "stripe" && mode !== "sandbox";
  const sandbox = mode === "sandbox" || (!stripe && !paypal && mode !== "stripe" && mode !== "paypal");
  let warning: string | null = null;
  if (mode === "stripe" && !stripe) warning = "PAYMENT_MODE=stripe but STRIPE_SECRET_KEY is not an sk_test_ key.";
  if (mode === "paypal" && !paypal) warning = "PAYMENT_MODE=paypal but the PayPal sandbox id and secret are missing.";
  if (sandbox) {
    warning =
      "Sandbox checkout is on. Cards are not charged. Connect a Stripe test key or PayPal sandbox credentials before taking real orders.";
  }
  return { stripe, paypal, sandbox, warning };
}

export function sandboxCardResult(pan: string, exp: string, cvc: string): "ok" | "declined" | "invalid" {
  const digits = pan.replace(/\s+/g, "");
  if (digits === "4000000000000002") return "declined";
  if (digits !== "4242424242424242") return "invalid";
  const match = /^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/.exec(exp.trim());
  if (!match) return "invalid";
  const expiry = new Date(2000 + Number(match[2]), Number(match[1]), 1);
  if (expiry.getTime() <= Date.now()) return "invalid";
  if (!/^\d{3,4}$/.test(cvc.trim())) return "invalid";
  return "ok";
}

export async function createStripeCheckout(input: {
  order: Order;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; id: string }> {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!key.startsWith("sk_test_")) throw new Error("Stripe checkout needs an sk_test_ key.");
  const body = new URLSearchParams();
  body.set("mode", "payment");
  body.set("success_url", input.successUrl);
  body.set("cancel_url", input.cancelUrl);
  body.set("client_reference_id", input.order.id);
  body.set("customer_email", input.order.customer.email);
  body.set("metadata[orderId]", input.order.id);
  body.set("line_items[0][quantity]", "1");
  body.set("line_items[0][price_data][currency]", "usd");
  body.set("line_items[0][price_data][unit_amount]", String(input.order.quote.totalCents));
  body.set("line_items[0][price_data][product_data][name]", `${brand.name} print ${input.order.modelName}`);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const data = (await response.json()) as { url?: string; id?: string; error?: { message?: string } };
  if (!response.ok || !data.url || !data.id) {
    throw new Error(data.error?.message || "Stripe could not start checkout.");
  }
  return { url: data.url, id: data.id };
}

export async function stripeSessionPaid(sessionId: string, orderId: string): Promise<boolean> {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!key.startsWith("sk_test_")) return false;
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!response.ok) return false;
  const data = (await response.json()) as {
    payment_status?: string;
    client_reference_id?: string;
    metadata?: { orderId?: string };
  };
  const matches = data.client_reference_id === orderId || data.metadata?.orderId === orderId;
  return matches && data.payment_status === "paid";
}

export function stripeSignatureOk(payload: string, header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const timestamp = /t=(\d+)/.exec(header)?.[1];
  const signatures = [...header.matchAll(/v1=([a-f0-9]+)/g)].map((match) => match[1]);
  if (!timestamp || !signatures.length) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > 60 * 10) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  const right = Buffer.from(expected);
  return signatures.some((signature) => {
    const left = Buffer.from(signature);
    return left.length === right.length && timingSafeEqual(left, right);
  });
}

const PAYPAL_SANDBOX = "https://api-m.sandbox.paypal.com";

async function paypalToken(): Promise<string> {
  const id = process.env.PAYPAL_CLIENT_ID?.trim() ?? "";
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim() ?? "";
  if (!id || !secret) throw new Error("PayPal sandbox credentials are not set.");
  const response = await fetch(`${PAYPAL_SANDBOX}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = (await response.json()) as { access_token?: string };
  if (!response.ok || !data.access_token) throw new Error("PayPal sandbox refused the credentials.");
  return data.access_token;
}

export async function createPaypalOrder(order: Order, returnUrl: string, cancelUrl: string): Promise<{ id: string; url: string }> {
  const token = await paypalToken();
  const response = await fetch(`${PAYPAL_SANDBOX}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          custom_id: order.id,
          description: `${brand.name} print ${order.modelName}`,
          amount: { currency_code: "USD", value: (order.quote.totalCents / 100).toFixed(2) },
        },
      ],
      application_context: {
        brand_name: brand.name,
        user_action: "PAY_NOW",
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    }),
  });
  const data = (await response.json()) as { id?: string; links?: { rel: string; href: string }[] };
  const url = data.links?.find((link) => link.rel === "approve")?.href;
  if (!response.ok || !data.id || !url) throw new Error("PayPal sandbox could not start checkout.");
  if (!url.startsWith("https://www.sandbox.paypal.com/")) {
    throw new Error("PayPal did not return a sandbox approval link.");
  }
  return { id: data.id, url };
}

export async function capturePaypalOrder(paypalOrderId: string): Promise<boolean> {
  const token = await paypalToken();
  const response = await fetch(`${PAYPAL_SANDBOX}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (!response.ok) return false;
  const data = (await response.json()) as { status?: string };
  return data.status === "COMPLETED";
}

export function orderSummary(order: Order): string {
  return [
    `${brand.name} order ${order.id}`,
    `${order.customer.name} <${order.customer.email}>`,
    `${order.modelName} · ${order.quote.colors} color(s) · about ${order.quote.grams.toFixed(1)} g`,
    formatMoney(order.quote.totalCents),
    `${order.customer.line1}, ${order.customer.city} ${order.customer.region} ${order.customer.postal}`,
    order.customer.notes ? `Notes: ${order.customer.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
