import { NextResponse } from "next/server";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { encryptSecret, hashToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { signLoginTicket, verifyLoginTicket } from "@/lib/login-ticket";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { generateRecoveryCodes } from "@/lib/recovery-codes";
import { verifyTotpCode } from "@/lib/totp";
import { totpSetupConfirmSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  const meta = getRequestMeta(request);
  const body = await request.json().catch(() => null);
  const parsed = totpSetupConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const claims = await verifyLoginTicket(parsed.data.ticket).catch(() => null);
  if (!claims || claims.purpose !== "totp-setup" || !claims.pendingSecret) {
    return NextResponse.json({ error: "Session de connexion invalide." }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user || user.status !== "ACTIVE") {
    return NextResponse.json({ error: "Session de connexion invalide." }, { status: 401 });
  }
  if (user.totpEnabledAt) {
    return NextResponse.json({ error: "La 2FA est déjà configurée pour ce compte." }, { status: 400 });
  }

  const rateLimitKey = `2fa-setup:${user.id}`;
  const rateLimit = await checkRateLimit(rateLimitKey, meta.ip);
  if (rateLimit.limited) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const ok = verifyTotpCode(claims.pendingSecret, parsed.data.code, user.email);
  await recordAttempt(rateLimitKey, meta.ip, ok);
  if (!ok) {
    return NextResponse.json({ error: "Code invalide." }, { status: 401 });
  }

  const recoveryCodes = generateRecoveryCodes();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        totpSecret: encryptSecret(claims.pendingSecret as string, "TOTP_ENCRYPTION_KEY"),
        totpEnabledAt: new Date(),
      },
    });
    await tx.recoveryCode.createMany({
      data: recoveryCodes.map((code) => ({
        userId: user.id,
        codeHash: hashToken(code.trim().toLowerCase()),
      })),
    });
  });

  await logAudit({
    userId: user.id,
    action: "auth.2fa_enabled",
    targetType: "User",
    targetId: user.id,
    ...meta,
  });

  // Nouveau ticket "totp-verify" pour finaliser la connexion sans redemander
  // de code — celui saisi ci-dessus reste valide dans la fenêtre TOTP.
  const verifyTicket = await signLoginTicket({ sub: user.id, purpose: "totp-verify" });

  return NextResponse.json({ recoveryCodes, verifyTicket });
}
