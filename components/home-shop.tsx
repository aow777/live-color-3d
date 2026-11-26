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
          <p className="font-mono text-xs tracking-[0.22em] text-teal-200/80">{brand.name.toUpperCase()} · {brand.byline.toUpperCase()}</p>
          <h1 className="mt-3 max-w-xl text-4xl leading-tight font-medium tracking-tight sm:text-5xl">
            Color a page. Get that coloring printed.
          </h1>
          <p className="mt-4 max-w-xl text-zinc-300">
            This is a coloring book you can hold. Open a page, color the model with the filaments on William Steele’s
            rack in Willacoochee, then order a real 3D print of what you just made. He prints it on the H3C and ships it.
          </p>
        </div>
        <ol className="glass grid gap-3 rounded-2xl p-4 font-mono text-xs tracking-wide text-zinc-300">
          <li>01 · Open a page, or bring your own blank model</li>
          <li>02 · Color it with a pencil or a finger</li>
          <li>03 · Get it printed and shipped</li>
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

      <section id="pages" className="grid gap-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-medium">Pages to color</h2>
            <p className="text-sm text-zinc-400">Each model is a page. Color it, then get a physical copy.</p>
          </div>
          <p className="font-mono text-[11px] text-zinc-400">{shop ? `${shop.palette.length} crayons on the rack` : ""}</p>
        </div>
        {!shop && !error && <p className="text-zinc-400">Opening the book…</p>}
        {shop && shop.models.length === 0 && <p className="text-zinc-400">No pages yet. William adds models from the shop desk.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {shop?.models.map((model) => (
            <Card key={model.id} className="glass border-0 bg-transparent shadow-none">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-xl text-zinc-50">{model.name}</CardTitle>
                  <Badge variant="outline">Page</Badge>
                  {model.example && <Badge variant="outline">Example</Badge>}
                </div>
                <CardDescription className="text-zinc-400">{model.blurb}</CardDescription>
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
        <h2 className="text-xl font-medium">A blank page of your own</h2>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Upload an STL or 3MF, up to 25 MB and 250,000 triangles. It becomes a page only you color. It is not added to the book.
        </p>
        <label className="mt-4 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-teal-300/40 bg-black/40 px-4 py-6 text-center">
          <span className="text-sm text-zinc-200">{busy ? "Checking the page…" : "Drop an STL or 3MF, or tap to choose one"}</span>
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
