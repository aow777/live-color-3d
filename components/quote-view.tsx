"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/pricing";
import { shopPrinter, shopPrinters, type ShopPrinterId } from "@/lib/printers";
import type { Draft } from "@/lib/types";

export function QuoteView({ id }: { id: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function retarget(printerId: ShopPrinterId) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/drafts/${id}/printer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ printerId }),
      });
      const data = (await response.json()) as Draft & { error?: string };
      if (!response.ok) throw new Error(data.error || "The printer didn't change.");
      setDraft(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The printer didn't change.");
    }
    setBusy(false);
  }

  async function scale() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/drafts/${id}/scale`, { method: "POST" });
      const data = (await response.json()) as Draft & { error?: string };
      if (!response.ok) throw new Error(data.error || "The model didn't scale.");
      setDraft(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The model didn't scale.");
    }
    setBusy(false);
  }

  useEffect(() => {
    fetch(`/api/drafts/${id}`)
      .then(async (response) => {
        const data = (await response.json()) as Draft & { error?: string };
        if (!response.ok) throw new Error(data.error || "That quote is gone.");
        setDraft(data);
      })
      .catch((err: Error) => setError(err.message));
  }, [id]);

  if (error) return <main className="mx-auto max-w-3xl px-4 py-16 text-destructive">{error}</main>;
  if (!draft) return <main className="mx-auto max-w-3xl px-4 py-16 text-muted-foreground">Pricing the painted file…</main>;
  const quote = draft.quote;
  const machine = shopPrinter(quote.printerId);
  const toolheads = quote.filaments.filter((filament) => !filament.mixed).length;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10">
      <p className="font-heading text-sm text-primary">Get it printed · a friendly estimate, not a slicer</p>
      <h1 className="font-heading text-3xl">{draft.modelName}</h1>
      <p className="text-muted-foreground">This is the real print of the page you colored, on the {quote.bed.printer}.</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(shopPrinters) as ShopPrinterId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={cn(buttonVariants({ variant: quote.printerId === id ? "default" : "outline" }), "h-11 px-4")}
            onClick={() => retarget(id)}
          >
            {shopPrinters[id].name.replace("Bambu Lab ", "").replace("Snapmaker ", "")}
          </button>
        ))}
      </div>
      <p className="text-foreground/80">
        About {quote.grams.toFixed(1)} g of PLA, {quote.colors} color{quote.colors === 1 ? "" : "s"},{" "}
        {quote.sizeMm.x.toFixed(0)} × {quote.sizeMm.y.toFixed(0)} × {quote.sizeMm.z.toFixed(0)} mm.{" "}
        {quote.triangles.toLocaleString()} triangles.
      </p>
      {quote.placeholderRates && (
        <p className="glass rounded-2xl px-4 py-3 text-sm note">
          Every dollar amount below is a placeholder. William has to replace these rates before this shop takes real orders.
        </p>
      )}
      {toolheads > machine.maxPhysical && (
        <p className="glass rounded-2xl px-4 py-3 text-sm">
          This coloring uses {toolheads} colors. The {machine.name} has {machine.maxPhysical} toolheads, so the file keeps {machine.maxPhysical}. You can still order it.
        </p>
      )}
      {!quote.fitsBed && (
        <div className="glass rounded-2xl px-4 py-3 text-sm">
          <p>
            This page is larger than the {quote.bed.printer} ({quote.bed.x} × {quote.bed.y} × {quote.bed.z} mm). Scale it to {Math.round((quote.scaleToFit || 1) * 100)}% so it fits, or keep this size and William can split it. Nothing is dropped.
          </p>
          <button type="button" className={cn(buttonVariants(), "mt-3 h-11 px-4")} onClick={scale} data-testid="quote-scale">
            Scale to fit
          </button>
        </div>
      )}
      <ul className="glass divide-y divide-border rounded-2xl">
        {quote.lines.map((line) => (
          <li key={line.label} className="flex items-start justify-between gap-4 px-4 py-3">
            <span>
              <span className="block">{line.label}</span>
              {line.note && <span className="text-xs text-muted-foreground">{line.note}</span>}
            </span>
            <span className="font-mono">{formatMoney(line.cents)}</span>
          </li>
        ))}
        <li className="flex items-center justify-between px-4 py-4 text-lg">
          <span>Total</span>
          <span className="font-mono text-primary">{formatMoney(quote.totalCents)}</span>
        </li>
      </ul>
      <div className="flex flex-wrap gap-2">
        {quote.filaments.map((filament) => (
          <Badge key={filament.hex + filament.name} variant="outline" className="h-7 gap-2 px-2">
            <span className="size-3 rounded-full" style={{ background: filament.hex }} />
            {filament.name}
          </Badge>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href={`/checkout/${draft.id}`} className={cn(buttonVariants(), "glow h-11 px-5")}>
          Get it printed
        </Link>
        <Link href="/" className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}>
          Back to the book
        </Link>
      </div>
    </main>
  );
}
