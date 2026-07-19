import { hash, verify } from "@node-rs/argon2";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Paramètres alignés sur les recommandations OWASP pour Argon2id.
// algorithm: 2 = Algorithm.Argon2id (littéral utilisé car ce const enum
// n'est pas importable en valeur sous isolatedModules).
const ARGON2_OPTIONS = {
  algorithm: 2,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  return verify(passwordHash, password);
}

/**
 * Génère un token à haute entropie destiné à être envoyé à l'utilisateur
 * (lien de vérification, reset password). URL-safe.
 */
export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Hash à sens unique (SHA-256) pour stocker les tokens à usage unique en BDD. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function getEncryptionKey(envVar: string): Buffer {
  const value = process.env[envVar];
  if (!value) {
    throw new Error(`Variable d'environnement manquante : ${envVar}`);
  }
  const key = Buffer.from(value, "base64");
  if (key.length !== 32) {
    throw new Error(`${envVar} doit être une clé AES-256 encodée en base64 (32 octets).`);
  }
  return key;
}

const GCM_IV_LENGTH = 12;

/**
 * Chiffrement AES-256-GCM pour les secrets sensibles stockés en base
 * (ex. secret TOTP). Sortie : iv.ciphertext.authTag, chaque segment en
 * base64url.
 */
export function encryptSecret(plaintext: string, envVar = "ENCRYPTION_KEY"): string {
  const key = getEncryptionKey(envVar);
  const iv = randomBytes(GCM_IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv, ciphertext, authTag].map((b) => b.toString("base64url")).join(".");
}

export function decryptSecret(payload: string, envVar = "ENCRYPTION_KEY"): string {
  const key = getEncryptionKey(envVar);
  const [ivB64, ciphertextB64, authTagB64] = payload.split(".");
  if (!ivB64 || !ciphertextB64 || !authTagB64) {
    throw new Error("Format de secret chiffré invalide.");
  }
  const iv = Buffer.from(ivB64, "base64url");
  const ciphertext = Buffer.from(ciphertextB64, "base64url");
  const authTag = Buffer.from(authTagB64, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/**
 * Variantes binaires (Buffer) d'encryptSecret/decryptSecret, pour le
 * contenu de fichiers (lib/storage.ts) plutôt que de courtes chaînes.
 * Sortie : iv (12) + authTag (16) + ciphertext, concaténés en un seul Buffer.
 */
export function encryptBuffer(plaintext: Buffer, envVar = "ENCRYPTION_KEY"): Buffer {
  const key = getEncryptionKey(envVar);
  const iv = randomBytes(GCM_IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]);
}

export function decryptBuffer(payload: Buffer, envVar = "ENCRYPTION_KEY"): Buffer {
  const key = getEncryptionKey(envVar);
  const authTagLength = 16;
  if (payload.length < GCM_IV_LENGTH + authTagLength) {
    throw new Error("Contenu chiffré invalide.");
  }
  const iv = payload.subarray(0, GCM_IV_LENGTH);
  const authTag = payload.subarray(GCM_IV_LENGTH, GCM_IV_LENGTH + authTagLength);
  const ciphertext = payload.subarray(GCM_IV_LENGTH + authTagLength);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
