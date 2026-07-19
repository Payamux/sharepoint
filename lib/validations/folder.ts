import { z } from "zod";

export const folderNameSchema = z
  .string()
  .trim()
  .min(1, "Le nom du dossier est requis.")
  .max(120, "Le nom du dossier est trop long (120 caractères maximum).");

export const createFolderSchema = z.object({
  name: folderNameSchema,
  parentId: z.string().min(1).nullable(),
});
export type CreateFolderInput = z.infer<typeof createFolderSchema>;

export const renameFolderSchema = z.object({
  folderId: z.string().min(1),
  name: folderNameSchema,
});

export const deleteFolderSchema = z.object({
  folderId: z.string().min(1),
});
