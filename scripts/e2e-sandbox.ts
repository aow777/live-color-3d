/**
 * Sandbox walk: quote a painted mesh, pay with the test card, check the webhook and the shop desk.
 * Usage: ORDER_WEBHOOK_LOG=/tmp/stlwkr-hooks.jsonl npx tsx scripts/e2e-sandbox.ts http://127.0.0.1:47231
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildPainted3mf, parse3mf } from "../lib/threemf";
import { parseStl } from "../lib/stl";
import { weldPositions } from "../lib/mesh";
import { addMix, shadeRamp } from "../lib/mixes";
import type { Filament } from "../lib/types";
import JSZip from "jszip";

async function main() {
const base = process.argv[2] || "http://127.0.0.1:47231";
const password = process.env.ADMIN_PASSWORD || "stlwkr-dev-admin";
const hookLog = process.env.ORDER_WEBHOOK_LOG || "/tmp/stlwkr-hooks.jsonl";

async function json(path: string, init?: RequestInit) {
  const response = await fetch(base + path, init);
  const data = (await response.json()) as Record<string, unknown>;
  return { response, data };
}

const health = await fetch(base + "/api/health");
assert.equal(health.status, 200);

const shop = await json("/api/shop");
assert.equal(shop.response.status, 200);
const models = shop.data.models as { id: string; name: string }[];
assert.ok(models.some((model) => model.id === "example-coin" && model.name.includes("Example")));

const stl = await readFile(new URL("../public/catalog/example-coin.stl", import.meta.url));
const welded = weldPositions(parseStl(stl.buffer.slice(stl.byteOffset, stl.byteOffset + stl.byteLength)));
const pricing = shop.data.pricing as { bedX: number; bedY: number; bedZ: number };
let filaments = shop.data.palette as Filament[];
const mixed = addMix(filaments, [1, 3], [60, 40], "bambu");
assert.ok(!("error" in mixed), "error" in mixed ? mixed.error : "");
filaments = mixed.palette;
const shaded = shadeRamp(filaments, 1, mixed.slot, 4, "bambu");
assert.ok(!("error" in shaded), "error" in shaded ? shaded.error : "");
filaments = shaded.palette;
const paint = new Uint8Array(welded.tris.length / 3);
paint.fill(1);
const third = Math.floor(paint.length / 3);
for (let i = 0; i < third; i++) paint[i] = mixed.slot;
for (let i = third; i < third * 2; i++) paint[i] = shaded.slots[1];
const bytes = await buildPainted3mf({
  name: "Example coin",
  verts: welded.verts,
  tris: welded.tris,
  paint,
  filaments,
  bed: { x: pricing.bedX, y: pricing.bedY, z: pricing.bedZ },
  mode: "bambu",
});

const form = new FormData();
form.set("file", new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer]), "example-coin.3mf");
form.set("meta", JSON.stringify({ modelName: "Example coin", source: "catalog", catalogId: "example-coin" }));
const draftRes = await fetch(base + "/api/drafts", { method: "POST", body: form });
const draft = (await draftRes.json()) as { id: string; quote: { totalCents: number; colors: number; placeholderRates: boolean }; error?: string };
assert.equal(draftRes.status, 200, draft.error);
assert.ok(draft.quote.colors >= 3, "mixes should add quote colors");
assert.equal(draft.quote.placeholderRates, true);

const orderRes = await json("/api/orders", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    draftId: draft.id,
    expectedTotalCents: draft.quote.totalCents,
    oversizedAck: false,
    method: "sandbox",
    customer: {
      name: "Ada Tester",
      email: "ada@example.com",
      line1: "12 Oak Street",
      line2: "",
      city: "Willacoochee",
      region: "GA",
      postal: "31650",
      country: "United States",
      notes: "Sandbox end-to-end",
    },
  }),
});
assert.equal(orderRes.response.status, 200, JSON.stringify(orderRes.data));
const orderId = String(orderRes.data.orderId);

const pay = await json(`/api/orders/${orderId}/pay`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ pan: "4242424242424242", exp: "12/30", cvc: "123" }),
});
assert.equal(pay.response.status, 200, JSON.stringify(pay.data));
assert.equal((pay.data.order as { status: string }).status, "paid");

const file = await fetch(`${base}/api/orders/${orderId}/file?token=${encodeURIComponent("")}`);
assert.equal(file.status, 401);

const login = await json("/api/admin/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ password }),
});
assert.equal(login.response.status, 200);
const cookie = login.response.headers.getSetCookie?.().find((row) => row.startsWith("stlwkr_admin=")) ?? "";
assert.ok(cookie, "admin cookie missing");
const desk = await fetch(base + "/api/admin/orders", { headers: { cookie: cookie.split(";")[0] } });
const deskJson = (await desk.json()) as { orders: { id: string; status: string }[] };
assert.equal(desk.status, 200);
assert.ok(deskJson.orders.some((order) => order.id === orderId && order.status === "paid"));

const download = await fetch(base + `/api/orders/${orderId}/file`, { headers: { cookie: cookie.split(";")[0] } });
assert.equal(download.status, 200);
const saved = new Uint8Array(await download.arrayBuffer());
assert.ok(saved[0] === 0x50 && saved[1] === 0x4b, "3MF should be a zip");
const zip = await JSZip.loadAsync(saved);
const root = await zip.file("3D/3dmodel.model")!.async("string");
const settings = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string")) as {
  filament_is_mixed: string[];
  filament_mixed_components: string[];
  filament_mixed_sublayer_ratios: string[];
  enable_mixed_color_sublayer: string;
};
assert.match(root, /BambuStudio-/);
const firstMix = settings.filament_is_mixed.indexOf("1");
assert.ok(firstMix > 0, "a real spool must come before the first mix");
assert.ok(settings.filament_is_mixed.slice(0, firstMix).every((flag) => flag === "0"));
assert.ok(settings.filament_mixed_components[firstMix].includes(","));
assert.ok(settings.filament_mixed_sublayer_ratios[firstMix].includes(","));
assert.equal(settings.enable_mixed_color_sublayer, "1");
const parsed = await parse3mf(saved);
assert.ok(parsed.filaments.some((filament) => filament.mixed));

const hooks = await readFile(hookLog, "utf8");
assert.match(hooks, new RegExp(orderId));
assert.match(hooks, /order\.paid/);
console.log("sandbox end-to-end passed", orderId);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
