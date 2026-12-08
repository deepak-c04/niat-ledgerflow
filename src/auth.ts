export type AppRole = "employee" | "manager" | "admin";

export interface JwtClaims {
  sub: string;
  role: AppRole;
  iat: number;
  exp: number;
  iss: "ledgerflow";
}

const encoder = new TextEncoder();
const PBKDF2_ITERATIONS = 100_000;
const TOKEN_LIFETIME_SECONDS = 4 * 60 * 60;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error("Invalid base64url value.");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  if (toBase64Url(bytes) !== value) throw new Error("Noncanonical base64url value.");
  return bytes;
}

function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmacKey(secret: string, usage: KeyUsage[]): Promise<CryptoKey> {
  if (secret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usage);
}

export async function signJwt(username: string, role: AppRole, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload: JwtClaims = {
    sub: username,
    role,
    iat: nowSeconds,
    exp: nowSeconds + TOKEN_LIFETIME_SECONDS,
    iss: "ledgerflow",
  };
  const body = `${header}.${toBase64Url(encoder.encode(JSON.stringify(payload)))}`;
  const key = await hmacKey(secret, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return `${body}.${toBase64Url(signature)}`;
}

export async function verifyJwt(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<JwtClaims | null> {
  if (secret.length < 32) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0]))) as Record<string, unknown>;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]))) as JwtClaims;
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    if (claims.iss !== "ledgerflow" || typeof claims.sub !== "string" || !claims.sub) return null;
    if (!["employee", "manager", "admin"].includes(claims.role)) return null;
    if (!Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) || claims.exp <= nowSeconds || claims.iat > nowSeconds + 60) return null;
    const key = await hmacKey(secret, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, copyToArrayBuffer(fromBase64Url(parts[2])), encoder.encode(`${parts[0]}.${parts[1]}`));
    return valid ? claims : null;
  } catch {
    return null;
  }
}

export async function hashPassword(password: string, salt?: Uint8Array): Promise<{ salt: string; hash: string }> {
  const saltBytes = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: copyToArrayBuffer(saltBytes), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, key, 256);
  return { salt: toBase64Url(saltBytes), hash: toBase64Url(new Uint8Array(bits)) };
}

export async function verifyPassword(password: string, salt: string, expectedHash: string): Promise<boolean> {
  try {
    const actual = await hashPassword(password, fromBase64Url(salt));
    const actualBytes = fromBase64Url(actual.hash);
    const expectedBytes = fromBase64Url(expectedHash);
    if (actualBytes.length !== expectedBytes.length) return false;
    let difference = 0;
    for (let i = 0; i < actualBytes.length; i += 1) difference |= actualBytes[i] ^ expectedBytes[i];
    return difference === 0;
  } catch {
    return false;
  }
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(value);
}
