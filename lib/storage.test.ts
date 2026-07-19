import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteStoredFile, readDecryptedFile, saveEncryptedFile } from "@/lib/storage";

let tempDir: string;

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = "lryngNsbZ5qsj2pCruIX9cDBPEv531/GNPX+N3p80vU=";
  tempDir = await mkdtemp(path.join(tmpdir(), "secureshare-storage-test-"));
  process.env.STORAGE_PATH = tempDir;
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe("saveEncryptedFile / readDecryptedFile", () => {
  it("round-trip le contenu exact d'un fichier", async () => {
    const content = Buffer.from("Contenu de test avec des caractères accentués éàü.", "utf8");
    const { storagePath, checksum } = await saveEncryptedFile(content);

    expect(storagePath).toMatch(/^[a-f0-9]{64}$/);
    expect(checksum).toHaveLength(64);

    const read = await readDecryptedFile(storagePath);
    expect(read.equals(content)).toBe(true);
  });

  it("le checksum correspond au SHA-256 du contenu original", async () => {
    const content = Buffer.from("some binary-ish content \x00\x01\x02");
    const { checksum } = await saveEncryptedFile(content);
    const { createHash } = await import("node:crypto");
    expect(checksum).toBe(createHash("sha256").update(content).digest("hex"));
  });

  it("stocke le contenu chiffré sur disque, pas en clair", async () => {
    const content = Buffer.from("secret-marker-should-not-appear-on-disk-in-clear");
    const { storagePath } = await saveEncryptedFile(content);
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(path.join(tempDir, storagePath));
    expect(raw.includes(content)).toBe(false);
  });

  it("deux fichiers identiques produisent des storagePath différents", async () => {
    const content = Buffer.from("same content");
    const a = await saveEncryptedFile(content);
    const b = await saveEncryptedFile(content);
    expect(a.storagePath).not.toBe(b.storagePath);
  });
});

describe("deleteStoredFile", () => {
  it("supprime un fichier existant", async () => {
    const { storagePath } = await saveEncryptedFile(Buffer.from("to delete"));
    await deleteStoredFile(storagePath);
    await expect(readDecryptedFile(storagePath)).rejects.toThrow();
  });

  it("ne lève pas d'erreur pour un fichier déjà supprimé", async () => {
    const { storagePath } = await saveEncryptedFile(Buffer.from("to delete twice"));
    await deleteStoredFile(storagePath);
    await expect(deleteStoredFile(storagePath)).resolves.toBeUndefined();
  });
});

describe("resolveStoragePath (via readDecryptedFile) — rejet des chemins invalides", () => {
  it("rejette un storagePath qui n'est pas un hex 64 caractères", async () => {
    await expect(readDecryptedFile("../../etc/passwd")).rejects.toThrow("storagePath invalide");
  });
});
