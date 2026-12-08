import { describe, expect, it } from "vitest";
import { hashPassword, signJwt, verifyJwt, verifyPassword } from "../src/auth";

function ephemeralSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(40));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("JWT and password primitives", () => {
  it("signs valid role claims and rejects tampering and expiry", async () => {
    const secret = ephemeralSecret();
    const token = await signJwt("reviewer.one", "manager", secret, 1_900_000_000);
    const verified = await verifyJwt(token, secret, 1_900_000_010);
    expect(verified?.sub).toBe("reviewer.one");
    expect(verified?.role).toBe("manager");
    expect(await verifyJwt(`${token.slice(0, -1)}x`, secret, 1_900_000_010)).toBeNull();
    expect(await verifyJwt(token, secret, 1_900_100_000)).toBeNull();
  });

  it("stores a salted password hash and verifies it without storing plaintext", async () => {
    const record = await hashPassword("a long synthetic test password");
    expect(record.salt).not.toBe("");
    expect(record.hash).not.toContain("a long synthetic test password");
    expect(await verifyPassword("a long synthetic test password", record.salt, record.hash)).toBe(true);
    expect(await verifyPassword("wrong password", record.salt, record.hash)).toBe(false);
  });
});
