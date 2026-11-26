import { Suspense } from "react";
import { HomeShop } from "@/components/home-shop";

export default function HomePage() {
  return (
    <Suspense fallback={<main className="px-4 py-16 text-zinc-400">Opening the coloring book…</main>}>
      <HomeShop />
    </Suspense>
  );
}
