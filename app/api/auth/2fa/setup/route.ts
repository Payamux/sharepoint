import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { signLoginTicket, verifyLoginTicket } from "@/lib/login-ticket";
import { generateTotpQrCodeDataUrl, generateTotpSecretBase32 } from "@/lib/totp";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ticket = typeof body?.ticket === "string" ? body.ticket : null;
  if (!ticket) {
    return NextResponse.json({ error: "Ticket manquant." }, { status: 400 });
  }

  const claims = await verifyLoginTicket(ticket).catch(() => null);
  if (!claims || claims.purpose !== "totp-setup") {
    return NextResponse.json({ error: "Session de connexion invalide." }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user || user.status !== "ACTIVE") {
    return NextResponse.json({ error: "Session de connexion invalide." }, { status: 401 });
  }
  if (user.totpEnabledAt) {
    return NextResponse.json({ error: "La 2FA est déjà configurée pour ce compte." }, { status: 400 });
  }

  const secret = generateTotpSecretBase32();
  const [qrDataUrl, newTicket] = await Promise.all([
    generateTotpQrCodeDataUrl(secret, user.email),
    signLoginTicket({ sub: user.id, purpose: "totp-setup", pendingSecret: secret }),
  ]);

  return NextResponse.json({ ticket: newTicket, qrDataUrl, manualKey: secret });
}
