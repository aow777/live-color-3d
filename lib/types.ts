import type { ShopPrinterId } from "./printers";

export type PrinterMode = "bambu" | "toolchanger";

export type Filament = {
  name: string;
  hex: string;
  line: string;
  mixed?: boolean;
  /** 1-based slots of real spools in this same palette. */
  components?: number[];
  /** Whole percents, same order as components. */
  percents?: number[];
  /** Bambu native bottom-to-top gradient, only for two plain spools. */
  gradient?: string;
};

export type CatalogModel = {
  id: string;
  name: string;
  blurb: string;
  example: boolean;
  published: boolean;
  /** seed files live in public/catalog; uploads live in the data directory */
  storage: "seed" | "upload";
  filename: string;
};

export type PricingConfig = {
  placeholder: boolean;
  currency: "usd";
  baseCents: number;
  perGramCents: number;
  extraColorCents: number;
  shippingCents: number;
  plaDensityGPerCm3: number;
  wallThicknessMm: number;
  infill: number;
  minimumGrams: number;
  printerId: ShopPrinterId;
  printerName: string;
  bedX: number;
  bedY: number;
  bedZ: number;
  bedPlaceholder: boolean;
};

export type QuoteLine = {
  label: string;
  cents: number;
  note?: string;
};

export type Quote = {
  placeholderRates: boolean;
  currency: "usd";
  grams: number;
  triangles: number;
  colors: number;
  sizeMm: { x: number; y: number; z: number };
  fitsBed: boolean;
  /** 1 when it already fits. Otherwise the uniform scale that would fit. */
  scaleToFit: number;
  printerId: ShopPrinterId;
  bed: { x: number; y: number; z: number; placeholder: boolean; printer: string };
  lines: QuoteLine[];
  totalCents: number;
  volumeMm3: number;
  areaMm2: number;
  filaments: Filament[];
};

export type Customer = {
  name: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postal: string;
  country: string;
  notes: string;
};

export type OrderStatus = "pending_payment" | "paid" | "printing" | "shipped" | "cancelled";

export type Order = {
  id: string;
  createdAt: string;
  paidAt?: string;
  status: OrderStatus;
  customer: Customer;
  quote: Quote;
  modelName: string;
  source: "catalog" | "upload";
  catalogId?: string;
  fileToken: string;
  tracking?: string;
  payment: { provider: "sandbox" | "stripe" | "paypal"; ref?: string };
  webhook?: { event: string; ok: boolean; at: string; error?: string };
  email?: { ok: boolean; at: string; error?: string };
};

export type Draft = {
  id: string;
  createdAt: string;
  modelName: string;
  source: "catalog" | "upload";
  catalogId?: string;
  quote: Quote;
  printerId?: ShopPrinterId;
  exportMode?: PrinterMode;
};

export type MeshData = {
  verts: Float32Array;
  tris: Uint32Array;
  paint: Uint8Array;
};
