"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { mixLimits } from "@/lib/limits";
import { meshStats } from "@/lib/mesh";
import { fitsPrinter, isShopPrinterId, paintedToolheads, printerShortName, scaleToFitFactor, shopPrinter, shopPrinters, type ShopPrinterId } from "@/lib/printers";
import { restoreTheme, toggleTheme } from "@/lib/theme";
import { addMix, shadeRamp } from "@/lib/mixes";
import { galleryFor, paletteSwatches } from "@/lib/mixer";
import { mixesForImage, type DecalPose } from "@/lib/decal";
import { ViewCube, type CubeFace } from "./view-cube";
import { buildPainted3mf } from "@/lib/threemf";
import type { Filament, PricingConfig, PrinterMode } from "@/lib/types";
import { brand } from "@/lib/brand";
import { PaintViewport, type PaintTool } from "./viewport";
import JSZip from "jszip";

type Shop = { palette: Filament[]; pricing: PricingConfig };

export function Painter() {
  const params = useSearchParams();
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<PaintViewport | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [palette, setPalette] = useState<Filament[]>([]);
  const [tool, setTool] = useState<PaintTool>("brush");
  const [slot, setSlot] = useState(1);
  const [baseSlot, setBaseSlot] = useState(1);
  const [radius, setRadius] = useState(6);
  const [steps, setSteps] = useState(4);
  const [symmetry, setSymmetry] = useState<"off" | "x" | "y">("off");
  const [outline, setOutline] = useState(false);
  const [mode, setMode] = useState<PrinterMode>("bambu");
  const [printerId, setPrinterId] = useState<ShopPrinterId>("h3c");
  const [fitAsk, setFitAsk] = useState<{ factor: number; tooBig: boolean; colors: number } | null>(null);
  const [theme, setTheme] = useState<"day" | "night">("day");
  const [modelName, setModelName] = useState("Painted model");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [mixSlots, setMixSlots] = useState<number[]>([]);
  const [mixAmounts, setMixAmounts] = useState<Record<number, number>>({});
  const [stats, setStats] = useState({ triangles: 0, colors: 0, canUndo: false, canRedo: false, selected: 0 });
  const [parts, setParts] = useState<{ slot: number; count: number; triangles: number[] }[]>([]);
  const [camera, setCamera] = useState({ theta: 0.6, phi: 1.05 });
  const [decal, setDecal] = useState<(DecalPose & { url: string; pixels: Uint8ClampedArray }) | null>(null);
  const decalDrag = useRef<{ kind: "move" | "handle"; x: number; y: number; decal: NonNullable<typeof decal> } | null>(null);
  const paletteRef = useRef(palette);
  const modeRef = useRef(mode);
  const printerRef = useRef(printerId);
  const toolRef = useRef(tool);
  const slotRef = useRef(slot);
  const baseRef = useRef(baseSlot);
  const radiusRef = useRef(radius);
  const stepsRef = useRef(steps);
  const symmetryRef = useRef(symmetry);
  const outlineRef = useRef(outline);
  const modelRef = useRef({ name: "Painted model", source: "upload" as "catalog" | "upload", catalogId: "" });
  paletteRef.current = palette;
  modeRef.current = mode;
  printerRef.current = printerId;

  useEffect(() => {
    toolRef.current = tool;
    slotRef.current = slot;
    baseRef.current = baseSlot;
    radiusRef.current = radius;
    stepsRef.current = steps;
    symmetryRef.current = symmetry;
    outlineRef.current = outline;
  }, [tool, slot, baseSlot, radius, steps, symmetry, outline]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const view = new PaintViewport(canvas, {
      getTool: () => toolRef.current,
      getSlot: () => slotRef.current,
      getBaseSlot: () => baseRef.current,
      getRadius: () => radiusRef.current,
      getSteps: () => stepsRef.current,
      getSymmetry: () => symmetryRef.current,
      getOutline: () => outlineRef.current,
      ensureRamp: (base, shade, count) => {
        const result = shadeRamp(paletteRef.current, base, shade, count, modeRef.current, printerRef.current);
        if ("error" in result) {
          setError(result.error);
          return null;
        }
        paletteRef.current = result.palette;
        setPalette(result.palette);
        view.setPalette(result.palette);
        return result.slots;
      },
      onChange: setStats,
      onCamera: (theta, phi) => setCamera({ theta, phi }),
    });
    viewRef.current = view;
    const onResize = () => view.resize();
    window.addEventListener("resize", onResize);
    let cancel = false;
    (async () => {
      try {
        const shopRes = await fetch("/api/shop");
        const shopJson = (await shopRes.json()) as Shop & { error?: string; models?: { id: string; name: string; url: string; filename: string }[] };
        if (!shopRes.ok) throw new Error(shopJson.error || "The shop palette didn't load.");
        if (cancel) return;
        setShop(shopJson);
        const savedPrinter = localStorage.getItem("stlwkr-printer");
        const initialPrinter = isShopPrinterId(savedPrinter) ? savedPrinter : shopJson.pricing.printerId || "h3c";
        setPrinterId(initialPrinter);
        printerRef.current = initialPrinter;
        restoreTheme();
        setTheme(document.documentElement.dataset.theme === "night" ? "night" : "day");
        const modelId = params.get("model");
        const uploadId = params.get("upload");
        let buffer: ArrayBuffer;
        let kind: "stl" | "3mf" = "stl";
        if (modelId) {
          const model = shopJson.models?.find((item) => item.id === modelId);
          if (!model) throw new Error("That page is not in the book.");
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
        } else throw new Error("Pick a catalog model or upload a file first.");
        const imported = await view.load(buffer, kind, shopJson.palette);
        const nextPalette = imported ?? shopJson.palette;
        paletteRef.current = nextPalette;
        setPalette(nextPalette);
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

  function commitPalette(next: Filament[]) {
    paletteRef.current = next;
    setPalette(next);
    viewRef.current?.setPalette(next);
  }

  function createMix(components: number[], percents: number[]) {
    const result = addMix(palette, components, percents, mode, printerId);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setError("");
    commitPalette(result.palette);
    setSlot(result.slot);
  }

  async function quote(scale: boolean, confirmed = false) {
    const view = viewRef.current;
    if (!view || !shop) return;
    const printer = shopPrinter(printerRef.current);
    const snap = view.snapshot();
    const size = meshStats(snap.verts, snap.tris).sizeMm;
    const factor = scaleToFitFactor(size, printer);
    const colors = paintedToolheads(snap.paint, paletteRef.current);
    const tooBig = !fitsPrinter(size, printer);
    if (!scale && !confirmed && (tooBig || colors > printer.maxPhysical)) {
      setFitAsk({ factor, tooBig, colors });
      return;
    }
    setFitAsk(null);
    setBusy(true);
    setError("");
    try {
      const bytes = await buildPainted3mf({
        name: modelRef.current.name,
        verts: snap.verts,
        tris: snap.tris,
        paint: snap.paint,
        filaments: paletteRef.current,
        bed: { x: printer.bedX, y: printer.bedY, z: printer.bedZ },
        mode,
        printer: printer.id,
        scale: scale ? factor : 1,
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
          printerId: printer.id,
          exportMode: mode,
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

  async function downloadSwatches() {
    setBusy(true);
    setError("");
    try {
      const recipes = paletteSwatches();
      const bases: Filament[] = [
        { name: "Key", hex: "#000000", line: "PLA Palette" },
        { name: "Cyan", hex: "#0090DA", line: "PLA Palette" },
        { name: "Magenta", hex: "#E24585", line: "PLA Palette" },
        { name: "Yellow", hex: "#FCE300", line: "PLA Palette" },
        { name: "White", hex: "#FFFFFF", line: "PLA Palette" },
      ];
      const zip = new JSZip();
      const batches = Math.ceil(recipes.length / 60) || 1;
      for (let batch = 0; batch < batches; batch++) {
        const slice = recipes.slice(batch * 60, batch * 60 + 60);
        const paletteForFile = bases.slice();
        const slotOf = new Map<number, number>();
        slice.forEach((recipe) => {
          const components = recipe.hexes.map((hex) => bases.findIndex((base) => base.hex === hex) + 1);
          const added = addMix(paletteForFile, components, recipe.percents, "bambu");
          if ("error" in added) return;
          paletteForFile.splice(0, paletteForFile.length, ...added.palette);
          slotOf.set(recipe.number, added.slot);
        });
        const tile = 8;
        const gap = 2;
        const columns = 10;
        const positions: number[] = [];
        const indices: number[] = [];
        const paint: number[] = [];
        slice.forEach((recipe, index) => {
          const column = index % columns;
          const row = Math.floor(index / columns);
          const x0 = column * (tile + gap);
          const y0 = row * (tile + gap);
          const z = 1.2;
          const base = positions.length / 3;
          positions.push(x0, y0, 0, x0 + tile, y0, 0, x0 + tile, y0 + tile, 0, x0, y0 + tile, 0, x0, y0, z, x0 + tile, y0, z, x0 + tile, y0 + tile, z, x0, y0 + tile, z);
          const faces = [
            [4, 5, 6],
            [4, 6, 7],
            [0, 3, 2],
            [0, 2, 1],
            [0, 1, 5],
            [0, 5, 4],
            [1, 2, 6],
            [1, 6, 5],
            [2, 3, 7],
            [2, 7, 6],
            [3, 0, 4],
            [3, 4, 7],
          ];
          for (const face of faces) {
            indices.push(base + face[0], base + face[1], base + face[2]);
            paint.push(slotOf.get(recipe.number) ?? 1);
          }
        });
        const bytes = await buildPainted3mf({
          name: `${brand.name} swatches ${batch + 1}`,
          verts: Float32Array.from(positions),
          tris: Uint32Array.from(indices),
          paint: Uint8Array.from(paint),
          filaments: paletteForFile,
          bed: { x: 256, y: 256, z: 256 },
          mode: "bambu",
        });
        zip.file(`swatches-${batch + 1}.3mf`, bytes);
      }
      zip.file(
        "swatch-key.csv",
        ["number,color,recipe", ...recipes.map((recipe) => `${recipe.number},${recipe.color},"${recipe.hexes.map((hex, index) => hex + " " + recipe.percents[index] + "%").join(" + ")}"`)].join("\n"),
      );
      const blob = await zip.generateAsync({ type: "blob" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "live-color-swatch-tiles.zip";
      link.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The swatch tiles didn't build.");
    }
    setBusy(false);
  }

  function placeDecal(pixels: Uint8ClampedArray, width: number, height: number, url: string) {
    const rect = canvasRef.current?.getBoundingClientRect();
    setDecal({
      pixels,
      width,
      height,
      url,
      cx: (rect?.width ?? 800) / 2,
      cy: (rect?.height ?? 600) / 2,
      scale: Math.min(rect?.width ?? 800, rect?.height ?? 600) * 0.4 / Math.max(width, height),
      rot: 0,
    });
  }

  async function projectImage(file: File | undefined) {
    if (!file) return;
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const width = Math.min(480, bitmap.width);
    const height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(bitmap, 0, 0, width, height);
    placeDecal(context.getImageData(0, 0, width, height).data, width, height, canvas.toDataURL());
  }

  function samplePhoto() {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 100;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#2D6FB6";
    context.fillRect(0, 0, 160, 100);
    context.fillStyle = "#C12E1F";
    context.fillRect(0, 0, 40, 100);
    placeDecal(context.getImageData(0, 0, 160, 100).data, 160, 100, canvas.toDataURL());
  }

  function turnIntoColors() {
    const view = viewRef.current;
    if (!view || !decal) return;
    const samples = view.sampleDecal(decal.pixels, decal);
    const next = mixesForImage(samples, paletteRef.current, modeRef.current);
    const added = next.length - paletteRef.current.length;
    commitPalette(next);
    const painted = view.applyDecal(decal.pixels, decal);
    setError(
      painted
        ? `Colored ${painted.toLocaleString()} triangles${added ? ` and added ${added} mix${added === 1 ? "" : "es"} from the picture` : ""}.`
        : "Drag the picture over the model, then turn it into colors.",
    );
  }

  function moveDecal(event: React.PointerEvent<HTMLElement>, kind: "move" | "handle") {
    if (!decal) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    decalDrag.current = { kind, x: event.clientX, y: event.clientY, decal: { ...decal } };
  }

  function dragDecal(event: React.PointerEvent<HTMLElement>) {
    const start = decalDrag.current;
    if (!start) return;
    if (start.kind === "move") {
      setDecal({ ...start.decal, cx: start.decal.cx + event.clientX - start.x, cy: start.decal.cy + event.clientY - start.y });
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = (rect?.left ?? 0) + start.decal.cx;
    const cy = (rect?.top ?? 0) + start.decal.cy;
    const angle0 = Math.atan2(start.y - cy, start.x - cx);
    const angle1 = Math.atan2(event.clientY - cy, event.clientX - cx);
    const reach0 = Math.hypot(start.x - cx, start.y - cy) || 1;
    const reach1 = Math.hypot(event.clientX - cx, event.clientY - cy);
    setDecal({
      ...start.decal,
      rot: start.decal.rot + angle1 - angle0,
      scale: Math.max(0.05, start.decal.scale * (reach1 / reach0)),
    });
  }

  const limits = mixLimits(mode, printerId);
  const chosen = shopPrinter(printerId);
  const physical = palette.map((filament, index) => ({ filament, slot: index + 1 })).filter((item) => !item.filament.mixed);
  const gallery = galleryFor(
    physical.map((item) => ({ slot: item.slot, hex: item.filament.hex })),
    mode,
  ).slice(0, 24);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-background text-foreground">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" data-testid="paint-canvas" />
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-2 p-3">
        <Link href="/" className="glass pointer-events-auto rounded-full px-3 py-2 font-mono text-xs tracking-[0.16em]">
          {brand.name}
          <span className="ml-2 text-[10px] text-muted-foreground">{brand.byline}</span>
        </Link>
        <button
          type="button"
          className="glass pointer-events-auto rounded-full px-3 py-2 font-mono text-[10px] tracking-[0.14em]"
          onClick={() => setTheme(toggleTheme())}
        >
          {theme === "night" ? "Day" : "Night"}
        </button>
        <div className="glass pointer-events-auto hidden min-w-0 rounded-full px-3 py-2 text-sm sm:block">
          <span className="truncate">{modelName}</span>
          <span className="ml-2 font-mono text-[10px] tracking-[0.14em] text-primary">PAGE</span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <p className="glass hidden rounded-full px-3 py-2 font-mono text-xs text-foreground/80 lg:block">
            {ready ? `${stats.triangles.toLocaleString()} tris · ${stats.colors} colors` : "Loading model"}
          </p>
          <Button className="glow pointer-events-auto h-11 px-4" disabled={!ready || busy} onClick={() => quote(false)} data-testid="quote-button">
            {busy ? "Working…" : "Get it printed"}
          </Button>
        </div>
      </header>

      <aside className="glass absolute top-20 right-3 z-10 hidden max-h-[46dvh] w-56 flex-col gap-2 overflow-auto rounded-2xl p-3 lg:flex">
        <p className="font-mono text-[10px] tracking-[0.18em] text-primary">VIEW</p>
        <div className="grid grid-cols-3 gap-1">
          {(["front", "back", "left", "right", "top"] as const).map((face) => (
            <Button key={face} type="button" variant="outline" className="h-9 capitalize" onClick={() => viewRef.current?.setView(face)}>{face}</Button>
          ))}
        </div>
        <p className="font-mono text-[10px] tracking-[0.18em] text-primary">PRINTER</p>
        {(Object.keys(shopPrinters) as ShopPrinterId[]).map((id) => (
          <Button
            key={id}
            type="button"
            variant={printerId === id ? "default" : "outline"}
            className="h-9"
            onClick={() => {
              setPrinterId(id);
              localStorage.setItem("stlwkr-printer", id);
            }}
          >
            {printerShortName(id)}
          </Button>
        ))}
        <p className="text-[11px] text-muted-foreground">{chosen.blurb}</p>
        <p className="font-mono text-[10px] tracking-[0.18em] text-primary">SLICER</p>
        <Button type="button" variant={mode === "bambu" ? "default" : "outline"} className="h-9" onClick={() => setMode("bambu")}>Bambu Studio</Button>
        <Button type="button" variant={mode === "toolchanger" ? "default" : "outline"} className="h-9" onClick={() => setMode("toolchanger")}>Snapmaker / Full Spectrum</Button>
        <p className="text-[11px] text-muted-foreground">
          {mode === "toolchanger"
            ? "Snapmaker still uses 4 heads, 64 mixes, up to 4 spools each."
            : printerId === "u1"
              ? `${chosen.name}: 4 toolheads, ${limits.maxMixes} mixes, up to 4 spools in one mix. Bed ${chosen.bedX} × ${chosen.bedY} × ${chosen.bedZ} mm.`
              : `${chosen.name}: ${limits.maxPhysical} spools, ${limits.maxMixes} mixes, 2 or 3 spools each. Bed ${chosen.bedX} × ${chosen.bedY} × ${chosen.bedZ} mm.`}
        </p>
        <Button type="button" variant="outline" className="h-9" onClick={downloadSwatches} disabled={busy}>Swatch tiles</Button>
      </aside>

      <aside className="glass absolute top-20 left-3 z-10 flex max-h-[42dvh] w-[min(18rem,calc(100%-1.5rem))] flex-col gap-1 overflow-auto rounded-2xl p-2 sm:max-h-[calc(100%-11rem)]">
        <p className="px-2 pt-1 font-mono text-[10px] tracking-[0.18em] text-primary">FILAMENTS AND MIXES</p>
        {palette.map((filament, index) => (
          <button key={`${filament.name}-${index}`} type="button" onClick={() => setSlot(index + 1)} className={`flex min-h-11 items-center gap-2 rounded-xl px-2 text-left ${slot === index + 1 ? "bg-primary/15 ring-1 ring-primary" : "hover:bg-muted"}`}>
            <span className="size-6 shrink-0 rounded-full border border-white/20" style={{ background: filament.hex }} />
            <span className="min-w-0">
              <span className="block truncate text-sm">{filament.name}</span>
              <span className="block font-mono text-[10px] text-muted-foreground">{filament.mixed ? "Mix" : filament.line}</span>
            </span>
          </button>
        ))}
        <div className="mt-2 rounded-xl border border-border p-2">
          <p className="font-mono text-[10px] tracking-[0.16em] text-primary">NEW MIX</p>
          {physical.map((item) => (
            <label key={item.slot} className="mt-1 flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={mixSlots.includes(item.slot)}
                onChange={(event) => {
                  setMixSlots((current) => {
                    if (!event.target.checked) return current.filter((slotId) => slotId !== item.slot);
                    if (current.length >= limits.maxComponents) return current;
                    return [...current, item.slot];
                  });
                  setMixAmounts((current) => ({ ...current, [item.slot]: current[item.slot] ?? 50 }));
                }}
              />
              <span className="size-3 rounded-full" style={{ background: item.filament.hex }} />
              {item.filament.name}
              {mixSlots.includes(item.slot) && (
                <input className="ml-auto w-14 bg-transparent text-right" type="number" min={1} max={99} value={mixAmounts[item.slot] ?? 50} onChange={(event) => setMixAmounts((current) => ({ ...current, [item.slot]: Number(event.target.value) }))} />
              )}
            </label>
          ))}
          <Button type="button" className="mt-2 h-9 w-full" onClick={() => createMix(mixSlots, mixSlots.map((slotId) => mixAmounts[slotId] ?? 50))}>Add mix</Button>
            <div className="mt-2 grid grid-cols-4 gap-2">
            {gallery.map((mix, index) => (
              <button key={`${index}-${mix.color}-${mix.slots.join("-")}-${mix.percents.join("-")}`} type="button" title={mix.measured ? "Measured" : "Predicted"} className="h-11 rounded-md border border-white/10" style={{ background: mix.color }} onClick={() => createMix(mix.slots, mix.percents)} />
            ))}
          </div>
        </div>
      </aside>

      <div className="glass absolute inset-x-3 bottom-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2 rounded-2xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {([
          ["brush", "Hard"],
          ["soft", "Soft"],
          ["fill", "Fill"],
          ["select", "Select"],
          ["gradient", "Gradient"],
        ] as const).map(([id, label]) => (
          <Button key={id} type="button" variant={tool === id ? "default" : "outline"} className="h-10" onClick={() => setTool(id)}>{label}</Button>
        ))}
        <Button type="button" variant="outline" className="h-10" onClick={() => viewRef.current?.fillAll()} disabled={!ready}>Fill all</Button>
        <Button type="button" variant="outline" className="h-10" disabled={!stats.selected} onClick={() => viewRef.current?.paintSelection()}>Paint inside</Button>
        <label className="flex items-center gap-2 px-1 font-mono text-[11px] text-foreground/80">
          {radius.toFixed(0)}mm
          <input type="range" min={0.8} max={18} step={0.2} value={radius} onChange={(event) => setRadius(Number(event.target.value))} className="w-20 accent-primary" />
        </label>
        <label className="flex items-center gap-2 font-mono text-[11px] text-foreground/80">
          Shade {steps}
          <input type="range" min={2} max={6} step={1} value={steps} onChange={(event) => setSteps(Number(event.target.value))} className="w-16 accent-primary" />
        </label>
        <Button type="button" variant="outline" className="h-10" onClick={() => setBaseSlot(slot)}>Base</Button>
        {(["off", "x", "y"] as const).map((value) => (
          <Button key={value} type="button" variant={symmetry === value ? "default" : "outline"} className="h-10" onClick={() => setSymmetry(value)}>{value === "off" ? "Mirror off" : value === "x" ? "Left/right" : "Front/back"}</Button>
        ))}
        <Button type="button" variant={outline ? "default" : "outline"} className="h-10" onClick={() => setOutline((on) => !on)}>Outline</Button>
        {(Object.keys(shopPrinters) as ShopPrinterId[]).map((id) => (
          <Button
            key={id}
            type="button"
            variant={printerId === id ? "default" : "outline"}
            className="h-10 lg:hidden"
            onClick={() => {
              setPrinterId(id);
              localStorage.setItem("stlwkr-printer", id);
            }}
          >
            {printerShortName(id)}
          </Button>
        ))}
        <Button type="button" variant="outline" className="h-10" onClick={() => setParts(viewRef.current?.parts() ?? [])}>Parts</Button>
        <Button
          type="button"
          variant="outline"
          className="h-10"
          onClick={() => {
            const tiny = (viewRef.current?.parts() ?? []).filter((part) => part.count < 8).length;
            setError(tiny ? `${tiny} tiny color patches may be too small to print cleanly.` : "Print check: no tiny color patches.");
          }}
        >
          Check
        </Button>
        <label className="flex h-10 cursor-pointer items-center rounded-lg border border-border px-3 text-sm">
          Image
          <input className="sr-only" type="file" accept="image/*" onChange={(event) => projectImage(event.target.files?.[0])} />
        </label>
        <Button type="button" variant="outline" className="h-10" onClick={samplePhoto} data-testid="sample-photo">Sample photo</Button>
        <Button type="button" variant="outline" className="h-10" disabled={!stats.canUndo} onClick={() => viewRef.current?.undo()}>Undo</Button>
        <Button type="button" variant="outline" className="h-10" disabled={!stats.canRedo} onClick={() => viewRef.current?.redo()}>Redo</Button>
      </div>
      <ViewCube theta={camera.theta} phi={camera.phi} onSnap={(face: CubeFace) => viewRef.current?.setView(face)} />
      {decal && (
        <>
          <div
            className="absolute z-20 touch-none border border-dashed border-primary bg-cover"
            data-testid="image-decal"
            style={{
              left: decal.cx,
              top: decal.cy,
              width: decal.width,
              height: decal.height,
              transform: `translate(-50%, -50%) rotate(${decal.rot}rad) scale(${decal.scale})`,
              backgroundImage: `url(${decal.url})`,
            }}
            onPointerDown={(event) => moveDecal(event, "move")}
            onPointerMove={dragDecal}
            onPointerUp={() => {
              decalDrag.current = null;
            }}
            onWheel={(event) => {
              event.preventDefault();
              setDecal((current) => (current ? { ...current, scale: Math.max(0.05, current.scale * Math.exp(-event.deltaY * 0.0015)) } : current));
            }}
          >
            <button
              type="button"
              aria-label="Resize and rotate the picture"
              data-testid="decal-handle"
              className="absolute -right-4 -bottom-4 h-11 w-11 rounded-full border border-black bg-primary"
              style={{ transform: `scale(${1 / decal.scale})` }}
              onPointerDown={(event) => moveDecal(event, "handle")}
            />
          </div>
          <div className="absolute top-20 left-1/2 z-30 flex -translate-x-1/2 gap-2">
            <Button type="button" className="h-11" onClick={turnIntoColors} data-testid="apply-decal">Turn into colors</Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => setDecal(null)}>Remove picture</Button>
          </div>
        </>
      )}
      {parts.length > 0 && (
        <div className="glass absolute bottom-24 left-3 z-20 max-h-40 w-56 overflow-auto rounded-2xl p-2 text-xs">
          {parts.map((part, index) => (
            <button key={index} type="button" className="flex w-full items-center gap-2 py-1 text-left" onClick={() => viewRef.current?.paintPart(part.triangles)}>
              <span className="size-3 rounded-full" style={{ background: palette[part.slot - 1]?.hex ?? "#fff" }} />
              {part.count.toLocaleString()} triangles
            </button>
          ))}
        </div>
      )}
      <p className="pointer-events-none absolute bottom-24 left-1/2 z-10 hidden -translate-x-1/2 font-mono text-[11px] text-muted-foreground xl:block">
        Pencil paints. One finger orbits. Pinch zooms. Right-drag orbits. Shift-drag pans.
      </p>
      {fitAsk && (
        <div className="glass absolute top-20 right-3 left-3 z-30 rounded-2xl p-4 text-sm sm:left-auto sm:w-96" data-testid="fit-warning">
          <p>
            {fitAsk.tooBig
              ? `This page is bigger than the ${chosen.name} (${chosen.bedX} × ${chosen.bedY} × ${chosen.bedZ} mm). Scale it to ${Math.round(fitAsk.factor * 100)}% so it fits, or send this size and William can split it.`
              : null}{" "}
            {fitAsk.colors > chosen.maxPhysical
              ? `This coloring uses ${fitAsk.colors} colors. The ${chosen.name} has ${chosen.maxPhysical} toolheads, so the file keeps ${chosen.maxPhysical}. You can still send it.`
              : null}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {fitAsk.tooBig && <Button type="button" className="h-11" onClick={() => quote(true, true)} data-testid="scale-to-fit">Scale to fit</Button>}
            <Button type="button" variant="outline" className="h-11" onClick={() => quote(false, true)} data-testid="keep-size">
              Keep this size
            </Button>
          </div>
        </div>
      )}
      {error && <div className="glass absolute top-20 right-3 left-3 z-30 rounded-2xl p-4 text-sm sm:left-auto sm:w-96"><p>{error}</p><button type="button" className="mt-2 text-primary" onClick={() => setError("")}>Dismiss</button></div>}
    </div>
  );
}
