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

  useEffect(() => {
    fetch("/api/shop")
      .then(async (response) => {
        const data = (await response.json()) as Shop & { error?: string };
        if (!response.ok) throw new Error(data.error || "The bench didn't load.");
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
          <p className="font-mono text-xs tracking-[0.22em] text-teal-200/80">HOME PRINT SHOP · AMS COLOR</p>
          <h1 className="mt-3 max-w-xl text-4xl leading-tight font-medium tracking-tight sm:text-5xl">
            Color a model. I’ll print it on the H3C and ship it.
          </h1>
          <p className="mt-4 max-w-xl text-zinc-300">
            William Steele prints from his house in Willacoochee. Paint with the PLA actually on his rack, see a quote
            before you pay, and he slices the painted file in Bambu Studio.
          </p>
        </div>
        <ol className="glass grid gap-3 rounded-2xl p-4 font-mono text-xs tracking-wide text-zinc-300">
          <li>01 · Pick a bench model or bring your own STL / 3MF</li>
          <li>02 · Paint with a pencil or a mouse</li>
          <li>03 · Pay, then William prints and ships</li>
        </ol>
      </section>

      {shop?.payment.warning && (
        <p className="glass rounded-2xl border-amber-300/30 px-4 py-3 text-sm text-amber-100">{shop.payment.warning}</p>
      )}
      {shop?.pricing.placeholder && (
        <p className="glass rounded-2xl px-4 py-3 text-sm text-zinc-300">
          The prices you see are placeholders. William still has to set his real base, per-gram, color, and shipping
          rates in the shop desk.
        </p>
      )}
      {error && <p className="text-red-300">{error}</p>}

      <section id="bench" className="grid gap-4">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-2xl font-medium">On the bench</h2>
          <p className="font-mono text-[11px] text-zinc-400">{shop ? `${shop.palette.length} filaments stocked` : ""}</p>
        </div>
        {!shop && !error && <p className="text-zinc-400">Loading the bench…</p>}
        {shop && shop.models.length === 0 && <p className="text-zinc-400">Nothing is published yet. Check back after William adds models.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {shop?.models.map((model) => (
            <Card key={model.id} className="glass border-0 bg-transparent shadow-none">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-xl text-zinc-50">{model.name}</CardTitle>
                  {model.example && <Badge variant="outline">Example</Badge>}
                </div>
                <CardDescription className="text-zinc-400">{model.blurb}</CardDescription>
              </CardHeader>
              <CardContent>
                <Shape modelId={model.id} />
                <Link href={`/paint?model=${model.id}`} className={cn(buttonVariants(), "mt-4 h-11 px-4")}>
                  Paint this
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="glass rounded-2xl p-5">
        <h2 className="text-xl font-medium">Bring your own mesh</h2>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          STL or 3MF, up to 25 MB and 250,000 triangles. The file stays with this order. It is not added to the public bench.
        </p>
        <label className="mt-4 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-teal-300/40 bg-black/40 px-4 py-6 text-center">
          <span className="text-sm text-zinc-200">{busy ? "Checking the mesh…" : "Drop an STL or 3MF, or click to choose one"}</span>
          <input
            className="sr-only"
            type="file"
            accept=".stl,.3mf,model/stl,application/octet-stream"
            disabled={busy}
            onChange={(event) => onFile(event.target.files?.[0])}
          />
        </label>
        {uploadError && <p className="mt-3 text-sm text-red-300">{uploadError}</p>}
      </section>
    </main>
  );
}

function Shape({ modelId }: { modelId: string }) {
  const star = modelId.includes("star");
  return (
    <div className="mt-2 grid h-28 place-items-center rounded-xl bg-black/50 ring-1 ring-teal-300/20">
      <svg viewBox="0 0 120 80" className="h-20 w-32" aria-hidden="true">
        {star ? (
          <polygon
            points="60,8 70,32 96,32 75,48 83,72 60,58 37,72 45,48 24,32 50,32"
            fill="none"
            stroke="#5eead4"
            strokeWidth="1.4"
          />
        ) : (
          <>
            <ellipse cx="60" cy="40" rx="36" ry="18" fill="none" stroke="#5eead4" strokeWidth="1.4" />
            <ellipse cx="60" cy="40" rx="18" ry="8" fill="none" stroke="#5eead4" strokeWidth="1" opacity="0.6" />
          </>
        )}
      </svg>
    </div>
  );
}
