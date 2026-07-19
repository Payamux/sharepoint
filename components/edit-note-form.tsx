"use client";

import { useRouter } from "next/navigation";
import { NoteEditor } from "@/components/note-editor";
import { updateNoteAction } from "@/lib/actions/note-actions";

interface EditNoteFormProps {
  noteId: string;
  folderId: string;
  initialTitle: string;
  initialContent: string;
}

export function EditNoteForm({ noteId, folderId, initialTitle, initialContent }: EditNoteFormProps) {
  const router = useRouter();

  return (
    <NoteEditor
      initialTitle={initialTitle}
      initialContent={initialContent}
      submitLabel="Enregistrer"
      onSubmit={async ({ title, contentMd }) => {
        const result = await updateNoteAction({ noteId, title, contentMd });
        if (!result.success) return { error: result.error };
        router.push(`/folders/${folderId}/notes/${noteId}`);
        router.refresh();
      }}
    />
  );
}
