"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CatalogModel, Filament, PricingConfig } from "@/lib/types";
import type { PaymentOffer } from "@/lib/payments";
import { brand } from "@/lib/brand";
import { isShopPrinterId, shopPrinters, type ShopPrinterId } from "@/lib/printers";

type Model = CatalogModel & { url: string };
type Shop = {
  models: Model[];
  palette: Filament[];
  pricing: PricingConfig;
  payment: PaymentOffer;
};

export function HomeShop() {
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [printerId, setPrinterId] = useState<ShopPrinterId>("h3c");

  useEffect(() => {
    const saved = localStorage.getItem("stlwkr-printer");
    if (isShopPrinterId(saved)) setPrinterId(saved);
  }, []);

  useEffect(() => {
    fetch("/api/shop")
      .then(async (response) => {
        const data = (await response.json()) as Shop & { error?: string };
        if (!response.ok) throw new Error(data.error || "The coloring book didn't load.");
        setShop(data);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setUploadError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/uploads", { method: "POST", body: form });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id) throw new Error(data.error || "That file didn't upload.");
      router.push(`/paint?upload=${data.id}`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-10">
      <section className="grid items-end gap-8 lg:grid-cols-[1.3fr_0.7fr]">
        <div>
          <p className="font-heading text-sm text-primary">{brand.name} {brand.byline}</p>
          <h1 className="font-heading mt-3 max-w-xl text-4xl leading-tight sm:text-5xl">
            Pick a model to color!
          </h1>
          <p className="mt-4 max-w-xl text-foreground/80">
            This is a coloring book you can hold. Open a page, color it with the filaments on William Steele’s rack in
            Willacoochee, then ask for a real 3D print of what you just made. He prints it and ships it.
          </p>
        </div>
        <ol className="glass grid gap-3 rounded-3xl p-5 text-sm text-foreground/80">
          <li>1. Open a page, or bring your own blank model</li>
          <li>2. Color it with a pencil or a finger</li>
          <li>3. Pick the H3C, the P3C, or the Snapmaker U1, then get it printed</li>
        </ol>
      </section>

      {shop?.payment.warning && (
        <p className="glass rounded-2xl border-amber-300/30 px-4 py-3 text-sm note">{shop.payment.warning}</p>
      )}
      {shop?.pricing.placeholder && (
        <p className="glass rounded-2xl px-4 py-3 text-sm text-foreground/80">
          The prices you see are placeholders. William still has to set his real base, per-gram, color, and shipping
          rates in the shop desk.
        </p>
      )}
      {error && <p className="text-destructive">{error}</p>}

      <section id="pages" className="grid gap-4">
        <div className="glass flex flex-wrap items-center gap-2 rounded-3xl p-4">
          <p className="mr-2 text-sm">Print it on</p>
          {(Object.keys(shopPrinters) as ShopPrinterId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={cn(buttonVariants({ variant: printerId === id ? "default" : "outline" }), "h-11 px-4")}
              onClick={() => {
                setPrinterId(id);
                localStorage.setItem("stlwkr-printer", id);
              }}
            >
              {shopPrinters[id].name.replace("Bambu Lab ", "")}
            </button>
          ))}
          <p className="w-full text-sm text-muted-foreground">{shopPrinters[printerId].blurb}</p>
        </div>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-2xl">Pages to color</h2>
            <p className="text-sm text-muted-foreground">Each model is a page. Color it, then get a physical copy.</p>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">{shop ? `${shop.palette.length} crayons on the rack` : ""}</p>
        </div>
        {!shop && !error && <p className="text-muted-foreground">Opening the book…</p>}
        {shop && shop.models.length === 0 && <p className="text-muted-foreground">The book is empty right now. William will add pages from the shop desk.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {shop?.models.map((model) => (
            <Card key={model.id} className="glass border-0 bg-transparent shadow-none">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-xl text-foreground">{model.name}</CardTitle>
                  <Badge variant="outline">Page</Badge>
                  {model.example && <Badge variant="outline">Example</Badge>}
                </div>
                <CardDescription className="text-muted-foreground">{model.blurb}</CardDescription>
              </CardHeader>
              <CardContent>
                <Shape modelId={model.id} />
                <Link href={`/paint?model=${model.id}`} className={cn(buttonVariants(), "mt-4 h-11 px-4")}>
                  Color this page
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="glass rounded-2xl p-5">
        <h2 className="font-heading text-xl">Bring a blank page of your own</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Upload an STL or 3MF, up to 25 MB and 250,000 triangles. It becomes a page only you color. It is not added to the book.
        </p>
        <label className="mt-4 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-primary/40 bg-muted px-4 py-6 text-center">
          <span className="text-sm text-foreground">{busy ? "Checking the page…" : "Drop an STL or 3MF, or tap to choose one"}</span>
          <input
            className="sr-only"
            type="file"
            accept=".stl,.3mf,model/stl,application/octet-stream"
            disabled={busy}
            onChange={(event) => onFile(event.target.files?.[0])}
          />
        </label>
        {uploadError && <p className="mt-3 text-sm text-destructive">{uploadError}</p>}
      </section>
    </main>
  );
}

function Shape({ modelId }: { modelId: string }) {
  const star = modelId.includes("star");
  return (
    <div className="mt-2 grid h-28 place-items-center rounded-xl bg-muted ring-1 ring-border">
      <svg viewBox="0 0 120 80" className="h-20 w-32" aria-hidden="true">
        {star ? (
          <polygon
            points="60,8 70,32 96,32 75,48 83,72 60,58 37,72 45,48 24,32 50,32"
            fill="none"
            stroke="#1f6f6b"
            strokeWidth="1.4"
          />
        ) : (
          <>
            <ellipse cx="60" cy="40" rx="36" ry="18" fill="none" stroke="#1f6f6b" strokeWidth="1.4" />
            <ellipse cx="60" cy="40" rx="18" ry="8" fill="none" stroke="#1f6f6b" strokeWidth="1" opacity="0.6" />
          </>
        )}
      </svg>
    </div>
  );
}
