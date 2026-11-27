import { promises as fs } from "node:fs";
import path from "node:path";
import type { CatalogModel, Draft, Filament, Order, OrderStatus, PricingConfig, PrinterMode, Quote } from "./types";
import { HttpError } from "./http";
import { isHexColor } from "./color";
import { meshStats } from "./mesh";
import { quotePrint } from "./pricing";
import { isShopPrinterId, shopPrinter, type ShopPrinterId } from "./printers";
import { buildPainted3mf, compactAssignment, parse3mf } from "./threemf";
import { isSafeId, newId, newToken } from "./ids";

const dataRoot = () => process.env.DATA_DIR || path.join(process.cwd(), "data");

let queue: Promise<unknown> = Promise.resolve();

function locked<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function ready() {
  await fs.mkdir(path.join(dataRoot(), "files"), { recursive: true });
  await fs.mkdir(path.join(dataRoot(), "uploads"), { recursive: true });
}

async function readSeed<T>(name: string): Promise<T> {
  const raw = await fs.readFile(path.join(process.cwd(), "content", name), "utf8");
  return JSON.parse(raw) as T;
}

async function readConfig<T>(name: string): Promise<T> {
  await ready();
  const file = path.join(dataRoot(), name);
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    const seed = await readSeed<T>(name);
    await fs.writeFile(file, JSON.stringify(seed, null, 2));
    return seed;
  }
}

async function writeConfig<T>(name: string, value: T) {
  await ready();
  const file = path.join(dataRoot(), name);
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2));
  await fs.rename(tmp, file);
}

export function normalizePricing(config: PricingConfig): PricingConfig {
  const printer = shopPrinter(config.printerId);
  return {
    ...config,
    currency: "usd",
    placeholder: Boolean(config.placeholder),
    printerId: printer.id,
    printerName: printer.name,
    bedX: printer.bedX,
    bedY: printer.bedY,
    bedZ: printer.bedZ,
    bedPlaceholder: false,
  };
}

export function getPricing() {
  return readConfig<PricingConfig>("pricing.json").then(normalizePricing);
}

export function savePricing(config: PricingConfig) {
  return locked(async () => {
    if (config.baseCents < 0 || config.perGramCents < 0 || config.extraColorCents < 0 || config.shippingCents < 0) {
      throw new HttpError(400, "Prices can't be negative.");
    }
    const next = normalizePricing(config);
    await writeConfig("pricing.json", next);
    return next;
  });
}

export function getPalette() {
  return readConfig<Filament[]>("palette.json");
}

export function savePalette(palette: Filament[]) {
  return locked(async () => {
    if (palette.length < 1 || palette.length > 16) throw new HttpError(400, "Stock between 1 and 16 filaments.");
    const clean = palette.map((filament) => ({
      name: filament.name.trim().slice(0, 40),
      hex: filament.hex.trim(),
      line: filament.line.trim().slice(0, 40) || "PLA",
    }));
    if (clean.some((filament) => filament.name.length < 2 || !isHexColor(filament.hex))) {
      throw new HttpError(400, "Each filament needs a name and a #RRGGBB color.");
    }
    await writeConfig("palette.json", clean);
    return clean;
  });
}

export function getCatalog() {
  return readConfig<CatalogModel[]>("catalog.json");
}

export async function publicCatalog() {
  const models = await getCatalog();
  return models.filter((model) => model.published);
}

export function saveCatalog(models: CatalogModel[]) {
  return locked(() => writeConfig("catalog.json", models));
}

export async function catalogFile(model: CatalogModel): Promise<Uint8Array> {
  if (model.filename.includes("..") || model.filename.includes("/") || model.filename.includes("\\")) {
    throw new HttpError(400, "That catalog file name is not allowed.");
  }
  const file =
    model.storage === "seed"
      ? path.join(process.cwd(), "public", "catalog", model.filename)
      : path.join(dataRoot(), "files", model.filename);
  return new Uint8Array(await fs.readFile(file));
}

async function readList<T>(name: string): Promise<T[]> {
  await ready();
  try {
    return JSON.parse(await fs.readFile(path.join(dataRoot(), name), "utf8")) as T[];
  } catch {
    return [];
  }
}

async function writeList<T>(name: string, rows: T[]) {
  await writeConfig(name, rows);
}

export async function priceBytes(bytes: Uint8Array, printerId?: ShopPrinterId): Promise<Quote> {
  const model = await parse3mf(bytes);
  const palette = await getPalette();
  const fromFile: Filament[] = model.filaments.length
    ? model.filaments
    : model.filamentHexes.map((hex, index) => {
        const known = palette.find((filament) => filament.hex.toLowerCase() === hex.toLowerCase());
        return known ?? { name: `Filament ${index + 1}`, hex, line: "PLA" };
      });
  if (!fromFile.length && palette[0]) fromFile.push(palette[0]);
  const packed = compactAssignment(model.paint, fromFile);
  const pricing = await getPricing();
  const printer = shopPrinter(printerId ?? pricing.printerId);
  return quotePrint(meshStats(model.verts, model.tris), packed.filaments, { ...pricing, printerId: printer.id });
}

export async function createUpload(name: string, kind: "stl" | "3mf", bytes: Uint8Array) {
  const id = newId("up");
  await ready();
  await fs.writeFile(path.join(dataRoot(), "uploads", id), bytes);
  await fs.writeFile(
    path.join(dataRoot(), "uploads", `${id}.json`),
    JSON.stringify({ id, name: name.slice(0, 80), kind, createdAt: new Date().toISOString() }),
  );
  return { id, name: name.slice(0, 80), kind };
}

export async function readUpload(id: string) {
  if (!isSafeId(id)) throw new HttpError(404, "That upload was not found.");
  const metaPath = path.join(dataRoot(), "uploads", `${id}.json`);
  try {
    const meta = JSON.parse(await fs.readFile(metaPath, "utf8")) as { id: string; name: string; kind: "stl" | "3mf" };
    const bytes = new Uint8Array(await fs.readFile(path.join(dataRoot(), "uploads", id)));
    return { meta, bytes };
  } catch {
    throw new HttpError(404, "That upload was not found.");
  }
}

export async function createDraft(input: {
  modelName: string;
  source: "catalog" | "upload";
  catalogId?: string;
  bytes: Uint8Array;
  printerId?: ShopPrinterId;
  exportMode?: PrinterMode;
}) {
  const pricing = await getPricing();
  const printer = shopPrinter(input.printerId ?? pricing.printerId);
  const quote = await priceBytes(input.bytes, printer.id);
  const id = newId("qt");
  const draft: Draft = {
    id,
    createdAt: new Date().toISOString(),
    modelName: input.modelName.slice(0, 80) || "Painted model",
    source: input.source,
    catalogId: input.catalogId,
    quote,
    printerId: printer.id,
    exportMode: input.exportMode === "toolchanger" ? "toolchanger" : "bambu",
  };
  await locked(async () => {
    await fs.writeFile(path.join(dataRoot(), "files", `draft-${id}.3mf`), input.bytes);
    const drafts = await readList<Draft>("drafts.json");
    drafts.push(draft);
    await writeList("drafts.json", drafts);
  });
  return draft;
}

export async function getDraft(id: string) {
  if (!isSafeId(id)) throw new HttpError(404, "That quote was not found.");
  const drafts = await readList<Draft>("drafts.json");
  const draft = drafts.find((item) => item.id === id);
  if (!draft) throw new HttpError(404, "That quote was not found.");
  return draft;
}

export async function refreshDraft(id: string) {
  const draft = await getDraft(id);
  const quote = await priceBytes(await readDraftFile(id), draft.printerId ?? draft.quote.printerId);
  await locked(async () => {
    const drafts = await readList<Draft>("drafts.json");
    const row = drafts.find((item) => item.id === id);
    if (row) row.quote = quote;
    await writeList("drafts.json", drafts);
  });
  return { ...draft, quote };
}

async function rewriteDraftFile(id: string, printerId: ShopPrinterId, scale: number) {
  const draft = await getDraft(id);
  const model = await parse3mf(await readDraftFile(id));
  const printer = shopPrinter(printerId);
  const palette = await getPalette();
  const filaments = model.filaments.length
    ? model.filaments
    : model.filamentHexes.map((hex, index) => palette.find((item) => item.hex.toLowerCase() === hex.toLowerCase()) ?? { name: `Filament ${index + 1}`, hex, line: "PLA" });
  const mode = draft.exportMode === "toolchanger" ? "toolchanger" : "bambu";
  const bytes = await buildPainted3mf({
    name: draft.modelName,
    verts: model.verts,
    tris: model.tris,
    paint: model.paint,
    filaments: filaments.length ? filaments : palette.slice(0, 1),
    bed: { x: printer.bedX, y: printer.bedY, z: printer.bedZ },
    mode,
    printer: printer.id,
    scale,
  });
  const quote = await priceBytes(bytes, printer.id);
  await locked(async () => {
    await fs.writeFile(path.join(dataRoot(), "files", `draft-${id}.3mf`), bytes);
    const drafts = await readList<Draft>("drafts.json");
    const row = drafts.find((item) => item.id === id);
    if (row) {
      row.quote = quote;
      row.printerId = printer.id;
    }
    await writeList("drafts.json", drafts);
  });
  return { ...draft, quote, printerId: printer.id };
}

export async function retargetDraft(id: string, printerId: ShopPrinterId) {
  if (!isShopPrinterId(printerId)) throw new HttpError(400, "Pick the H3C, the P3C, or the Snapmaker U1.");
  return rewriteDraftFile(id, printerId, 1);
}

export async function scaleDraftToFit(id: string) {
  const draft = await getDraft(id);
  const printer = shopPrinter(draft.printerId ?? draft.quote.printerId);
  const factor = draft.quote.scaleToFit && draft.quote.scaleToFit < 1 ? draft.quote.scaleToFit : 1;
  if (factor >= 1) return draft;
  return rewriteDraftFile(id, printer.id, factor);
}

async function readDraftFile(id: string) {
  try {
    return new Uint8Array(await fs.readFile(path.join(dataRoot(), "files", `draft-${id}.3mf`)));
  } catch {
    throw new HttpError(404, "The painted file for that quote is missing.");
  }
}

export async function getOrder(id: string) {
  if (!isSafeId(id)) throw new HttpError(404, "That order was not found.");
  const orders = await readList<Order>("orders.json");
  const order = orders.find((item) => item.id === id);
  if (!order) throw new HttpError(404, "That order was not found.");
  return order;
}

export async function listOrders() {
  const orders = await readList<Order>("orders.json");
  return orders.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function orderFile(order: Order) {
  const file = path.join(dataRoot(), "files", `order-${order.id}.3mf`);
  try {
    return new Uint8Array(await fs.readFile(file));
  } catch {
    throw new HttpError(404, "The 3MF for that order is missing.");
  }
}

async function mutateOrder(id: string, change: (order: Order) => Promise<void> | void) {
  return locked(async () => {
    const orders = await readList<Order>("orders.json");
    const order = orders.find((item) => item.id === id);
    if (!order) throw new HttpError(404, "That order was not found.");
    await change(order);
    await writeList("orders.json", orders);
    return order;
  });
}

export async function createOrderFromDraft(input: {
  draftId: string;
  customer: Order["customer"];
  expectedTotalCents: number;
  oversizedAck: boolean;
  provider: Order["payment"]["provider"];
}) {
  const draft = await getDraft(input.draftId);
  const bytes = await readDraftFile(draft.id);
  const quote = await priceBytes(bytes, draft.printerId ?? draft.quote.printerId);
  if (quote.totalCents !== input.expectedTotalCents) {
    throw new HttpError(409, "The quote changed. Review the new total before paying.");
  }
  if (!quote.fitsBed && !input.oversizedAck) {
    throw new HttpError(400, `This model may not fit the ${quote.bed.printer}. Confirm that before paying.`);
  }
  const order: Order = {
    id: newId("wk"),
    createdAt: new Date().toISOString(),
    status: "pending_payment",
    customer: input.customer,
    quote,
    modelName: draft.modelName,
    source: draft.source,
    catalogId: draft.catalogId,
    fileToken: newToken(),
    payment: { provider: input.provider },
  };
  await locked(async () => {
    await fs.writeFile(path.join(dataRoot(), "files", `order-${order.id}.3mf`), bytes);
    const orders = await readList<Order>("orders.json");
    orders.push(order);
    await writeList("orders.json", orders);
    const drafts = await readList<Draft>("drafts.json");
    await writeList(
      "drafts.json",
      drafts.filter((item) => item.id !== draft.id),
    );
    await fs.rm(path.join(dataRoot(), "files", `draft-${draft.id}.3mf`), { force: true });
  });
  return order;
}

export function patchOrder(id: string, change: (order: Order) => void) {
  return mutateOrder(id, change);
}

export function isOrderStatus(value: string): value is OrderStatus {
  return ["pending_payment", "paid", "printing", "shipped", "cancelled"].includes(value);
}

export async function addCatalogUpload(input: { name: string; blurb: string; bytes: Uint8Array }) {
  const id = newId("cat");
  const filename = `${id}.stl`;
  const model: CatalogModel = {
    id,
    name: input.name.trim().slice(0, 80),
    blurb: input.blurb.trim().slice(0, 240) || "Added from the shop desk.",
    example: false,
    published: true,
    storage: "upload",
    filename,
  };
  if (model.name.length < 2) throw new HttpError(400, "The model needs a name.");
  await locked(async () => {
    await fs.writeFile(path.join(dataRoot(), "files", filename), input.bytes);
    const models = await getCatalog();
    models.push(model);
    await writeConfig("catalog.json", models);
  });
  return model;
}

export async function removeCatalogModel(id: string) {
  await locked(async () => {
    const models = await getCatalog();
    const model = models.find((item) => item.id === id);
    if (!model) throw new HttpError(404, "That model is not in the catalog.");
    await writeConfig(
      "catalog.json",
      models.filter((item) => item.id !== id),
    );
    if (model.storage === "upload") await fs.rm(path.join(dataRoot(), "files", model.filename), { force: true });
  });
}
