import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EditNoteForm } from "@/components/edit-note-form";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canAccessFolder } from "@/lib/permissions";

export default async function EditNotePage({
  params,
}: {
  params: Promise<{ folderId: string; noteId: string }>;
}) {
  const { folderId, noteId } = await params;
  const session = await auth();
  if (!session?.user) redirect("/login");

  const authorized = await canAccessFolder(session.user.id, folderId, "CONTRIBUTOR");
  if (!authorized) notFound();

  const note = await prisma.note.findUnique({ where: { id: noteId } });
  if (!note || note.folderId !== folderId) notFound();
  if (note.createdById !== session.user.id) notFound();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
      <div>
        <Link
          href={`/folders/${folderId}/notes/${noteId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Retour à la note
        </Link>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">Modifier la note</h1>
      </div>
      <EditNoteForm
        noteId={note.id}
        folderId={folderId}
        initialTitle={note.title}
        initialContent={note.contentMd}
      />
    </div>
  );
}
