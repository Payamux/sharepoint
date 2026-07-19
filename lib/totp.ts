import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";

const ISSUER = "SecureShare";

export function generateTotpSecretBase32(): string {
  return new Secret({ size: 20 }).base32;
}

function buildTotp(secretBase32: string, accountLabel: string): TOTP {
  return new TOTP({
    issuer: ISSUER,
    label: accountLabel,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  });
}

/** Tolère un décalage d'horloge de ±1 période (30s). */
export function verifyTotpCode(secretBase32: string, code: string, accountLabel = ""): boolean {
  const totp = buildTotp(secretBase32, accountLabel);
  return totp.validate({ token: code, window: 1 }) !== null;
}

export async function generateTotpQrCodeDataUrl(
  secretBase32: string,
  accountLabel: string,
): Promise<string> {
  const totp = buildTotp(secretBase32, accountLabel);
  return QRCode.toDataURL(totp.toString(), { margin: 1, width: 240 });
}
