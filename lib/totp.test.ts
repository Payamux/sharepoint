import { Secret, TOTP } from "otpauth";
import { describe, expect, it } from "vitest";
import { generateTotpQrCodeDataUrl, generateTotpSecretBase32, verifyTotpCode } from "@/lib/totp";

function currentCodeFor(secretBase32: string): string {
  return new TOTP({
    issuer: "SecureShare",
    label: "test@example.com",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  }).generate();
}

describe("generateTotpSecretBase32", () => {
  it("génère un secret base32 non vide et unique", () => {
    const a = generateTotpSecretBase32();
    const b = generateTotpSecretBase32();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(0);
  });
});

describe("verifyTotpCode", () => {
  it("accepte le code courant valide", () => {
    const secret = generateTotpSecretBase32();
    expect(verifyTotpCode(secret, currentCodeFor(secret), "test@example.com")).toBe(true);
  });

  it("rejette un code incorrect", () => {
    const secret = generateTotpSecretBase32();
    const valid = currentCodeFor(secret);
    const invalid = valid === "000000" ? "111111" : "000000";
    expect(verifyTotpCode(secret, invalid, "test@example.com")).toBe(false);
  });

  it("rejette un code valide pour un secret différent", () => {
    const secretA = generateTotpSecretBase32();
    const secretB = generateTotpSecretBase32();
    expect(verifyTotpCode(secretB, currentCodeFor(secretA), "test@example.com")).toBe(false);
  });
});

describe("generateTotpQrCodeDataUrl", () => {
  it("génère une image data URI PNG", async () => {
    const secret = generateTotpSecretBase32();
    const dataUrl = await generateTotpQrCodeDataUrl(secret, "test@example.com");
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });
});
