"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/pricing";
import type { PaymentOffer } from "@/lib/payments";
import type { Draft } from "@/lib/types";

const empty = {
  name: "",
  email: "",
  line1: "",
  line2: "",
  city: "",
  region: "",
  postal: "",
  country: "United States",
  notes: "",
};

export function CheckoutForm({ id }: { id: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [payment, setPayment] = useState<PaymentOffer | null>(null);
  const [form, setForm] = useState(empty);
  const [ack, setAck] = useState(false);
  const [method, setMethod] = useState<"sandbox" | "stripe" | "paypal">("sandbox");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([fetch(`/api/drafts/${id}`).then((r) => r.json()), fetch("/api/shop").then((r) => r.json())])
      .then(([quote, shop]) => {
        if (quote.error) throw new Error(quote.error);
        setDraft(quote);
        setPayment(shop.payment);
        if (shop.payment?.stripe) setMethod("stripe");
        else if (shop.payment?.paypal) setMethod("paypal");
        else setMethod("sandbox");
      })
      .catch((err: Error) => setError(err.message));
  }, [id]);

  function set<K extends keyof typeof empty>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftId: draft.id,
          customer: form,
          expectedTotalCents: draft.quote.totalCents,
          oversizedAck: ack,
          method,
        }),
      });
      const data = (await response.json()) as { orderId?: string; url?: string; next?: string; error?: string };
      if (response.status === 409) throw new Error(data.error || "The quote changed.");
      if (!response.ok || !data.orderId) throw new Error(data.error || "Checkout didn't start.");
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      router.push(`/checkout/sandbox/${data.orderId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout didn't start.");
      setBusy(false);
    }
  }

  if (error && !draft) return <main className="mx-auto max-w-3xl px-4 py-16 text-destructive">{error}</main>;
  if (!draft) return <main className="mx-auto max-w-3xl px-4 py-16 text-muted-foreground">Opening checkout…</main>;

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10 lg:grid-cols-[1.2fr_0.8fr]">
      <form className="glass grid gap-4 rounded-2xl p-5" onSubmit={submit}>
        <h1 className="text-2xl font-medium">Where should we ship the print?</h1>
        <p className="text-sm text-muted-foreground">William prints the coloring you just made and mails that object to you.</p>
        {payment?.warning && <p className="text-sm note">{payment.warning}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" value={form.name} onChange={(value) => set("name", value)} />
          <Field label="Email" type="email" value={form.email} onChange={(value) => set("email", value)} />
          <Field label="Street" value={form.line1} onChange={(value) => set("line1", value)} className="sm:col-span-2" />
          <Field label="Apartment, suite (optional)" value={form.line2} onChange={(value) => set("line2", value)} className="sm:col-span-2" />
          <Field label="City" value={form.city} onChange={(value) => set("city", value)} />
          <Field label="State" value={form.region} onChange={(value) => set("region", value)} />
          <Field label="Postal code" value={form.postal} onChange={(value) => set("postal", value)} />
          <Field label="Country" value={form.country} onChange={(value) => set("country", value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="notes">A note about this print</Label>
          <Textarea id="notes" className="min-h-24" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
        </div>
        {!draft.quote.fitsBed && (
          <label className="flex items-start gap-2 text-sm note">
            <input type="checkbox" className="mt-1" checked={ack} onChange={(event) => setAck(event.target.checked)} />
            This model may not fit the {draft.quote.bed.printer}. I still want William to see the order.
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {payment?.stripe && (
            <Button type="button" variant={method === "stripe" ? "default" : "outline"} className="h-11" onClick={() => setMethod("stripe")}>
              Stripe test checkout
            </Button>
          )}
          {payment?.paypal && (
            <Button type="button" variant={method === "paypal" ? "default" : "outline"} className="h-11" onClick={() => setMethod("paypal")}>
              PayPal sandbox
            </Button>
          )}
          {payment?.sandbox && (
            <Button type="button" variant={method === "sandbox" ? "default" : "outline"} className="h-11" onClick={() => setMethod("sandbox")}>
              Sandbox card
            </Button>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button type="submit" className={cn(buttonVariants(), "glow h-11 px-4")} disabled={busy} data-testid="pay-start">
          {busy ? "Starting payment…" : `Get it printed · ${formatMoney(draft.quote.totalCents)}`}
        </button>
      </form>
      <aside className="glass h-fit rounded-2xl p-5">
        <p className="font-mono text-xs tracking-[0.18em] text-primary">ORDER</p>
        <h2 className="mt-2 text-xl">{draft.modelName}</h2>
        <p className="mt-2 font-mono text-2xl text-primary">{formatMoney(draft.quote.totalCents)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {draft.quote.colors} color{draft.quote.colors === 1 ? "" : "s"} · about {draft.quote.grams.toFixed(1)} g
        </p>
        {draft.quote.placeholderRates && <p className="mt-3 text-xs note">Placeholder rates.</p>}
      </aside>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  className?: string;
}) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <div className={`grid gap-2 ${className}`}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="h-11" type={type} value={value} onChange={(event) => onChange(event.target.value)} required={label !== "Apartment, suite (optional)"} />
    </div>
  );
}
