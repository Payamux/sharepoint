"use client";

import { useRouter } from "next/navigation";
import { NoteEditor } from "@/components/note-editor";
import { createNoteAction } from "@/lib/actions/note-actions";

export function CreateNoteForm({ folderId }: { folderId: string }) {
  const router = useRouter();

  return (
    <NoteEditor
      submitLabel="Créer la note"
      onSubmit={async ({ title, contentMd }) => {
        const result = await createNoteAction({ folderId, title, contentMd });
        if (!result.success) return { error: result.error };
        router.push(`/folders/${folderId}/notes/${result.data.noteId}`);
        router.refresh();
      }}
    />
  );
}
