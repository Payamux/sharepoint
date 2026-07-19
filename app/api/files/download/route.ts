import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { verifyDownloadTicket } from "@/lib/download-ticket";
import { prisma } from "@/lib/db";
import { canAccessFolder } from "@/lib/permissions";
import { readDecryptedFile } from "@/lib/storage";

function contentDispositionHeader(filename: string): string {
  const asciiFallback = filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const token = new URL(request.url).searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Lien de téléchargement invalide." }, { status: 400 });
  }

  const claims = await verifyDownloadTicket(token).catch(() => null);
  if (!claims || claims.userId !== session.user.id) {
    return NextResponse.json(
      { error: "Lien de téléchargement invalide ou expiré." },
      { status: 401 },
    );
  }

  const version = await prisma.fileVersion.findUnique({
    where: { id: claims.fileVersionId },
    include: { file: true },
  });
  if (!version) {
    return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
  }

  // Défense en profondeur : la permission a pu être révoquée entre
  // l'émission du ticket (côté serveur) et son utilisation.
  const authorized = await canAccessFolder(session.user.id, version.file.folderId, "VIEWER");
  if (!authorized) {
    return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
  }

  const content = await readDecryptedFile(version.storagePath);

  await logAudit({
    userId: session.user.id,
    action: "file.downloaded",
    targetType: "FileVersion",
    targetId: version.id,
    ...getRequestMeta(request),
  });

  return new NextResponse(new Uint8Array(content), {
    headers: {
      "Content-Type": version.mimeType || "application/octet-stream",
      "Content-Disposition": contentDispositionHeader(version.file.name),
      "Content-Length": String(content.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
