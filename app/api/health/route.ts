import { brand } from "@/lib/brand";

export function GET() {
  return Response.json({ ok: true, product: brand.name, maker: brand.maker });
}
