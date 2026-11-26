import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { handle } from "@/lib/http";
import { listOrders } from "@/lib/store";

export async function GET(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => Response.json({ orders: await listOrders() }));
}
