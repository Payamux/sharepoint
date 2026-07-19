import { NextResponse } from "next/server";
import { getRequestMeta } from "@/lib/audit";
import { generateSecureToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { sendVerificationEmail } from "@/lib/email";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { requestPasswordResetSchema as emailOnlySchema } from "@/lib/validations/auth";

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const { ip } = getRequestMeta(request);
  const body = await request.json().catch(() => null);
  const parsed = emailOnlySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const { email } = parsed.data;

  const rateLimit = await checkRateLimit(`resend-verification:${email}`, ip);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429 },
    );
  }
  await recordAttempt(`resend-verification:${email}`, ip, true);

  // Réponse générique dans tous les cas, pour éviter l'énumération de comptes.
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && !user.emailVerified) {
    await prisma.verificationToken.deleteMany({ where: { identifier: email } });
    const token = generateSecureToken();
    await prisma.verificationToken.create({
      data: { identifier: email, token, expires: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS) },
    });
    const verifyUrl = `${process.env.APP_URL}/verify-email?token=${encodeURIComponent(token)}`;
    await sendVerificationEmail(email, verifyUrl);
  }

  return NextResponse.json({ ok: true });
}
