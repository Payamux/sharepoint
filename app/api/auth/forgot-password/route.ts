import { NextResponse } from "next/server";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/email";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { requestPasswordResetSchema } from "@/lib/validations/auth";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export async function POST(request: Request) {
  const meta = getRequestMeta(request);
  const body = await request.json().catch(() => null);
  const parsed = requestPasswordResetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const { email } = parsed.data;

  const rateLimit = await checkRateLimit(`reset:${email}`, meta.ip);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429 },
    );
  }
  await recordAttempt(`reset:${email}`, meta.ip, true);

  // Réponse générique dans tous les cas, pour éviter l'énumération de comptes.
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.status !== "SUSPENDED") {
    const token = generateSecureToken();
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });

    const resetUrl = `${process.env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
    await sendPasswordResetEmail(email, resetUrl);

    await logAudit({
      userId: user.id,
      action: "auth.password_reset_requested",
      targetType: "User",
      targetId: user.id,
      ...meta,
    });
  }

  return NextResponse.json({ ok: true });
}
