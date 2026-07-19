import { createHash } from "node:crypto";

const HIBP_TIMEOUT_MS = 3000;

/**
 * Vérifie un mot de passe contre l'API k-anonymity de Have I Been Pwned :
 * seuls les 5 premiers caractères du hash SHA-1 sont envoyés, jamais le mot
 * de passe ni son hash complet.
 *
 * Fail-open : si l'API est injoignable, on n'empêche pas l'inscription
 * (éviter qu'une panne tierce ne bloque tous les nouveaux comptes) — mais on
 * logue l'incident.
 */
export async function isPasswordPwned(password: string): Promise<boolean> {
  const sha1 = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const baseUrl = process.env.HIBP_API_URL ?? "https://api.pwnedpasswords.com/range";

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HIBP_TIMEOUT_MS);

    const response = await fetch(`${baseUrl}/${prefix}`, {
      headers: { "Add-Padding": "true" },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      console.warn(`HIBP: réponse inattendue (${response.status}), vérification ignorée.`);
      return false;
    }

    const body = await response.text();
    return body
      .split("\n")
      .some((line) => line.split(":")[0]?.trim() === suffix);
  } catch (error) {
    console.warn("HIBP: vérification indisponible, ignorée.", error);
    return false;
  }
}
