import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getPricing, savePricing } from "@/lib/store";
import type { PricingConfig } from "@/lib/types";

export async function GET(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => Response.json({ pricing: await getPricing() }));
}

export async function PUT(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => {
    const body = (await request.json()) as { pricing?: PricingConfig };
    const current = await getPricing();
    const next = { ...current, ...body.pricing, currency: "usd" as const };
    const pricing = await savePricing(next);
    return Response.json({ pricing });
  });
}
