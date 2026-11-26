"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { brand } from "@/lib/brand";

export function SiteFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  useEffect(() => {
    const saved = localStorage.getItem("stlwkr-theme");
    if (saved === "day" || saved === "night") document.documentElement.dataset.theme = saved;
  }, []);
  const bare = path.startsWith("/paint");
  return (
    <>
      {!bare && <SiteHeader />}
      <div className={bare ? "" : "flex-1"}>{children}</div>
      {!bare && <SiteFooter />}
    </>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-teal-300/15 bg-black/70 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2">
          <Mark />
          <span className="leading-tight">
            <span className="block font-mono text-sm tracking-[0.18em]">{brand.name}</span>
            <span className="block font-mono text-[10px] tracking-[0.16em] text-zinc-400">{brand.byline}</span>
          </span>
        </Link>
        <span className="hidden font-mono text-[10px] tracking-[0.16em] text-zinc-400 sm:inline">WILLACOOCHEE, GA</span>
        <button
          type="button"
          className="ml-auto rounded-full border border-teal-300/30 px-3 py-1 font-mono text-[10px] tracking-[0.14em]"
          onClick={() => {
            const next = document.documentElement.dataset.theme === "day" ? "night" : "day";
            document.documentElement.dataset.theme = next;
            localStorage.setItem("stlwkr-theme", next);
          }}
        >
          Night
        </button>
        <nav className="flex items-center gap-4 text-sm text-zinc-300">
          <Link href="/#pages" className="hover:text-teal-200">
            Pages
          </Link>
          <Link href="/source" className="hover:text-teal-200">
            Source
          </Link>
          <Link href="/admin" className="hover:text-teal-200">
            Shop desk
          </Link>
        </nav>
      </div>
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-teal-300/15 px-4 py-8 text-sm text-zinc-400">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>{brand.title} · William Steele prints what you color · Willacoochee, Georgia</p>
        <p>
          Original shop software.{" "}
          <Link href="/source" className="text-teal-200">
            What it is based on
          </Link>
        </p>
      </div>
    </footer>
  );
}

function Mark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M3 15 V6 H12" fill="none" stroke="#5eead4" strokeWidth="1.6" />
      <path d="M10 18 H19 V9" fill="none" stroke="#5eead4" strokeWidth="1.6" opacity="0.7" />
      <circle cx="12" cy="6" r="1.4" fill="#5eead4" />
    </svg>
  );
}
