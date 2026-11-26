"use client";

export type ColorTheme = "day" | "night";

export function applyTheme(theme: ColorTheme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", theme === "night");
  localStorage.setItem("stlwkr-theme", theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "night" ? "#1c1d21" : "#f6f1e7");
}

export function restoreTheme() {
  const saved = localStorage.getItem("stlwkr-theme");
  applyTheme(saved === "night" ? "night" : "day");
}

export function toggleTheme(): ColorTheme {
  const next: ColorTheme = document.documentElement.dataset.theme === "night" ? "day" : "night";
  applyTheme(next);
  return next;
}
