"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MarkdownPreview } from "@/components/markdown-preview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createCommentAction, deleteCommentAction } from "@/lib/actions/comment-actions";
import { mentionHandle } from "@/lib/mentions";

export interface CommentInfo {
  id: string;
  contentMd: string;
  createdAt: Date;
  author: { name: string };
}

export interface CommentMember {
  name: string;
  email: string;
}

interface CommentThreadProps {
  folderId: string;
  fileId?: string;
  noteId?: string;
  comments: CommentInfo[];
  members: CommentMember[];
  canComment: boolean;
  canManage: boolean;
}

export function CommentThread({
  folderId,
  fileId,
  noteId,
  comments,
  members,
  canComment,
  canManage,
}: CommentThreadProps) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await createCommentAction({ folderId, fileId, noteId, contentMd: content });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setContent("");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(commentId: string) {
    if (!window.confirm("Supprimer ce commentaire ?")) return;
    await deleteCommentAction({ commentId });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun commentaire.</p>
        ) : (
          comments.map((comment) => (
            <div key={comment.id} className="rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{comment.author.name}</p>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {comment.createdAt.toLocaleString("fr-FR")}
                  </span>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(comment.id)}
                      className="text-xs text-destructive hover:underline"
                    >
                      Supprimer
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="mt-1 text-sm">
                <MarkdownPreview content={comment.contentMd} />
              </div>
            </div>
          ))
        )}
      </div>

      {canComment ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-2">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <Textarea
            required
            rows={3}
            placeholder="Écrire un commentaire… (@nom pour mentionner un membre du dossier)"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          {members.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Mentionner : {members.map((m) => `@${mentionHandle(m.email)}`).join(", ")}
            </p>
          ) : null}
          <Button type="submit" size="sm" disabled={loading} className="w-fit">
            {loading ? "Envoi…" : "Commenter"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
