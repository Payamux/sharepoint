import { z } from "zod";

export const commentContentSchema = z
  .string()
  .trim()
  .min(1, "Le commentaire ne peut pas être vide.")
  .max(5000, "Le commentaire est trop long.");

export const createCommentSchema = z
  .object({
    folderId: z.string().min(1),
    fileId: z.string().min(1).nullable().optional(),
    noteId: z.string().min(1).nullable().optional(),
    contentMd: commentContentSchema,
  })
  .refine((data) => !(data.fileId && data.noteId), {
    message: "Un commentaire ne peut cibler à la fois un fichier et une note.",
  });

export const deleteCommentSchema = z.object({ commentId: z.string().min(1) });
