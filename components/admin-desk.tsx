"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/pricing";
import { shopPrinters, type ShopPrinterId } from "@/lib/printers";
import type { CatalogModel, Filament, Order, PricingConfig } from "@/lib/types";

type Tab = "orders" | "catalog" | "filaments" | "prices";

export function AdminDesk() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("orders");

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Sign-in failed.");
      return;
    }
    setAuthed(true);
  }

  useEffect(() => {
    fetch("/api/admin/orders").then((response) => setAuthed(response.ok));
  }, []);

  if (authed === null) return <main className="px-4 py-16 text-muted-foreground">Checking the shop desk…</main>;
  if (!authed) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-16">
        <h1 className="text-3xl font-medium">Shop desk</h1>
        <p className="text-sm text-muted-foreground">William’s password. Set ADMIN_PASSWORD in the server environment. It is never stored in the page.</p>
        <form className="glass grid gap-3 rounded-2xl p-5" onSubmit={login}>
          <Label htmlFor="password">Password</Label>
          <Input id="password" className="h-11" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button type="submit" className={cn(buttonVariants(), "h-11 px-4")}>Open the desk</button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-medium">Shop desk</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          {(["orders", "catalog", "filaments", "prices"] as Tab[]).map((item) => (
            <Button key={item} variant={tab === item ? "default" : "outline"} className="h-10 capitalize" onClick={() => setTab(item)}>
              {item}
            </Button>
          ))}
          <Button
            variant="ghost"
            className="h-10"
            onClick={async () => {
              await fetch("/api/admin/login", { method: "DELETE" });
              setAuthed(false);
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
      {tab === "orders" && <Orders />}
      {tab === "catalog" && <Catalog />}
      {tab === "filaments" && <PaletteEditor />}
      {tab === "prices" && <Prices />}
    </main>
  );
}

function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");
  const [tracking, setTracking] = useState<Record<string, string>>({});

  async function load() {
    const response = await fetch("/api/admin/orders");
    const data = (await response.json()) as { orders?: Order[]; error?: string };
    if (!response.ok) {
      setError(data.error || "Orders didn't load.");
      return;
    }
    setOrders(data.orders ?? []);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function update(order: Order, status: string) {
    setError("");
    const response = await fetch(`/api/admin/orders/${order.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, tracking: tracking[order.id] ?? order.tracking ?? "" }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) setError(data.error || "The status didn't save.");
    await load();
  }

  return (
    <div className="grid gap-3">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {orders.length === 0 && <p className="text-muted-foreground">No orders yet.</p>}
      {orders.map((order) => (
        <article key={order.id} className="glass grid gap-3 rounded-2xl p-4 md:grid-cols-[1.4fr_1fr]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-sm">{order.id}</p>
              <Badge variant="outline">{order.status}</Badge>
              {order.payment.provider === "sandbox" && <Badge variant="outline">sandbox</Badge>}
            </div>
            <p className="mt-1">{order.modelName}</p>
            <p className="text-sm text-muted-foreground">
              {order.customer.name} · {order.customer.email} · {order.customer.city}, {order.customer.region}
            </p>
            <p className="mt-1 font-mono text-primary">{formatMoney(order.quote.totalCents)}</p>
            <p className="text-xs text-foreground0">
              Webhook {order.webhook?.ok ? "delivered" : order.webhook?.error || "not sent"} · Email {order.email?.ok ? "sent" : order.email?.error || "not sent"}
            </p>
            {order.customer.notes && <p className="mt-2 text-sm text-foreground/80">Note: {order.customer.notes}</p>}
          </div>
          <div className="grid content-start gap-2">
            <a className="text-sm text-primary" href={`/api/orders/${order.id}/file`}>
              Download 3MF
            </a>
            <Label htmlFor={`track-${order.id}`}>Tracking</Label>
            <Input
              id={`track-${order.id}`}
              className="h-11"
              value={tracking[order.id] ?? order.tracking ?? ""}
              onChange={(event) => setTracking((current) => ({ ...current, [order.id]: event.target.value }))}
            />
            <div className="flex flex-wrap gap-2">
              {["paid", "printing", "shipped", "cancelled"].map((status) => (
                <Button key={status} variant="outline" className="h-10 capitalize" onClick={() => update(order, status)}>
                  {status}
                </Button>
              ))}
            </div>
            <Button
              variant="ghost"
              className="h-10 justify-start px-0"
              onClick={async () => {
                await fetch(`/api/admin/orders/${order.id}`, {
                  method: "PATCH",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ resend: true }),
                });
                await load();
              }}
            >
              Resend to the print bot
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}

function Catalog() {
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/admin/catalog");
    const data = (await response.json()) as { models?: CatalogModel[]; error?: string };
    if (!response.ok) setError(data.error || "Catalog didn't load.");
    else setModels(data.models ?? []);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function add(file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    form.set("name", name || file.name.replace(/\.stl$/i, ""));
    form.set("blurb", blurb);
    const response = await fetch("/api/admin/catalog", { method: "POST", body: form });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) setError(data.error || "The model wasn't added.");
    setName("");
    setBlurb("");
    await load();
  }

  return (
    <div className="grid gap-4">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <form className="glass grid gap-3 rounded-2xl p-4 md:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
        <div className="grid gap-2">
          <Label htmlFor="model-name">Name</Label>
          <Input id="model-name" className="h-11" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="model-blurb">Description</Label>
          <Input id="model-blurb" className="h-11" value={blurb} onChange={(event) => setBlurb(event.target.value)} />
        </div>
        <label className="text-sm text-primary md:col-span-2">
          Add an STL
          <input className="sr-only" type="file" accept=".stl" onChange={(event) => add(event.target.files?.[0])} />
        </label>
      </form>
      {models.map((model) => (
        <article key={model.id} className="glass flex flex-wrap items-center gap-3 rounded-2xl p-4">
          <div className="min-w-0 flex-1">
            <p>{model.name}</p>
            <p className="text-sm text-muted-foreground">{model.blurb}</p>
          </div>
          {model.example && <Badge variant="outline">Example</Badge>}
          <Button
            variant="outline"
            className="h-10"
            onClick={async () => {
              await fetch("/api/admin/catalog", {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ id: model.id, published: !model.published }),
              });
              await load();
            }}
          >
            {model.published ? "Unpublish" : "Publish"}
          </Button>
          <Button
            variant="ghost"
            className="h-10"
            onClick={async () => {
              await fetch(`/api/admin/catalog?id=${model.id}`, { method: "DELETE" });
              await load();
            }}
          >
            Remove
          </Button>
        </article>
      ))}
    </div>
  );
}

function PaletteEditor() {
  const [palette, setPalette] = useState<Filament[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetch("/api/admin/palette")
        .then((response) => response.json())
        .then((data: { palette?: Filament[] }) => setPalette(data.palette ?? []));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <form
      className="grid gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const response = await fetch("/api/admin/palette", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ palette }),
        });
        const data = (await response.json()) as { palette?: Filament[]; error?: string };
        if (!response.ok) setMessage(data.error || "The rack didn't save.");
        else {
          setPalette(data.palette ?? []);
          setMessage("Rack saved. New paint sessions use this list.");
        }
      }}
    >
      <p className="text-sm text-muted-foreground">These are the only colors a customer can paint with. Defaults are Bambu PLA Basic colors William can edit.</p>
      {palette.map((filament, index) => (
        <div key={index} className="glass grid gap-2 rounded-2xl p-3 sm:grid-cols-[auto_1fr_8rem_1fr_auto] sm:items-center">
          <span className="size-8 rounded-full border border-white/20" style={{ background: filament.hex }} />
          <Input className="h-11" value={filament.name} onChange={(event) => update(index, { name: event.target.value })} />
          <Input className="h-11 font-mono" value={filament.hex} onChange={(event) => update(index, { hex: event.target.value })} />
          <Input className="h-11" value={filament.line} onChange={(event) => update(index, { line: event.target.value })} />
          <Button type="button" variant="ghost" onClick={() => setPalette(palette.filter((_, item) => item !== index))}>
            Remove
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => setPalette([...palette, { name: "New PLA", hex: "#FFFFFF", line: "PLA Basic" }])}
        >
          Add filament
        </Button>
        <button type="submit" className={cn(buttonVariants(), "h-11 px-4")}>
          Save rack
        </button>
      </div>
      {message && <p className="text-sm text-primary">{message}</p>}
    </form>
  );

  function update(index: number, patch: Partial<Filament>) {
    setPalette(palette.map((filament, item) => (item === index ? { ...filament, ...patch } : filament)));
  }
}

function Prices() {
  const [pricing, setPricing] = useState<PricingConfig | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetch("/api/admin/pricing")
        .then((response) => response.json())
        .then((data: { pricing?: PricingConfig }) => setPricing(data.pricing ?? null));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  if (!pricing) return <p className="text-muted-foreground">Loading rates…</p>;

  const fields: { key: keyof PricingConfig; label: string }[] = [
    { key: "baseCents", label: "Base (cents)" },
    { key: "perGramCents", label: "Per gram (cents)" },
    { key: "extraColorCents", label: "Each extra color (cents)" },
    { key: "shippingCents", label: "Shipping (cents)" },
    { key: "wallThicknessMm", label: "Wall thickness mm" },
    { key: "infill", label: "Infill 0–1" },
  ];

  return (
    <form
      className="glass grid gap-3 rounded-2xl p-4 md:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const response = await fetch("/api/admin/pricing", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pricing }),
        });
        const data = (await response.json()) as { pricing?: PricingConfig; error?: string };
        if (!response.ok) setMessage(data.error || "Rates didn't save.");
        else {
          setPricing(data.pricing ?? pricing);
          setMessage("Rates saved.");
        }
      }}
    >
      <div className="grid gap-2 md:col-span-2">
        <Label>Printer</Label>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(shopPrinters) as ShopPrinterId[]).map((id) => (
            <Button key={id} type="button" variant={pricing.printerId === id ? "default" : "outline"} className="h-11" onClick={() => setPricing({ ...pricing, printerId: id })}>
              {shopPrinters[id].name}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          {shopPrinters[pricing.printerId || "h3c"].blurb} Bed {shopPrinters[pricing.printerId || "h3c"].bedX} × {shopPrinters[pricing.printerId || "h3c"].bedY} × {shopPrinters[pricing.printerId || "h3c"].bedZ} mm. This is the default for new colorings. A customer can still pick the other machine before they pay.
        </p>
      </div>
      <p className="text-sm text-muted-foreground md:col-span-2">
        Seeded numbers are placeholders. Change them to what you actually charge, then turn off the placeholder flag.
      </p>
      {fields.map((field) => (
        <div key={field.key} className="grid gap-2">
          <Label htmlFor={field.key}>{field.label}</Label>
          <Input
            id={field.key}
            className="h-11 font-mono"
            type="number"
            step="0.01"
            value={Number(pricing[field.key])}
            onChange={(event) => setPricing({ ...pricing, [field.key]: Number(event.target.value) })}
          />
        </div>
      ))}
      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input
          type="checkbox"
          checked={pricing.placeholder}
          onChange={(event) => setPricing({ ...pricing, placeholder: event.target.checked })}
        />
        Show the placeholder warning to customers
      </label>
      <div className="md:col-span-2">
        <Label htmlFor="notes">Internal note</Label>
        <Textarea id="notes" className="mt-2" readOnly value="Customers see the warning while the box above is checked." />
      </div>
      <button type="submit" className={cn(buttonVariants(), "h-11 px-4 md:col-span-2")}>
        Save rates
      </button>
      {message && <p className="text-sm text-primary md:col-span-2">{message}</p>}
    </form>
  );
}
