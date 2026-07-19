import { NextResponse } from "next/server";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { generateSecureToken, hashPassword } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { sendVerificationEmail } from "@/lib/email";
import { isPasswordPwned } from "@/lib/password-policy";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validations/auth";

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const { ip } = getRequestMeta(request);

  const body = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const { email, password, name } = parsed.data;

  const rateLimit = await checkRateLimit(`register:${email}`, ip);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429 },
    );
  }

  // Réponse identique que le compte existe déjà ou non, pour éviter
  // l'énumération d'adresses email.
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await recordAttempt(`register:${email}`, ip, false);
    return NextResponse.json({ ok: true });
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
  const user = await prisma.user.create({
    data: { email, passwordHash, name, status: "PENDING" },
  });

  const token = generateSecureToken();
  await prisma.verificationToken.create({
    data: {
      identifier: email,
      token,
      expires: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
    },
  });

  const verifyUrl = `${process.env.APP_URL}/verify-email?token=${encodeURIComponent(token)}`;
  await sendVerificationEmail(email, verifyUrl);

  await recordAttempt(`register:${email}`, ip, true);
  await logAudit({
    userId: user.id,
    action: "auth.register",
    targetType: "User",
    targetId: user.id,
    ...getRequestMeta(request),
  });

  return NextResponse.json({ ok: true });
}
