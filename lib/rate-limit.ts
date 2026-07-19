import { prisma } from "@/lib/db";

const MAX_ATTEMPTS = Number(process.env.RATE_LIMIT_MAX_ATTEMPTS ?? 5);
const WINDOW_MINUTES = Number(process.env.RATE_LIMIT_WINDOW_MINUTES ?? 15);
const MAX_LOCKOUT_MINUTES = 24 * 60;
const RETENTION_HOURS = 24;

export type RateLimitResult =
  | { limited: false }
  | { limited: true; retryAfterSeconds: number };

/**
 * Verrouillage progressif : au-delà de MAX_ATTEMPTS échecs dans la fenêtre,
 * la durée de blocage double à chaque nouveau palier d'échecs
 * (WINDOW, 2×WINDOW, 4×WINDOW, …), plafonnée à 24h.
 */
function computeLockoutMinutes(failedCount: number): number {
  if (failedCount < MAX_ATTEMPTS) return 0;
  const escalation = Math.floor((failedCount - MAX_ATTEMPTS) / MAX_ATTEMPTS);
  return Math.min(WINDOW_MINUTES * 2 ** escalation, MAX_LOCKOUT_MINUTES);
}

async function checkKey(identifier: string): Promise<RateLimitResult> {
  const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60_000);

  const [failedCount, lastAttempt] = await Promise.all([
    prisma.loginAttempt.count({
      where: { identifier, success: false, createdAt: { gte: windowStart } },
    }),
    prisma.loginAttempt.findFirst({
      where: { identifier, success: false },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const lockoutMinutes = computeLockoutMinutes(failedCount);
  if (lockoutMinutes === 0 || !lastAttempt) {
    return { limited: false };
  }

  const unlocksAt = lastAttempt.createdAt.getTime() + lockoutMinutes * 60_000;
  const remainingMs = unlocksAt - Date.now();
  if (remainingMs <= 0) {
    return { limited: false };
  }

  return { limited: true, retryAfterSeconds: Math.ceil(remainingMs / 1000) };
}

/**
 * Vérifie le rate limit à la fois par compte (email) et par IP, pour se
 * protéger du brute force ciblé comme du spray distribué.
 */
export async function checkRateLimit(
  emailIdentifier: string,
  ip: string,
): Promise<RateLimitResult> {
  const [byEmail, byIp] = await Promise.all([
    checkKey(`email:${emailIdentifier}`),
    checkKey(`ip:${ip}`),
  ]);

  if (byEmail.limited) return byEmail;
  if (byIp.limited) return byIp;
  return { limited: false };
}

export async function recordAttempt(
  emailIdentifier: string,
  ip: string,
  success: boolean,
): Promise<void> {
  const retentionCutoff = new Date(Date.now() - RETENTION_HOURS * 60 * 60_000);

  await prisma.$transaction([
    prisma.loginAttempt.create({
      data: { identifier: `email:${emailIdentifier}`, ip, success },
    }),
    prisma.loginAttempt.create({
      data: { identifier: `ip:${ip}`, ip, success },
    }),
    prisma.loginAttempt.deleteMany({
      where: { createdAt: { lt: retentionCutoff } },
    }),
  ]);
}
