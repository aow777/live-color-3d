"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { brand } from "@/lib/brand";
import { restoreTheme, toggleTheme, type ColorTheme } from "@/lib/theme";

export function SiteFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  useEffect(() => {
    restoreTheme();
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
  const [theme, setTheme] = useState<ColorTheme>("day");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "night" ? "night" : "day");
  }, []);
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2">
          <Mark />
          <span className="leading-tight">
            <span className="font-heading block text-base">{brand.name}</span>
            <span className="block text-xs text-muted-foreground">{brand.byline}</span>
          </span>
        </Link>
        <span className="hidden text-xs text-muted-foreground sm:inline">Willacoochee, Georgia</span>
        <button
          type="button"
          className="ml-auto rounded-full border border-border bg-secondary px-3 py-1 text-xs text-secondary-foreground"
          onClick={() => setTheme(toggleTheme())}
        >
          {theme === "night" ? "Day" : "Night"}
        </button>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/#pages" className="hover:text-primary">
            Pages
          </Link>
          <Link href="/source" className="hover:text-primary">
            Source
          </Link>
          <Link href="/admin" className="hover:text-primary">
            Shop desk
          </Link>
        </nav>
      </div>
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-border px-4 py-8 text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>{brand.title} · William Steele prints what you color · Willacoochee, Georgia</p>
        <p>
          Original shop software.{" "}
          <Link href="/source" className="text-primary">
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
      <path d="M4 15 C6 8 8 6 12 6" fill="none" stroke="#ef6f4d" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M10 16 C14 16 16 12 18 8" fill="none" stroke="#1f6f6b" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="6" r="1.6" fill="#f2c14e" />
    </svg>
  );
}
