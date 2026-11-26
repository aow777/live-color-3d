import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { addCatalogUpload, getCatalog, removeCatalogModel, saveCatalog } from "@/lib/store";
import { inspectModel } from "@/lib/validate-model";

export async function GET(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => Response.json({ models: await getCatalog() }));
}

export async function POST(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose an STL to add to the catalog.");
    if (!file.name.toLowerCase().endsWith(".stl")) throw new HttpError(400, "Catalog models are STL files.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await inspectModel(file.name, bytes);
    const model = await addCatalogUpload({
      name: String(form.get("name") || file.name.replace(/\.stl$/i, "")),
      blurb: String(form.get("blurb") || ""),
      bytes,
    });
    return Response.json({ model });
  });
}

export async function PATCH(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => {
    const body = (await request.json()) as { id?: string; published?: boolean; example?: boolean; name?: string; blurb?: string };
    const models = await getCatalog();
    const model = models.find((item) => item.id === body.id);
    if (!model) throw new HttpError(404, "That model is not in the catalog.");
    if (typeof body.published === "boolean") model.published = body.published;
    if (typeof body.example === "boolean") model.example = body.example;
    if (typeof body.name === "string" && body.name.trim().length >= 2) model.name = body.name.trim().slice(0, 80);
    if (typeof body.blurb === "string") model.blurb = body.blurb.trim().slice(0, 240);
    await saveCatalog(models);
    return Response.json({ model });
  });
}

export async function DELETE(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  return handle(async () => {
    const id = request.nextUrl.searchParams.get("id") ?? "";
    await removeCatalogModel(id);
    return Response.json({ ok: true });
  });
}
