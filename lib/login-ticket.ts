import { createHash } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";

const TICKET_TTL_SECONDS = 5 * 60;

/**
 * Dérive une clé HMAC dédiée à partir d'AUTH_SECRET (séparation de contexte
 * avec le JWT de session émis par Auth.js, qui utilise directement
 * AUTH_SECRET).
 */
function getTicketKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Variable d'environnement manquante : AUTH_SECRET");
  return new Uint8Array(createHash("sha256").update(`login-ticket:${secret}`).digest());
}

export type LoginTicketPurpose = "totp-verify" | "totp-setup";

export interface LoginTicketClaims {
  sub: string;
  purpose: LoginTicketPurpose;
  /** Secret TOTP en attente de confirmation (uniquement purpose="totp-setup"). */
  pendingSecret?: string;
}

/**
 * Ticket signé à courte durée de vie prouvant qu'un mot de passe vient
 * d'être vérifié pour un utilisateur donné, sans créer de session. Sert de
 * pont entre l'étape mot de passe et l'étape TOTP du login.
 */
export async function signLoginTicket(claims: LoginTicketClaims): Promise<string> {
  return new SignJWT({ purpose: claims.purpose, pendingSecret: claims.pendingSecret })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${TICKET_TTL_SECONDS}s`)
    .sign(getTicketKey());
}

export async function verifyLoginTicket(token: string): Promise<LoginTicketClaims> {
  const { payload } = await jwtVerify(token, getTicketKey());
  if (typeof payload.sub !== "string" || typeof payload.purpose !== "string") {
    throw new Error("Ticket de connexion invalide.");
  }
  return {
    sub: payload.sub,
    purpose: payload.purpose as LoginTicketPurpose,
    pendingSecret: typeof payload.pendingSecret === "string" ? payload.pendingSecret : undefined,
  };
}
