import { handle, HttpError } from "@/lib/http";
import { createUpload } from "@/lib/store";
import { inspectModel } from "@/lib/validate-model";
import { readUpload } from "@/lib/store";

export async function POST(request: Request) {
  return handle(async () => {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose an STL or 3MF.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const inspected = await inspectModel(file.name, bytes);
    const saved = await createUpload(file.name.replace(/\.(stl|3mf)$/i, ""), inspected.kind, bytes);
    return Response.json({ ...saved, triangles: inspected.stats.triangles, sizeMm: inspected.stats.sizeMm });
  });
}

export async function GET(request: Request) {
  return handle(async () => {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    const upload = await readUpload(id);
    return new Response(Buffer.from(upload.bytes), {
      headers: { "content-type": upload.meta.kind === "stl" ? "model/stl" : "model/3mf", "cache-control": "no-store" },
    });
  });
}
