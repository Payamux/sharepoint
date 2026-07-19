"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { getActionMeta, logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { extractMentionHandles, resolveMentions } from "@/lib/mentions";
import { canAccessFolder, getFolderMembers } from "@/lib/permissions";
import { createCommentSchema, deleteCommentSchema } from "@/lib/validations/comment";

type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Non authentifié.");
  return session.user;
}

/**
 * Fil de commentaires par dossier et par fichier/note (PROJET.md section 5).
 * Les mentions @utilisateur sont résolues contre les membres effectifs du
 * dossier uniquement — jamais un utilisateur externe au dossier.
 */
export async function createCommentAction(
  input: unknown,
): Promise<ActionResult<{ commentId: string }>> {
  const user = await requireUser();
  const parsed = createCommentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Requête invalide." };
  }
  const { folderId, fileId, noteId, contentMd } = parsed.data;

  const authorized = await canAccessFolder(user.id, folderId, "CONTRIBUTOR");
  if (!authorized) return { success: false, error: "Dossier introuvable." };

  // Empêche de rattacher un commentaire à un fichier/une note d'un AUTRE
  // dossier en usurpant folderId dans la requête.
  if (fileId) {
    const file = await prisma.file.findUnique({ where: { id: fileId } });
    if (!file || file.folderId !== folderId) {
      return { success: false, error: "Fichier introuvable." };
    }
  }
  if (noteId) {
    const note = await prisma.note.findUnique({ where: { id: noteId } });
    if (!note || note.folderId !== folderId) {
      return { success: false, error: "Note introuvable." };
    }
  }

  const members = await getFolderMembers(folderId);
  const mentioned = resolveMentions(extractMentionHandles(contentMd), members);

  const comment = await prisma.comment.create({
    data: {
      folderId,
      fileId: fileId ?? null,
      noteId: noteId ?? null,
      authorId: user.id,
      contentMd,
      mentions: { create: mentioned.map((m) => ({ userId: m.id })) },
    },
  });

  revalidatePath(`/folders/${folderId}`);
  if (noteId) revalidatePath(`/folders/${folderId}/notes/${noteId}`);

  return { success: true, data: { commentId: comment.id } };
}

/** Suppression réservée à MANAGER ("supprimer tout contenu du dossier"). */
export async function deleteCommentAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = deleteCommentSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  const comment = await prisma.comment.findUnique({ where: { id: parsed.data.commentId } });
  if (!comment) return { success: false, error: "Commentaire introuvable." };

  const authorized = await canAccessFolder(user.id, comment.folderId, "MANAGER");
  if (!authorized) return { success: false, error: "Commentaire introuvable." };

  await prisma.comment.delete({ where: { id: comment.id } });

  const meta = await getActionMeta();
  await logAudit({
    userId: user.id,
    action: "content.deleted",
    targetType: "Comment",
    targetId: comment.id,
    ...meta,
  });

  revalidatePath(`/folders/${comment.folderId}`);
  if (comment.noteId) revalidatePath(`/folders/${comment.folderId}/notes/${comment.noteId}`);

  return { success: true, data: undefined };
}
