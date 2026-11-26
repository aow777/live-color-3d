import { NextRequest } from "next/server";
import { handle, HttpError } from "@/lib/http";
import { getOrder, orderFile } from "@/lib/store";
import { adminFromRequest } from "@/lib/auth";
import { timingSafeEqual } from "node:crypto";

function tokenOk(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const order = await getOrder(id);
    const token = request.nextUrl.searchParams.get("token") ?? "";
    if (!adminFromRequest(request) && !tokenOk(token, order.fileToken)) {
      throw new HttpError(401, "That download link is not valid.");
    }
    const bytes = await orderFile(order);
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": "model/3mf",
        "content-disposition": `attachment; filename="${order.id}.3mf"`,
        "cache-control": "no-store",
      },
    });
  });
}
