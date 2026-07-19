/**
 * Abstraction de stockage des fichiers (PROJET.md section 6) : disque local
 * du VPS, hors racine web, noms aléatoires sur disque (le nom d'origine
 * reste en BDD sur FileVersion/File), contenu chiffré en AES-256-GCM avant
 * écriture. Toute lecture/écriture de fichier DOIT passer par ce module.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { decryptBuffer, encryptBuffer } from "@/lib/crypto";

function getStorageRoot(): string {
  return process.env.STORAGE_PATH ?? "./storage";
}

/** Nom de fichier purement hexadécimal généré par nos soins — jamais dérivé
 * d'une entrée utilisateur, donc pas de risque de traversée de chemin. */
function isValidStoragePath(storagePath: string): boolean {
  return /^[a-f0-9]{64}$/.test(storagePath);
}

function resolveStoragePath(storagePath: string): string {
  if (!isValidStoragePath(storagePath)) {
    throw new Error("storagePath invalide.");
  }
  return path.join(getStorageRoot(), storagePath);
}

export interface SavedFile {
  storagePath: string;
  /** SHA-256 du contenu original (avant chiffrement), pour vérification d'intégrité. */
  checksum: string;
}

export async function saveEncryptedFile(content: Buffer): Promise<SavedFile> {
  const checksum = createHash("sha256").update(content).digest("hex");
  const storagePath = randomBytes(32).toString("hex");

  const root = getStorageRoot();
  await mkdir(root, { recursive: true });
  await writeFile(resolveStoragePath(storagePath), encryptBuffer(content));

  return { storagePath, checksum };
}

export async function readDecryptedFile(storagePath: string): Promise<Buffer> {
  const raw = await readFile(resolveStoragePath(storagePath));
  return decryptBuffer(raw);
}

export async function deleteStoredFile(storagePath: string): Promise<void> {
  try {
    await unlink(resolveStoragePath(storagePath));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
