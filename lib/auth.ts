import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { decryptSecret, generateSecureToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { verifyLoginTicket } from "@/lib/login-ticket";
import { checkRateLimit, recordAttempt } from "@/lib/rate-limit";
import { consumeRecoveryCode } from "@/lib/recovery-codes";
import { verifyTotpCode } from "@/lib/totp";

const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
const SESSION_UPDATE_AGE_SECONDS = 5 * 60;

class InvalidCredentialsError extends CredentialsSignin {
  code = "invalid_credentials";
}

class RateLimitedError extends CredentialsSignin {
  code = "rate_limited";
}

const authorizeSchema = z.discriminatedUnion("flow", [
  z.object({
    flow: z.literal("code"),
    ticket: z.string().min(1),
    code: z.string().trim().regex(/^\d{6}$/),
  }),
  z.object({
    flow: z.literal("recovery"),
    ticket: z.string().min(1),
    recoveryCode: z.string().trim().min(1),
  }),
]);

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    // Le Credentials provider n'est pas compatible avec la stratégie
    // "database" d'Auth.js. La révocation immédiate (suspension de compte,
    // reset de mot de passe) est implémentée par-dessus via notre propre
    // table Session, vérifiée et prolongée à chaque requête dans jwt().
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
  },
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-secureshare.session"
          : "secureshare.session",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  providers: [
    Credentials({
      credentials: {
        flow: { label: "flow" },
        ticket: { label: "ticket" },
        code: { label: "code" },
        recoveryCode: { label: "recoveryCode" },
      },
      async authorize(rawCredentials, request) {
        const parsed = authorizeSchema.safeParse(rawCredentials);
        if (!parsed.success) throw new InvalidCredentialsError();

        const claims = await verifyLoginTicket(parsed.data.ticket).catch(() => null);
        if (!claims || claims.purpose !== "totp-verify") {
          throw new InvalidCredentialsError();
        }

        const user = await prisma.user.findUnique({ where: { id: claims.sub } });
        if (!user || user.status !== "ACTIVE" || !user.totpSecret || !user.totpEnabledAt) {
          throw new InvalidCredentialsError();
        }

        const forwardedFor = request.headers.get("x-forwarded-for");
        const ip = forwardedFor?.split(",")[0]?.trim() || "unknown";
        const rateLimitKey = `2fa:${user.id}`;

        const rateLimit = await checkRateLimit(rateLimitKey, ip);
        if (rateLimit.limited) throw new RateLimitedError();

        const ok =
          parsed.data.flow === "code"
            ? verifyTotpCode(
                decryptSecret(user.totpSecret, "TOTP_ENCRYPTION_KEY"),
                parsed.data.code,
                user.email,
              )
            : await consumeRecoveryCode(user.id, parsed.data.recoveryCode);

        await recordAttempt(rateLimitKey, ip, ok);
        if (!ok) throw new InvalidCredentialsError();

        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        const dbSession = await prisma.session.create({
          data: {
            sessionToken: generateSecureToken(),
            userId: user.id,
            expires: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
          },
        });
        return { ...token, sid: dbSession.id, uid: user.id };
      }

      if (!token.sid) return null;

      const dbSession = await prisma.session.findUnique({ where: { id: token.sid } });
      if (!dbSession || dbSession.expires.getTime() < Date.now()) {
        return null;
      }

      // Expiration glissante : toute requête authentifiée prolonge la
      // session de 8h (exigence "8h d'inactivité").
      await prisma.session.update({
        where: { id: dbSession.id },
        data: { expires: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000) },
      });

      return token;
    },
    async session({ session, token }) {
      if (!token.uid) return session;

      const dbUser = await prisma.user.findUnique({ where: { id: token.uid } });
      if (!dbUser || dbUser.status !== "ACTIVE") return session;

      session.user = {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        status: dbUser.status,
        emailVerified: dbUser.emailVerified,
        image: dbUser.image,
      };
      return session;
    },
  },
  events: {
    // Sans ce hook, la ligne Session en base resterait valide jusqu'à son
    // expiration naturelle même après une déconnexion explicite.
    async signOut(message) {
      const sid = "token" in message ? message.token?.sid : undefined;
      if (sid) {
        await prisma.session.delete({ where: { id: sid } }).catch(() => {});
      }
    },
  },
});

/** Révoque immédiatement toutes les sessions actives d'un utilisateur. */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}
