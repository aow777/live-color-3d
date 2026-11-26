import { paymentOffer } from "@/lib/payments";
import { getPalette, getPricing, publicCatalog } from "@/lib/store";
import { handle } from "@/lib/http";

export async function GET() {
  return handle(async () => {
    const [models, palette, pricing] = await Promise.all([publicCatalog(), getPalette(), getPricing()]);
    return Response.json({
      models: models.map((model) => ({
        ...model,
        url: model.storage === "seed" ? `/catalog/${model.filename}` : `/api/catalog/${model.id}/model`,
      })),
      palette,
      pricing,
      payment: paymentOffer(),
    });
  });
}
