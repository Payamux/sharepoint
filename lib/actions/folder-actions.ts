"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { getActionMeta, logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canAccessFolder } from "@/lib/permissions";
import { createFolderSchema, deleteFolderSchema, renameFolderSchema } from "@/lib/validations/folder";

type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Non authentifié.");
  return session.user;
}

/**
 * Création de dossier :
 * - à la racine (pas de parent) : réservé aux administrateurs
 *   (PROJET.md section 3 : « création de dossiers » est une capacité ADMIN).
 * - en sous-dossier : nécessite MANAGER sur le parent, ou le rôle ADMIN
 *   (action structurelle — ne donne pas accès au contenu existant du
 *   parent, voir lib/permissions.ts).
 * Le créateur reçoit toujours un accès MANAGER explicite sur le nouveau
 * dossier, admin ou non.
 */
export async function createFolderAction(
  input: unknown,
): Promise<ActionResult<{ folderId: string }>> {
  const user = await requireUser();
  const parsed = createFolderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Nom de dossier invalide." };
  const { name, parentId } = parsed.data;

  if (parentId) {
    const parent = await prisma.folder.findUnique({ where: { id: parentId } });
    if (!parent) return { success: false, error: "Dossier parent introuvable." };

    const authorized = user.role === "ADMIN" || (await canAccessFolder(user.id, parentId, "MANAGER"));
    if (!authorized) {
      return { success: false, error: "Vous n'avez pas les droits pour créer un sous-dossier ici." };
    }
  } else if (user.role !== "ADMIN") {
    return { success: false, error: "Seul un administrateur peut créer un dossier racine." };
  }

  const folder = await prisma.folder.create({
    data: { name, parentId, createdById: user.id },
  });

  await prisma.folderAccess.create({
    data: {
      folderId: folder.id,
      userId: user.id,
      permission: "MANAGER",
      grantedById: user.id,
    },
  });

  const meta = await getActionMeta();
  await logAudit({
    userId: user.id,
    action: "folder.created",
    targetType: "Folder",
    targetId: folder.id,
    ...meta,
  });

  revalidatePath("/", "layout");
  return { success: true, data: { folderId: folder.id } };
}

export async function renameFolderAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = renameFolderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { folderId, name } = parsed.data;

  const authorized = await canAccessFolder(user.id, folderId, "MANAGER");
  if (!authorized) return { success: false, error: "Dossier introuvable." };

  await prisma.folder.update({ where: { id: folderId }, data: { name } });

  const meta = await getActionMeta();
  await logAudit({
    userId: user.id,
    action: "folder.renamed",
    targetType: "Folder",
    targetId: folderId,
    ...meta,
  });

  revalidatePath("/", "layout");
  return { success: true, data: undefined };
}

/**
 * Suppression en cascade (fichiers, notes, commentaires, accès, et
 * sous-dossiers via onDelete: Cascade côté schéma) — nécessite MANAGER sur
 * le dossier lui-même.
 */
export async function deleteFolderAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = deleteFolderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { folderId } = parsed.data;

  const authorized = await canAccessFolder(user.id, folderId, "MANAGER");
  if (!authorized) return { success: false, error: "Dossier introuvable." };

  await prisma.folder.delete({ where: { id: folderId } });

  const meta = await getActionMeta();
  await logAudit({
    userId: user.id,
    action: "folder.deleted",
    targetType: "Folder",
    targetId: folderId,
    ...meta,
  });

  revalidatePath("/", "layout");
  return { success: true, data: undefined };
}
