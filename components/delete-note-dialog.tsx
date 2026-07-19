"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { deleteNoteAction } from "@/lib/actions/note-actions";

interface DeleteNoteDialogProps {
  noteId: string;
  folderId: string;
  noteTitle: string;
  trigger: ReactNode;
}

export function DeleteNoteDialog({ noteId, folderId, noteTitle, trigger }: DeleteNoteDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleDelete() {
    setError(null);
    setLoading(true);
    try {
      const result = await deleteNoteAction({ noteId });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.push(`/folders/${folderId}`);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger as React.ReactElement} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Supprimer « {noteTitle} » ?</DialogTitle>
          <DialogDescription>
            La note et son historique de modifications seront définitivement supprimés. Cette
            action est irréversible.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant="destructive" disabled={loading} onClick={handleDelete}>
            {loading ? "Suppression…" : "Supprimer définitivement"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
