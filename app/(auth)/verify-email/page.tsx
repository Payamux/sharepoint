import Link from "next/link";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { sendPendingAccountNotification } from "@/lib/email";

interface VerifyResult {
  ok: boolean;
  message: string;
}

async function verifyToken(token: string | undefined): Promise<VerifyResult> {
  if (!token) {
    return { ok: false, message: "Lien de vérification invalide." };
  }

  const record = await prisma.verificationToken.findUnique({ where: { token } });
  if (!record || record.expires < new Date()) {
    if (record) {
      await prisma.verificationToken.delete({ where: { token } }).catch(() => {});
    }
    return { ok: false, message: "Ce lien de vérification est invalide ou a expiré." };
  }

  const user = await prisma.user.findUnique({ where: { email: record.identifier } });
  if (!user) {
    await prisma.verificationToken.delete({ where: { token } }).catch(() => {});
    return { ok: false, message: "Lien de vérification invalide." };
  }

  if (!user.emailVerified) {
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } }),
      prisma.verificationToken.delete({ where: { token } }),
    ]);

    await logAudit({
      userId: user.id,
      action: "auth.email_verified",
      targetType: "User",
      targetId: user.id,
    });

    const admins = await prisma.user.findMany({
      where: { role: "ADMIN", status: "ACTIVE" },
      select: { email: true },
    });
    await sendPendingAccountNotification(
      admins.map((a) => a.email),
      user.email,
      `${process.env.APP_URL}/admin/accounts`,
    );
  } else {
    await prisma.verificationToken.delete({ where: { token } }).catch(() => {});
  }

  return {
    ok: true,
    message:
      "Votre email a été vérifié. Votre compte est maintenant en attente d'approbation par un administrateur.",
  };
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const result = await verifyToken(token);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{result.ok ? "Email vérifié" : "Lien invalide"}</CardTitle>
        <CardDescription>{result.message}</CardDescription>
      </CardHeader>
      <CardFooter>
        <Link href="/login" className="text-sm text-primary underline-offset-4 hover:underline">
          Retour à la connexion
        </Link>
      </CardFooter>
    </Card>
  );
}
