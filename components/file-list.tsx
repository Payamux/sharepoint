"use client";

import { Download, FileIcon, History, MessageSquare, Trash2 } from "lucide-react";
import { useState } from "react";
import { CommentThread, type CommentInfo, type CommentMember } from "@/components/comment-thread";
import { DeleteFileDialog } from "@/components/delete-file-dialog";
import { Button } from "@/components/ui/button";
import { createDownloadLinkAction } from "@/lib/actions/file-actions";

export interface FileVersionInfo {
  id: string;
  version: number;
  size: number;
  createdAt: Date;
  uploadedBy: { name: string };
}

export interface FileInfo {
  id: string;
  name: string;
  versions: FileVersionInfo[];
  comments: CommentInfo[];
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

interface FileListProps {
  files: FileInfo[];
  canManage: boolean;
  canComment: boolean;
  folderId: string;
  members: CommentMember[];
}

export function FileList({ files, canManage, canComment, folderId, members }: FileListProps) {
  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun fichier.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          canManage={canManage}
          canComment={canComment}
          folderId={folderId}
          members={members}
        />
      ))}
    </div>
  );
}

function FileRow({
  file,
  canManage,
  canComment,
  folderId,
  members,
}: {
  file: FileInfo;
  canManage: boolean;
  canComment: boolean;
  folderId: string;
  members: CommentMember[];
}) {
  const [panel, setPanel] = useState<"none" | "history" | "comments">("none");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const latest = file.versions[0];

  async function handleDownload(versionId: string) {
    setDownloadingId(versionId);
    try {
      const result = await createDownloadLinkAction({ fileVersionId: versionId });
      if (result.success) {
        window.location.href = result.data.url;
      }
    } finally {
      setDownloadingId(null);
    }
  }

  function togglePanel(next: "history" | "comments") {
    setPanel((current) => (current === next ? "none" : next));
  }

  return (
    <div className="rounded-md border">
      <div className="flex items-center justify-between gap-3 p-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileIcon className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground">
              v{latest.version} · {formatSize(latest.size)} · {latest.uploadedBy.name}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {file.versions.length > 1 ? (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => togglePanel("history")}
              aria-label="Historique des versions"
            >
              <History />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => togglePanel("comments")}
            aria-label="Commentaires"
          >
            <MessageSquare />
            {file.comments.length > 0 ? (
              <span className="ml-0.5 text-xs">{file.comments.length}</span>
            ) : null}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={downloadingId === latest.id}
            onClick={() => handleDownload(latest.id)}
            aria-label="Télécharger"
          >
            <Download />
          </Button>
          {canManage ? (
            <DeleteFileDialog
              fileId={file.id}
              fileName={file.name}
              trigger={
                <Button variant="ghost" size="icon-sm" aria-label="Supprimer">
                  <Trash2 />
                </Button>
              }
            />
          ) : null}
        </div>
      </div>

      {panel === "history" ? (
        <div className="border-t bg-muted/30 px-3 py-2">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Historique des versions</p>
          <ul className="flex flex-col gap-1">
            {file.versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate">
                  v{v.version} · {formatSize(v.size)} · {v.uploadedBy.name} ·{" "}
                  {v.createdAt.toLocaleString("fr-FR")}
                </span>
                <button
                  type="button"
                  disabled={downloadingId === v.id}
                  className="shrink-0 text-primary hover:underline"
                  onClick={() => handleDownload(v.id)}
                >
                  Télécharger
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {panel === "comments" ? (
        <div className="border-t bg-muted/30 p-3">
          <CommentThread
            folderId={folderId}
            fileId={file.id}
            comments={file.comments}
            members={members}
            canComment={canComment}
            canManage={canManage}
          />
        </div>
      ) : null}
    </div>
  );
}
