import { NextResponse } from "next/server";
import { scanBuffer } from "@/lib/antivirus";
import { auth } from "@/lib/auth";
import { getRequestMeta, logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { validateFileContent } from "@/lib/file-validation";
import { canAccessFolder } from "@/lib/permissions";
import { saveEncryptedFile } from "@/lib/storage";

const MAX_FILE_SIZE_MB = Number(process.env.FILE_MAX_SIZE_MB ?? 100);
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ folderId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { folderId } = await params;

  // Upload = capacité CONTRIBUTOR. 404 (pas 403) si accès refusé ou dossier
  // inexistant — indiscernables (voir lib/permissions.ts).
  const authorized = await canAccessFolder(session.user.id, folderId, "CONTRIBUTOR");
  if (!authorized) {
    return NextResponse.json({ error: "Dossier introuvable." }, { status: 404 });
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "Aucun fichier fourni." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "Le fichier est vide." }, { status: 400 });
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: `Le fichier dépasse la taille maximale autorisée (${MAX_FILE_SIZE_MB} Mo).` },
      { status: 413 },
    );
  }

  const name = file.name.trim().slice(0, 255);
  if (!name) {
    return NextResponse.json({ error: "Nom de fichier invalide." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  const validation = await validateFileContent(name, buffer);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.reason }, { status: 400 });
  }

  const scanResult = await scanBuffer(buffer);
  if (!scanResult.clean) {
    return NextResponse.json({ error: scanResult.reason }, { status: 400 });
  }

  const { storagePath, checksum } = await saveEncryptedFile(buffer);

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.file.findUnique({
      where: { folderId_name: { folderId, name } },
      include: { versions: { orderBy: { version: "desc" }, take: 1 } },
    });

    const logicalFile = existing ?? (await tx.file.create({ data: { folderId, name } }));
    const nextVersion = (existing?.versions[0]?.version ?? 0) + 1;

    const version = await tx.fileVersion.create({
      data: {
        fileId: logicalFile.id,
        version: nextVersion,
        storagePath,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        checksum,
        uploadedById: session.user.id,
      },
    });

    return { file: logicalFile, version };
  });

  await logAudit({
    userId: session.user.id,
    action: "file.uploaded",
    targetType: "File",
    targetId: result.file.id,
    ...getRequestMeta(request),
  });

  return NextResponse.json({ fileId: result.file.id, version: result.version.version });
}
