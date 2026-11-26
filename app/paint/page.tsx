import { Suspense } from "react";
import { Painter } from "@/components/painter/painter";

export default function PaintPage() {
  return (
    <Suspense fallback={<main className="grid h-dvh place-items-center text-zinc-400">Opening the painter…</main>}>
      <Painter />
    </Suspense>
  );
}
