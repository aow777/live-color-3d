import { handle, HttpError } from "@/lib/http";
import { isShopPrinterId } from "@/lib/printers";
import { createDraft } from "@/lib/store";
import { parse3mf, assertMeshLimits } from "@/lib/threemf";
import { meshStats } from "@/lib/mesh";

export async function POST(request: Request) {
  return handle(async () => {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "The painted 3MF is missing.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > 25 * 1024 * 1024) throw new HttpError(400, "That painted file is over 25 MB.");
    const model = await parse3mf(bytes);
    const stats = meshStats(model.verts, model.tris);
    try {
      assertMeshLimits(stats.triangles, bytes.byteLength);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "That painted file can't be ordered.");
    }
    let meta: { modelName?: string; source?: string; catalogId?: string; printerId?: string; exportMode?: string } = {};
    try {
      meta = JSON.parse(String(form.get("meta") || "{}")) as typeof meta;
    } catch {
      throw new HttpError(400, "The quote details were unreadable.");
    }
    const source = meta.source === "catalog" ? "catalog" : "upload";
    const draft = await createDraft({
      modelName: String(meta.modelName || "Painted model"),
      source,
      catalogId: meta.catalogId ? String(meta.catalogId).slice(0, 48) : undefined,
      bytes,
      printerId: isShopPrinterId(meta.printerId) ? meta.printerId : undefined,
      exportMode: meta.exportMode === "toolchanger" ? "toolchanger" : "bambu",
    });
    return Response.json(draft);
  });
}
