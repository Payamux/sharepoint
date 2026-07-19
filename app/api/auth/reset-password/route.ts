import { NextResponse } from "next/server";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { hashPassword, hashToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { isPasswordPwned } from "@/lib/password-policy";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  const meta = getRequestMeta(request);

  const rateLimit = await checkRateLimit(meta.ip, meta.ip);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    await recordAttempt(meta.ip, meta.ip, false);
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const { token, password } = parsed.data;

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    await recordAttempt(meta.ip, meta.ip, false);
    return NextResponse.json(
      { error: "Ce lien de réinitialisation est invalide ou a expiré." },
      { status: 400 },
    );
  }

  if (await isPasswordPwned(password)) {
    return NextResponse.json(
      {
        error:
          "Ce mot de passe apparaît dans une fuite de données connue. Choisissez-en un autre.",
      },
      { status: 400 },
    );
  }

  const passwordHash = await hashPassword(password);

  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: new Date() },
    }),
    // Invalidation immédiate de toutes les sessions actives après reset.
    prisma.session.deleteMany({ where: { userId: record.userId } }),
  ]);

  await recordAttempt(meta.ip, meta.ip, true);
  await logAudit({
    userId: record.userId,
    action: "auth.password_reset_completed",
    targetType: "User",
    targetId: record.userId,
    ...meta,
  });

  return NextResponse.json({ ok: true });
}
