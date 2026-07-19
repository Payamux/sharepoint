/**
 * Scan antivirus (ClamAV) avant mise à disposition (PROJET.md section 6).
 *
 * Désactivable explicitement en développement via ANTIVIRUS_ENABLED=false
 * (pas de conteneur ClamAV local requis pour itérer). En production, doit
 * rester activé — voir docker-compose.yml (service clamav, démarré par
 * défaut) et .env.example. Une fois activé, on échoue fermé : toute erreur
 * de connexion ou de scan rejette l'upload plutôt que de le laisser passer
 * silencieusement (contrairement à HIBP ou SMTP, qui sont fail-open par
 * conception — ici un contournement du scan serait un vrai risque).
 */
import { Readable } from "node:stream";
import NodeClam from "clamscan";

let scannerPromise: Promise<NodeClam> | null = null;

function getScanner(): Promise<NodeClam> {
  scannerPromise ??= new NodeClam().init({
    removeInfected: false,
    clamscan: { active: false },
    clamdscan: {
      host: process.env.CLAMAV_HOST ?? "clamav",
      port: Number(process.env.CLAMAV_PORT ?? 3310),
      timeout: 60_000,
      active: true,
      bypassTest: true,
      localFallback: false,
    },
    preference: "clamdscan",
  });
  return scannerPromise;
}

export interface ScanResult {
  clean: boolean;
  reason?: string;
}

export async function scanBuffer(content: Buffer): Promise<ScanResult> {
  if (process.env.ANTIVIRUS_ENABLED !== "true") {
    return { clean: true };
  }

  try {
    const scanner = await getScanner();
    const { isInfected, viruses } = await scanner.scanStream(Readable.from(content));
    if (isInfected) {
      return {
        clean: false,
        reason: `Fichier infecté détecté (${viruses.join(", ") || "menace inconnue"}).`,
      };
    }
    return { clean: true };
  } catch (error) {
    console.error("Échec du scan antivirus :", error);
    return { clean: false, reason: "Le scan antivirus est indisponible. Réessayez plus tard." };
  }
}
