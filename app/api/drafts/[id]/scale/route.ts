import { handle } from "@/lib/http";
import { scaleDraftToFit } from "@/lib/store";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await context.params;
    return Response.json(await scaleDraftToFit(id));
  });
}
