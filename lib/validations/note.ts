import { z } from "zod";

export const noteTitleSchema = z.string().trim().min(1, "Le titre est requis.").max(200);
export const noteContentSchema = z.string().max(100_000, "La note est trop longue.");

export const createNoteSchema = z.object({
  folderId: z.string().min(1),
  title: noteTitleSchema,
  contentMd: noteContentSchema,
});

export const updateNoteSchema = z.object({
  noteId: z.string().min(1),
  title: noteTitleSchema,
  contentMd: noteContentSchema,
});

export const deleteNoteSchema = z.object({
  noteId: z.string().min(1),
});
