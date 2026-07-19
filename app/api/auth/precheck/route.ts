import { NextResponse } from "next/server";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { hashPassword, verifyPassword } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { signLoginTicket } from "@/lib/login-ticket";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { loginPrecheckSchema } from "@/lib/validations/auth";

// Hash de référence utilisé pour comparer un mot de passe même quand
// l'utilisateur n'existe pas, afin que le temps de réponse ne révèle pas
// l'existence d'un compte.
const dummyHashPromise = hashPassword("dummy-password-for-timing-safety-00000");

export async function POST(request: Request) {
  const meta = getRequestMeta(request);

  const body = await request.json().catch(() => null);
  const parsed = loginPrecheckSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
  }
  const { email, password } = parsed.data;

  const rateLimit = await checkRateLimit(email, meta.ip);
  if (rateLimit.limited) {
    return NextResponse.json(
      {
        error: `Trop de tentatives. Réessayez dans ${Math.ceil(rateLimit.retryAfterSeconds / 60)} min.`,
      },
      { status: 429 },
    );
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const passwordValid = await verifyPassword(user?.passwordHash ?? (await dummyHashPromise), password);

  // Un compte DELETED a un mot de passe aléatoire inconnu (voir
  // deleteAccountAction), donc passwordValid échoue déjà naturellement —
  // ce garde-fou explicite protège contre un futur changement qui romprait
  // cet invariant implicite.
  if (!user || !passwordValid || user.status === "DELETED") {
    await recordAttempt(email, meta.ip, false);
    await logAudit({
      action: "auth.login_failed",
      targetType: "User",
      targetId: user?.id,
      ...meta,
    });
    return NextResponse.json({ error: "Identifiants invalides." }, { status: 401 });
  }

  if (!user.emailVerified) {
    return NextResponse.json(
      { error: "Vérifiez votre adresse email avant de vous connecter." },
      { status: 403 },
    );
  }
  if (user.status === "PENDING") {
    return NextResponse.json(
      { error: "Votre compte est en attente d'approbation par un administrateur." },
      { status: 403 },
    );
  }
  if (user.status === "SUSPENDED") {
    return NextResponse.json(
      { error: "Ce compte est suspendu. Contactez un administrateur." },
      { status: 403 },
    );
  }

  await recordAttempt(email, meta.ip, true);

  const totpSetupRequired = !user.totpEnabledAt;
  const ticket = await signLoginTicket({
    sub: user.id,
    purpose: totpSetupRequired ? "totp-setup" : "totp-verify",
  });

  return NextResponse.json({ ticket, totpSetupRequired });
}
