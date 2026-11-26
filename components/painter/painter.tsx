"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { buildPainted3mf } from "@/lib/threemf";
import type { Filament, PricingConfig } from "@/lib/types";
import { PaintViewport } from "./viewport";

type Shop = { palette: Filament[]; pricing: PricingConfig };

export function Painter() {
  const params = useSearchParams();
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<PaintViewport | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [tool, setTool] = useState<"brush" | "fill">("brush");
  const [slot, setSlot] = useState(1);
  const [radius, setRadius] = useState(4);
  const [modelName, setModelName] = useState("Painted model");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState({ triangles: 0, colors: 0, canUndo: false, canRedo: false });
  const toolRef = useRef(tool);
  const slotRef = useRef(slot);
  const radiusRef = useRef(radius);
  const modelRef = useRef({ name: "Painted model", source: "upload" as "catalog" | "upload", catalogId: "" });

  useEffect(() => {
    toolRef.current = tool;
    slotRef.current = slot;
    radiusRef.current = radius;
  }, [tool, slot, radius]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const view = new PaintViewport(canvas, {
      getTool: () => toolRef.current,
      getSlot: () => slotRef.current,
      getRadius: () => radiusRef.current,
      onChange: setStats,
    });
    viewRef.current = view;
    const onResize = () => view.resize();
    window.addEventListener("resize", onResize);
    let cancel = false;
    (async () => {
      try {
        const shopRes = await fetch("/api/shop");
        const shopJson = (await shopRes.json()) as Shop & { error?: string };
        if (!shopRes.ok) throw new Error(shopJson.error || "The shop palette didn't load.");
        if (cancel) return;
        setShop(shopJson);
        const modelId = params.get("model");
        const uploadId = params.get("upload");
        let buffer: ArrayBuffer;
        let kind: "stl" | "3mf" = "stl";
        if (modelId) {
          const model = (
            shopJson as Shop & { models?: { id: string; name: string; url: string; filename: string }[] }
          ).models?.find((item) => item.id === modelId);
          if (!model) throw new Error("That catalog model is not on the bench.");
          modelRef.current = { name: model.name, source: "catalog", catalogId: model.id };
          setModelName(model.name);
          const file = await fetch(model.url);
          if (!file.ok) throw new Error("The catalog file didn't download.");
          buffer = await file.arrayBuffer();
          kind = model.filename.toLowerCase().endsWith(".3mf") ? "3mf" : "stl";
        } else if (uploadId) {
          const file = await fetch(`/api/uploads?id=${encodeURIComponent(uploadId)}`);
          if (!file.ok) throw new Error("That upload expired or was not found.");
          buffer = await file.arrayBuffer();
          kind = (file.headers.get("content-type") || "").includes("3mf") ? "3mf" : "stl";
          modelRef.current = { name: "Your model", source: "upload", catalogId: "" };
          setModelName("Your model");
        } else {
          throw new Error("Pick a catalog model or upload a file first.");
        }
        await view.load(buffer, kind, shopJson.palette);
        if (!cancel) setReady(true);
      } catch (err) {
        if (!cancel) setError(err instanceof Error ? err.message : "The model didn't open.");
      }
    })();
    return () => {
      cancel = true;
      window.removeEventListener("resize", onResize);
      view.dispose();
    };
  }, [params]);

  async function quote() {
    const view = viewRef.current;
    if (!view || !shop) return;
    setBusy(true);
    setError("");
    try {
      const snap = view.snapshot();
      const bytes = await buildPainted3mf({
        name: modelRef.current.name,
        verts: snap.verts,
        tris: snap.tris,
        paint: snap.paint,
        filaments: shop.palette,
        bed: { x: shop.pricing.bedX, y: shop.pricing.bedY, z: shop.pricing.bedZ },
      });
      const form = new FormData();
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      form.set("file", new Blob([copy]), "painted.3mf");
      form.set(
        "meta",
        JSON.stringify({
          modelName: modelRef.current.name,
          source: modelRef.current.source,
          catalogId: modelRef.current.catalogId || undefined,
        }),
      );
      const response = await fetch("/api/drafts", { method: "POST", body: form });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id) throw new Error(data.error || "The quote didn't save.");
      router.push(`/quote/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The quote didn't save.");
      setBusy(false);
    }
  }

  const palette = shop?.palette ?? [];

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-black text-zinc-100">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" data-testid="paint-canvas" />
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-2 p-3">
        <Link href="/" className="glass pointer-events-auto rounded-full px-3 py-2 font-mono text-xs tracking-[0.22em]">
          STLWKR
        </Link>
        <div className="glass pointer-events-auto min-w-0 rounded-full px-3 py-2 text-sm">
          <span className="truncate">{modelName}</span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <p className="glass hidden rounded-full px-3 py-2 font-mono text-xs text-zinc-300 sm:block">
            {ready ? `${stats.triangles.toLocaleString()} tris · ${stats.colors} color${stats.colors === 1 ? "" : "s"}` : "Loading model"}
          </p>
          <Button className="glow pointer-events-auto h-11 px-4" disabled={!ready || busy} onClick={quote} data-testid="quote-button">
            {busy ? "Pricing…" : "Quote this print"}
          </Button>
        </div>
      </header>

      <aside className="glass absolute top-20 left-3 z-10 flex max-h-[40dvh] w-[min(16rem,calc(100%-1.5rem))] flex-col gap-1 overflow-auto rounded-2xl p-2 sm:max-h-[calc(100%-9rem)]">
        <p className="px-2 pt-1 font-mono text-[10px] tracking-[0.18em] text-teal-200/80">STOCKED PLA</p>
        {palette.map((filament, index) => (
          <button
            key={`${filament.hex}-${filament.name}`}
            type="button"
            onClick={() => setSlot(index + 1)}
            className={`flex min-h-11 items-center gap-2 rounded-xl px-2 text-left ${slot === index + 1 ? "bg-teal-300/15 ring-1 ring-teal-300/60" : "hover:bg-white/5"}`}
          >
            <span className="size-6 shrink-0 rounded-full border border-white/20" style={{ background: filament.hex }} />
            <span className="min-w-0">
              <span className="block truncate text-sm">{filament.name}</span>
              <span className="block font-mono text-[10px] text-zinc-400">{filament.line}</span>
            </span>
          </button>
        ))}
      </aside>

      <div className="glass absolute inset-x-3 bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl p-2 sm:inset-x-auto sm:right-3 sm:bottom-3 sm:left-auto">
        <div className="flex gap-1">
          <Button type="button" variant={tool === "brush" ? "default" : "outline"} className="h-11" onClick={() => setTool("brush")}>
            Brush
          </Button>
          <Button type="button" variant={tool === "fill" ? "default" : "outline"} className="h-11" onClick={() => setTool("fill")}>
            Fill
          </Button>
          <Button type="button" variant="outline" className="h-11" onClick={() => viewRef.current?.fillAll()} disabled={!ready}>
            Fill all
          </Button>
        </div>
        <label className="flex min-w-40 flex-1 items-center gap-2 px-2 font-mono text-xs text-zinc-300">
          {radius.toFixed(1)} mm
          <input
            type="range"
            min={0.8}
            max={18}
            step={0.2}
            value={radius}
            onChange={(event) => setRadius(Number(event.target.value))}
            className="w-full accent-teal-300"
          />
        </label>
        <Button type="button" variant="outline" className="h-11" disabled={!stats.canUndo} onClick={() => viewRef.current?.undo()}>
          Undo
        </Button>
        <Button type="button" variant="outline" className="h-11" disabled={!stats.canRedo} onClick={() => viewRef.current?.redo()}>
          Redo
        </Button>
      </div>

      <p className="pointer-events-none absolute bottom-24 left-1/2 z-10 hidden -translate-x-1/2 font-mono text-[11px] text-zinc-400 sm:block">
        Pencil or left-click paints. One finger or right-drag orbits. Scroll zooms. Shift-drag pans.
      </p>
      {error && (
        <div className="glass absolute top-20 right-3 left-3 z-20 rounded-2xl border-red-400/40 p-4 text-sm sm:left-auto sm:w-96">
          <p>{error}</p>
          <Link href="/" className="mt-2 inline-block text-teal-200">
            Back to the bench
          </Link>
        </div>
      )}
    </div>
  );
}
