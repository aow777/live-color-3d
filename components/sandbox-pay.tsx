"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SandboxPay({ id }: { id: string }) {
  const router = useRouter();
  const [pan, setPan] = useState("4242 4242 4242 4242");
  const [exp, setExp] = useState("12/30");
  const [cvc, setCvc] = useState("123");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/orders/${id}/pay`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pan, exp, cvc }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "The sandbox bank didn't accept that card.");
      router.push(`/order/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-12">
      <p className="font-mono text-xs tracking-[0.2em] text-primary">SANDBOX · NO CHARGE</p>
      <h1 className="text-3xl font-medium">Pay to get it printed</h1>
      <p className="text-sm text-foreground/80">
        Nothing is sent to a bank. Use 4242 4242 4242 4242. The card 4000 0000 0000 0002 is declined so you can see the failure.
      </p>
      <form className="glass grid gap-3 rounded-2xl p-5" onSubmit={submit}>
        <div className="grid gap-2">
          <Label htmlFor="pan">Card number</Label>
          <Input id="pan" className="h-11 font-mono" value={pan} onChange={(event) => setPan(event.target.value)} autoComplete="off" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="exp">Expiry</Label>
            <Input id="exp" className="h-11 font-mono" value={exp} onChange={(event) => setExp(event.target.value)} autoComplete="off" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cvc">CVC</Label>
            <Input id="cvc" className="h-11 font-mono" value={cvc} onChange={(event) => setCvc(event.target.value)} autoComplete="off" />
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button type="submit" className={cn(buttonVariants(), "glow h-11 px-4")} disabled={busy} data-testid="sandbox-pay">
          {busy ? "Authorizing…" : "Pay in sandbox"}
        </button>
      </form>
    </main>
  );
}
