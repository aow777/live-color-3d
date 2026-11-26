import { handle, HttpError } from "@/lib/http";
import { catalogFile, getCatalog } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const model = (await getCatalog()).find((item) => item.id === id && item.published);
    if (!model) throw new HttpError(404, "That model is not in the catalog.");
    const bytes = await catalogFile(model);
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": "model/stl",
        "cache-control": "no-store",
      },
    });
  });
}
