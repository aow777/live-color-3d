import type { Customer } from "./types";
import { HttpError } from "./http";

function text(raw: Record<string, unknown>, key: string, min: number, max: number, label: string): string {
  const value = String(raw[key] ?? "").trim();
  if (value.length < min || value.length > max) {
    throw new HttpError(400, `${label} needs ${min}–${max} characters.`);
  }
  return value;
}

export function parseCustomer(input: unknown): Customer {
  if (!input || typeof input !== "object") throw new HttpError(400, "Add the shipping details.");
  const raw = input as Record<string, unknown>;
  const email = text(raw, "email", 5, 120, "Email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email doesn't look usable.");
  return {
    name: text(raw, "name", 2, 80, "Name"),
    email,
    line1: text(raw, "line1", 3, 120, "Street address"),
    line2: String(raw.line2 ?? "").trim().slice(0, 120),
    city: text(raw, "city", 2, 80, "City"),
    region: text(raw, "region", 2, 40, "State"),
    postal: text(raw, "postal", 3, 16, "Postal code"),
    country: text(raw, "country", 2, 60, "Country"),
    notes: String(raw.notes ?? "").trim().slice(0, 2000),
  };
}
