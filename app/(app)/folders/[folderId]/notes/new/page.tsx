import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CreateNoteForm } from "@/components/create-note-form";
import { auth } from "@/lib/auth";
import { canAccessFolder } from "@/lib/permissions";

export default async function NewNotePage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { folderId } = await params;
  const session = await auth();
  if (!session?.user) redirect("/login");

  const authorized = await canAccessFolder(session.user.id, folderId, "CONTRIBUTOR");
  if (!authorized) notFound();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
      <div>
        <Link
          href={`/folders/${folderId}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Retour au dossier
        </Link>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">Nouvelle note</h1>
      </div>
      <CreateNoteForm folderId={folderId} />
    </div>
  );
}
