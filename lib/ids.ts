import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";

const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

export function newId(prefix: string): string {
  const bytes = randomBytes(8);
  let body = "";
  for (const byte of bytes) body += alphabet[byte % alphabet.length];
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4)}`;
}

export function newToken(): string {
  return randomBytes(18).toString("base64url");
}

export function isSafeId(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(value) && value.length <= 48;
}

export function signAdminToken(password: string, expiresAt: number): string {
  const body = String(expiresAt);
  const mac = createHmac("sha256", password).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function readAdminToken(token: string, password: string): boolean {
  const [body, mac] = token.split(".");
  if (!body || !mac) return false;
  const expiresAt = Number(body);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const expected = createHmac("sha256", password).update(body).digest("base64url");
  const left = Buffer.from(mac);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function passwordsMatch(input: string, expected: string): boolean {
  const left = Buffer.from(input);
  const right = Buffer.from(expected);
  if (left.length !== right.length) {
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}
