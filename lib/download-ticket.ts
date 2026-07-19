/**
 * Ticket signé à très courte durée de vie pour le téléchargement de
 * fichiers (PROJET.md section 5 : « Téléchargement via URL signée à durée
 * courte, jamais d'URL publique directe »). Le lien de téléchargement lui
 * est émis après vérification de la permission VIEWER ; la route de
 * téléchargement revérifie la permission au moment de servir le fichier
 * (défense en profondeur, la fenêtre de 60s laisse peu de marge mais un
 * accès pourrait entretemps avoir été révoqué).
 */
import { createHash } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";

const TICKET_TTL_SECONDS = 60;

function getDownloadTicketKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Variable d'environnement manquante : AUTH_SECRET");
  return new Uint8Array(createHash("sha256").update(`download-ticket:${secret}`).digest());
}

export interface DownloadTicketClaims {
  userId: string;
  fileVersionId: string;
}

export async function signDownloadTicket(claims: DownloadTicketClaims): Promise<string> {
  return new SignJWT({ fileVersionId: claims.fileVersionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime(`${TICKET_TTL_SECONDS}s`)
    .sign(getDownloadTicketKey());
}

export async function verifyDownloadTicket(token: string): Promise<DownloadTicketClaims> {
  const { payload } = await jwtVerify(token, getDownloadTicketKey());
  if (typeof payload.sub !== "string" || typeof payload.fileVersionId !== "string") {
    throw new Error("Ticket de téléchargement invalide.");
  }
  return { userId: payload.sub, fileVersionId: payload.fileVersionId };
}
