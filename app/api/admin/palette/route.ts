import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getPalette, savePalette } from "@/lib/store";
import type { Filament } from "@/lib/types";

export async function GET(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => Response.json({ palette: await getPalette() }));
}

export async function PUT(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => {
    const body = (await request.json()) as { palette?: Filament[] };
    const palette = await savePalette(body.palette ?? []);
    return Response.json({ palette });
  });
}
