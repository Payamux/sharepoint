/**
 * Validation des fichiers uploadés (PROJET.md section 5) : liste blanche
 * d'extensions ET vérification du contenu réel (magic bytes), jamais
 * l'extension seule — un exécutable renommé en .pdf doit être rejeté.
 */
import { fileTypeFromBuffer } from "file-type";

const ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "png",
  "jpg",
  "txt",
  "csv",
  "zip",
]);

// Formats texte : pas de signature magique fiable, on retombe sur une
// heuristique de contenu.
const TEXT_EXTENSIONS = new Set(["txt", "csv"]);

export interface FileValidationResult {
  valid: boolean;
  reason?: string;
}

function normalizeExtension(ext: string): string {
  return ext === "jpeg" ? "jpg" : ext;
}

function getClaimedExtension(filename: string): string {
  const parts = filename.split(".");
  if (parts.length < 2) return "";
  return normalizeExtension(parts[parts.length - 1].toLowerCase());
}

/** Rejette un contenu qui ressemble à du binaire déguisé en texte (octets
 * NUL ou forte proportion de caractères de contrôle non imprimables). */
function looksLikePlainText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8000);
  if (sample.includes(0)) return false;

  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 9 || byte === 10 || byte === 13) continue; // tab, LF, CR
    if (byte >= 32) continue; // imprimable ASCII ou octet de suite UTF-8
    suspicious++;
  }
  return suspicious / Math.max(sample.length, 1) < 0.01;
}

export async function validateFileContent(
  filename: string,
  content: Buffer,
): Promise<FileValidationResult> {
  const claimedExt = getClaimedExtension(filename);

  if (!ALLOWED_EXTENSIONS.has(claimedExt)) {
    return { valid: false, reason: "Type de fichier non autorisé." };
  }

  if (TEXT_EXTENSIONS.has(claimedExt)) {
    if (!looksLikePlainText(content)) {
      return {
        valid: false,
        reason: "Le contenu du fichier ne correspond pas à un fichier texte.",
      };
    }
    return { valid: true };
  }

  const detected = await fileTypeFromBuffer(content);
  if (!detected || detected.ext !== claimedExt) {
    return {
      valid: false,
      reason: detected
        ? `L'extension déclarée (.${claimedExt}) ne correspond pas au contenu réel du fichier (détecté : .${detected.ext}).`
        : "Impossible de déterminer le type réel du fichier.",
    };
  }

  return { valid: true };
}
