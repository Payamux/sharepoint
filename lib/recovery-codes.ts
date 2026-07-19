import { randomBytes } from "node:crypto";
import { hashToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";

const RECOVERY_CODE_COUNT = 8;

function normalizeCode(code: string): string {
  return code.trim().toLowerCase();
}

function formatCode(rawHex: string): string {
  return `${rawHex.slice(0, 5)}-${rawHex.slice(5, 10)}`;
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => formatCode(randomBytes(5).toString("hex")));
}

export async function storeRecoveryCodes(userId: string, codes: string[]): Promise<void> {
  await prisma.recoveryCode.createMany({
    data: codes.map((code) => ({ userId, codeHash: hashToken(normalizeCode(code)) })),
  });
}

/** Consomme un code de récupération (usage unique). Retourne true si valide. */
export async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const codeHash = hashToken(normalizeCode(code));
  const record = await prisma.recoveryCode.findFirst({
    where: { userId, codeHash, usedAt: null },
  });
  if (!record) return false;

  await prisma.recoveryCode.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });
  return true;
}
