import { handle } from "@/lib/http";
import { refreshDraft } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    return Response.json(await refreshDraft(id));
  });
}
