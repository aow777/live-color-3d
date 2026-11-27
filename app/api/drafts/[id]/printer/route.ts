import { handle, HttpError } from "@/lib/http";
import { isShopPrinterId } from "@/lib/printers";
import { retargetDraft } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    const body = (await request.json()) as { printerId?: string };
    if (!isShopPrinterId(body.printerId)) throw new HttpError(400, "Pick the H3C, the P3C, or the Snapmaker U1.");
    return Response.json(await retargetDraft(id, body.printerId));
  });
}
