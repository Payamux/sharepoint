"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getActionMeta, logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { signDownloadTicket } from "@/lib/download-ticket";
import { canAccessFolder } from "@/lib/permissions";
import { deleteStoredFile } from "@/lib/storage";

type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Non authentifié.");
  return session.user;
}

const createDownloadLinkSchema = z.object({ fileVersionId: z.string().min(1) });

/** Émet une URL de téléchargement signée à courte durée de vie (60s). */
export async function createDownloadLinkAction(
  input: unknown,
): Promise<ActionResult<{ url: string }>> {
  const user = await requireUser();
  const parsed = createDownloadLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  const version = await prisma.fileVersion.findUnique({
    where: { id: parsed.data.fileVersionId },
    include: { file: true },
  });
  if (!version) return { success: false, error: "Fichier introuvable." };

  const authorized = await canAccessFolder(user.id, version.file.folderId, "VIEWER");
  if (!authorized) return { success: false, error: "Fichier introuvable." };

  const ticket = await signDownloadTicket({ userId: user.id, fileVersionId: version.id });
  return {
    success: true,
    data: { url: `/api/files/download?token=${encodeURIComponent(ticket)}` },
  };
}

const deleteFileSchema = z.object({ fileId: z.string().min(1) });

/** Supprime un fichier logique et toutes ses versions (MANAGER requis). */
export async function deleteFileAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = deleteFileSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  const file = await prisma.file.findUnique({
    where: { id: parsed.data.fileId },
    include: { versions: { select: { storagePath: true } } },
  });
  if (!file) return { success: false, error: "Fichier introuvable." };

  const authorized = await canAccessFolder(user.id, file.folderId, "MANAGER");
  if (!authorized) return { success: false, error: "Fichier introuvable." };

  await prisma.file.delete({ where: { id: file.id } });
  // Le disque n'est nettoyé qu'après la suppression BDD réussie ; en cas
  // d'échec partiel, il ne reste que des fichiers orphelins (pas de fuite
  // d'accès), pas de lignes pointant vers un contenu absent.
  await Promise.all(file.versions.map((v) => deleteStoredFile(v.storagePath)));

  const meta = await getActionMeta();
  await logAudit({
    userId: user.id,
    action: "content.deleted",
    targetType: "File",
    targetId: file.id,
    ...meta,
  });

  revalidatePath(`/folders/${file.folderId}`);
  return { success: true, data: undefined };
}
