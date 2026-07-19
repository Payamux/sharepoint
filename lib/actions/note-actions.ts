"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { getActionMeta, logAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canAccessFolder } from "@/lib/permissions";
import { createNoteSchema, deleteNoteSchema, updateNoteSchema } from "@/lib/validations/note";

type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Non authentifié.");
  return session.user;
}

export async function createNoteAction(
  input: unknown,
): Promise<ActionResult<{ noteId: string }>> {
  const user = await requireUser();
  const parsed = createNoteSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { folderId, title, contentMd } = parsed.data;

  const authorized = await canAccessFolder(user.id, folderId, "CONTRIBUTOR");
  if (!authorized) return { success: false, error: "Dossier introuvable." };

  const note = await prisma.note.create({
    data: {
      folderId,
      title,
      contentMd,
      createdById: user.id,
      revisions: { create: { contentMd, editedById: user.id } },
    },
  });

  revalidatePath(`/folders/${folderId}`);
  return { success: true, data: { noteId: note.id } };
}

/**
 * "créer/éditer SES notes" (PROJET.md section 3) : seul l'auteur peut
 * modifier le contenu de sa note — y compris pour un MANAGER, dont la
 * capacité supplémentaire est la suppression, pas l'édition du contenu
 * d'autrui. Chaque modification ajoute une NoteRevision (historique
 * "qui, quand" exigé en section 5).
 */
export async function updateNoteAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = updateNoteSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { noteId, title, contentMd } = parsed.data;

  const note = await prisma.note.findUnique({ where: { id: noteId } });
  if (!note) return { success: false, error: "Note introuvable." };

  const authorized = await canAccessFolder(user.id, note.folderId, "CONTRIBUTOR");
  if (!authorized) return { success: false, error: "Note introuvable." };

  if (note.createdById !== user.id) {
    return { success: false, error: "Vous ne pouvez modifier que vos propres notes." };
  }

  await prisma.$transaction([
    prisma.note.update({ where: { id: noteId }, data: { title, contentMd } }),
    prisma.noteRevision.create({ data: { noteId, contentMd, editedById: user.id } }),
  ]);

  revalidatePath(`/folders/${note.folderId}/notes/${noteId}`);
  return { success: true, data: undefined };
}

/** Suppression réservée à MANAGER ("supprimer tout contenu du dossier"). */
export async function deleteNoteAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = deleteNoteSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  const note = await prisma.note.findUnique({ where: { id: parsed.data.noteId } });
  if (!note) return { success: false, error: "Note introuvable." };

  const authorized = await canAccessFolder(user.id, note.folderId, "MANAGER");
  if (!authorized) return { success: false, error: "Note introuvable." };

  await prisma.note.delete({ where: { id: note.id } });

  const meta = await getActionMeta();
  await logAudit({
    userId: user.id,
    action: "content.deleted",
    targetType: "Note",
    targetId: note.id,
    ...meta,
  });

  revalidatePath(`/folders/${note.folderId}`);
  return { success: true, data: undefined };
}
