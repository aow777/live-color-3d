"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/pricing";
import type { Draft } from "@/lib/types";

export function QuoteView({ id }: { id: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/drafts/${id}`)
      .then(async (response) => {
        const data = (await response.json()) as Draft & { error?: string };
        if (!response.ok) throw new Error(data.error || "That quote is gone.");
        setDraft(data);
      })
      .catch((err: Error) => setError(err.message));
  }, [id]);

  if (error) return <main className="mx-auto max-w-3xl px-4 py-16 text-red-300">{error}</main>;
  if (!draft) return <main className="mx-auto max-w-3xl px-4 py-16 text-zinc-400">Pricing the painted file…</main>;
  const quote = draft.quote;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10">
      <p className="font-mono text-xs tracking-[0.2em] text-teal-200/80">GET IT PRINTED · ESTIMATE, NOT A SLICER</p>
      <h1 className="text-3xl font-medium">{draft.modelName}</h1>
      <p className="text-zinc-400">This is the physical copy of the page you colored.</p>
      <p className="text-zinc-300">
        About {quote.grams.toFixed(1)} g of PLA, {quote.colors} color{quote.colors === 1 ? "" : "s"},{" "}
        {quote.sizeMm.x.toFixed(0)} × {quote.sizeMm.y.toFixed(0)} × {quote.sizeMm.z.toFixed(0)} mm.{" "}
        {quote.triangles.toLocaleString()} triangles.
      </p>
      {quote.placeholderRates && (
        <p className="glass rounded-2xl px-4 py-3 text-sm text-amber-100">
          Every dollar amount below is a placeholder. William has to replace these rates before this shop takes real orders.
        </p>
      )}
      {!quote.fitsBed && (
        <p className="glass rounded-2xl px-4 py-3 text-sm text-amber-100">
          This mesh is larger than the {quote.bed.printer} bed ({quote.bed.x} × {quote.bed.y} × {quote.bed.z} mm
          {quote.bed.placeholder ? ", and that bed size is still a placeholder" : ""}). You can still order it. William may scale it or split it.
        </p>
      )}
      <ul className="glass divide-y divide-white/10 rounded-2xl">
        {quote.lines.map((line) => (
          <li key={line.label} className="flex items-start justify-between gap-4 px-4 py-3">
            <span>
              <span className="block">{line.label}</span>
              {line.note && <span className="text-xs text-zinc-400">{line.note}</span>}
            </span>
            <span className="font-mono">{formatMoney(line.cents)}</span>
          </li>
        ))}
        <li className="flex items-center justify-between px-4 py-4 text-lg">
          <span>Total</span>
          <span className="font-mono text-teal-200">{formatMoney(quote.totalCents)}</span>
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
