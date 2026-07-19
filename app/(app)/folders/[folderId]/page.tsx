import { FileText, FolderIcon, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CommentThread } from "@/components/comment-thread";
import { CreateFolderDialog } from "@/components/create-folder-dialog";
import { DeleteFolderDialog } from "@/components/delete-folder-dialog";
import { FileList } from "@/components/file-list";
import { FileUploadZone } from "@/components/file-upload-zone";
import { RenameFolderDialog } from "@/components/rename-folder-dialog";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  findFolderPath,
  getAccessibleFolderTree,
  getEffectiveFolderPermission,
  getFolderMembers,
  hasFolderPermission,
} from "@/lib/permissions";

export default async function FolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { folderId } = await params;
  const session = await auth();
  if (!session?.user) redirect("/login");

  // Dossier inexistant ou accès refusé : volontairement indiscernables
  // (voir lib/permissions.ts).
  const permission = await getEffectiveFolderPermission(session.user.id, folderId);
  if (!permission) notFound();

  const [folder, subfolders, files, notes, folderComments, members, tree] = await Promise.all([
    prisma.folder.findUnique({ where: { id: folderId } }),
    prisma.folder.findMany({ where: { parentId: folderId }, orderBy: { name: "asc" } }),
    prisma.file.findMany({
      where: { folderId },
      orderBy: { name: "asc" },
      include: {
        versions: {
          orderBy: { version: "desc" },
          include: { uploadedBy: { select: { name: true } } },
        },
        comments: {
          orderBy: { createdAt: "asc" },
          include: { author: { select: { name: true } } },
        },
      },
    }),
    prisma.note.findMany({
      where: { folderId },
      orderBy: { updatedAt: "desc" },
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.comment.findMany({
      where: { folderId, fileId: null, noteId: null },
      orderBy: { createdAt: "asc" },
      include: { author: { select: { name: true } } },
    }),
    getFolderMembers(folderId),
    getAccessibleFolderTree(session.user.id),
  ]);
  if (!folder) notFound();

  const path = findFolderPath(tree, folderId);
  const canManage = hasFolderPermission(permission, "MANAGER");
  const canContribute = hasFolderPermission(permission, "CONTRIBUTOR");

  return (
    <div className="flex flex-col gap-6 p-8">
      <div>
        {path ? (
          <nav className="mb-2 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {path.map((node, index) => (
              <span key={node.id} className="flex items-center gap-1">
                {index > 0 ? <span className="text-muted-foreground/50">/</span> : null}
                {node.id === folderId ? (
                  <span className="text-foreground">{node.name}</span>
                ) : (
                  <Link href={`/folders/${node.id}`} className="hover:underline">
                    {node.name}
                  </Link>
                )}
              </span>
            ))}
          </nav>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <FolderIcon className="size-5 text-muted-foreground" />
            {folder.name}
          </h1>
          {canManage ? (
            <div className="flex items-center gap-2">
              <CreateFolderDialog
                parentId={folder.id}
                trigger={
                  <Button variant="outline" size="sm">
                    <Plus /> Sous-dossier
                  </Button>
                }
              />
              <RenameFolderDialog
                folderId={folder.id}
                currentName={folder.name}
                trigger={
                  <Button variant="outline" size="sm">
                    <Pencil /> Renommer
                  </Button>
                }
              />
              <DeleteFolderDialog
                folderId={folder.id}
                folderName={folder.name}
                trigger={
                  <Button variant="destructive" size="sm">
                    <Trash2 /> Supprimer
                  </Button>
                }
              />
            </div>
          ) : null}
        </div>
      </div>

      {subfolders.length > 0 ? (
        <div>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Sous-dossiers</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {subfolders.map((sub) => (
              <Link
                key={sub.id}
                href={`/folders/${sub.id}`}
                className="flex items-center gap-2 rounded-md border p-3 text-sm hover:bg-muted"
              >
                <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{sub.name}</span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Fichiers</h2>
        <div className="flex flex-col gap-3">
          {canContribute ? <FileUploadZone folderId={folder.id} /> : null}
          <FileList
            files={files}
            canManage={canManage}
            canComment={canContribute}
            folderId={folder.id}
            members={members}
          />
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Notes</h2>
          {canContribute ? (
            <Button
              variant="outline"
              size="sm"
              render={<Link href={`/folders/${folder.id}/notes/new`} />}
            >
              <Plus /> Nouvelle note
            </Button>
          ) : null}
        </div>
        {notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune note.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {notes.map((note) => (
              <Link
                key={note.id}
                href={`/folders/${folder.id}/notes/${note.id}`}
                className="flex items-center gap-2 rounded-md border p-3 text-sm hover:bg-muted"
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate font-medium">{note.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {note.createdBy.name}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">
          Commentaires du dossier ({folderComments.length})
        </h2>
        <CommentThread
          folderId={folder.id}
          comments={folderComments}
          members={members}
          canComment={canContribute}
          canManage={canManage}
        />
      </div>
    </div>
  );
}
