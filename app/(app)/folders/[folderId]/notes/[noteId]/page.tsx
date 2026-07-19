import { History, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CommentThread } from "@/components/comment-thread";
import { DeleteNoteDialog } from "@/components/delete-note-dialog";
import { MarkdownPreview } from "@/components/markdown-preview";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  getEffectiveFolderPermission,
  getFolderMembers,
  hasFolderPermission,
} from "@/lib/permissions";

export default async function NotePage({
  params,
}: {
  params: Promise<{ folderId: string; noteId: string }>;
}) {
  const { folderId, noteId } = await params;
  const session = await auth();
  if (!session?.user) redirect("/login");

  const permission = await getEffectiveFolderPermission(session.user.id, folderId);
  if (!permission) notFound();

  const [note, comments, members] = await Promise.all([
    prisma.note.findUnique({
      where: { id: noteId },
      include: {
        createdBy: { select: { name: true } },
        revisions: {
          orderBy: { editedAt: "desc" },
          include: { editedBy: { select: { name: true } } },
        },
      },
    }),
    prisma.comment.findMany({
      where: { noteId },
      orderBy: { createdAt: "asc" },
      include: { author: { select: { name: true } } },
    }),
    getFolderMembers(folderId),
  ]);
  if (!note || note.folderId !== folderId) notFound();

  const canManage = hasFolderPermission(permission, "MANAGER");
  const canContribute = hasFolderPermission(permission, "CONTRIBUTOR");
  const canEdit = note.createdById === session.user.id;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
      <div>
        <Link
          href={`/folders/${folderId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Retour au dossier
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight">{note.title}</h1>
          <div className="flex items-center gap-2">
            {canEdit ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/folders/${folderId}/notes/${noteId}/edit`} />}
              >
                <Pencil /> Éditer
              </Button>
            ) : null}
            {canManage ? (
              <DeleteNoteDialog
                noteId={note.id}
                folderId={folderId}
                noteTitle={note.title}
                trigger={
                  <Button variant="destructive" size="sm">
                    <Trash2 /> Supprimer
                  </Button>
                }
              />
            ) : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Par {note.createdBy.name} · mis à jour le {note.updatedAt.toLocaleString("fr-FR")}
        </p>
      </div>

      <MarkdownPreview content={note.contentMd} />

      {note.revisions.length > 1 ? (
        <details className="rounded-md border p-3 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-medium text-muted-foreground">
            <History className="size-4" />
            Historique des modifications ({note.revisions.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
            {note.revisions.map((revision) => (
              <li key={revision.id}>
                {revision.editedBy.name} · {revision.editedAt.toLocaleString("fr-FR")}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">
          Commentaires ({comments.length})
        </h2>
        <CommentThread
          folderId={folderId}
          noteId={note.id}
          comments={comments}
          members={members}
          canComment={canContribute}
          canManage={canManage}
        />
      </div>
    </div>
  );
}
