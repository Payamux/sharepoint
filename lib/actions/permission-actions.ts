"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getActionMeta, logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";

type ActionResult = { success: true } | { success: false; error: string };

/**
 * "Permissions par dossier (attribuées par un admin, par utilisateur)"
 * (PROJET.md section 3) : contrairement à l'accès au contenu des dossiers
 * (lib/permissions.ts), l'attribution des droits est une capacité globale
 * ADMIN, indépendante de tout FolderAccess que l'admin possède lui-même.
 */
async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    throw new Error("Accès refusé.");
  }
  return session.user;
}

const setFolderAccessSchema = z.object({
  folderId: z.string().min(1),
  userId: z.string().min(1),
  permission: z.enum(["VIEWER", "CONTRIBUTOR", "MANAGER"]),
});

export async function setFolderAccessAction(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = setFolderAccessSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { folderId, userId, permission } = parsed.data;

  const [folder, user] = await Promise.all([
    prisma.folder.findUnique({ where: { id: folderId } }),
    prisma.user.findUnique({ where: { id: userId } }),
  ]);
  if (!folder) return { success: false, error: "Dossier introuvable." };
  if (!user || user.status === "DELETED") {
    return { success: false, error: "Utilisateur introuvable." };
  }

  await prisma.folderAccess.upsert({
    where: { folderId_userId: { folderId, userId } },
    create: { folderId, userId, permission, grantedById: admin.id },
    update: { permission, grantedById: admin.id, grantedAt: new Date() },
  });

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "folder.access_granted",
    targetType: "FolderAccess",
    targetId: `${folderId}:${userId}`,
    ...meta,
  });

  revalidatePath("/admin/permissions");
  return { success: true };
}

const revokeFolderAccessSchema = z.object({
  folderId: z.string().min(1),
  userId: z.string().min(1),
});

export async function revokeFolderAccessAction(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = revokeFolderAccessSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { folderId, userId } = parsed.data;

  const existing = await prisma.folderAccess.findUnique({
    where: { folderId_userId: { folderId, userId } },
  });
  if (!existing) return { success: true };

  await prisma.folderAccess.delete({ where: { id: existing.id } });

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "folder.access_revoked",
    targetType: "FolderAccess",
    targetId: `${folderId}:${userId}`,
    ...meta,
  });

  revalidatePath("/admin/permissions");
  return { success: true };
}
