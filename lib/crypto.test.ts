import { beforeAll, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, generateSecureToken, hashPassword, hashToken, verifyPassword } from "@/lib/crypto";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = "lryngNsbZ5qsj2pCruIX9cDBPEv531/GNPX+N3p80vU=";
});

describe("hashPassword / verifyPassword", () => {
  it("produit un hash Argon2id", async () => {
    const hash = await hashPassword("correct horse battery staple 1234");
    expect(hash.startsWith("$argon2id$")).toBe(true);
  });

  it("vérifie correctement le bon mot de passe", async () => {
    const hash = await hashPassword("correct horse battery staple 1234");
    expect(await verifyPassword(hash, "correct horse battery staple 1234")).toBe(true);
  });

  it("rejette un mauvais mot de passe", async () => {
    const hash = await hashPassword("correct horse battery staple 1234");
    expect(await verifyPassword(hash, "wrong password entirely")).toBe(false);
  });

  it("produit des hashs différents pour le même mot de passe (sel aléatoire)", async () => {
    const [a, b] = await Promise.all([
      hashPassword("same password 1234567890"),
      hashPassword("same password 1234567890"),
    ]);
    expect(a).not.toBe(b);
  });
});

describe("encryptSecret / decryptSecret (AES-256-GCM)", () => {
  it("round-trip correctement un secret", () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toBe(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it("produit des ciphertexts différents pour le même secret (IV aléatoire)", () => {
    const secret = "JBSWY3DPEHPK3PXP";
    expect(encryptSecret(secret)).not.toBe(encryptSecret(secret));
  });

  it("rejette un ciphertext altéré (intégrité GCM)", () => {
    const encrypted = encryptSecret("JBSWY3DPEHPK3PXP");
    const [iv, ciphertext, tag] = encrypted.split(".");
    const tampered = [iv, `${ciphertext.slice(0, -2)}aa`, tag].join(".");
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it("échoue explicitement si la clé d'environnement est absente", () => {
    expect(() => encryptSecret("x", "DOES_NOT_EXIST")).toThrow();
  });
});

describe("generateSecureToken / hashToken", () => {
  it("génère des tokens uniques et suffisamment longs", () => {
    const a = generateSecureToken();
    const b = generateSecureToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(20);
  });

  it("hashToken est déterministe", () => {
    const token = generateSecureToken();
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it("hashToken distingue deux tokens différents", () => {
    expect(hashToken("a")).not.toBe(hashToken("b"));
  });
});
