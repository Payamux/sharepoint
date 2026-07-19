"use client";

import { ChevronRight, FolderIcon, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CreateFolderDialog } from "@/components/create-folder-dialog";
import { cn } from "@/lib/utils";
import type { FolderTreeNode } from "@/lib/permissions";

interface FolderTreeProps {
  nodes: FolderTreeNode[];
  isAdmin: boolean;
}

export function FolderTree({ nodes, isAdmin }: FolderTreeProps) {
  return (
    <nav className="flex flex-col gap-1 p-3">
      <div className="mb-1 flex items-center justify-between px-2">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Dossiers
        </span>
        {isAdmin ? (
          <CreateFolderDialog
            parentId={null}
            trigger={
              <Button variant="ghost" size="icon-xs" aria-label="Nouveau dossier">
                <Plus />
              </Button>
            }
          />
        ) : null}
      </div>
      {nodes.length === 0 ? (
        <p className="px-2 text-sm text-muted-foreground">Aucun dossier accessible.</p>
      ) : (
        nodes.map((node) => <FolderTreeItem key={node.id} node={node} depth={0} />)
      )}
    </nav>
  );
}

function FolderTreeItem({ node, depth }: { node: FolderTreeNode; depth: number }) {
  const pathname = usePathname();
  const isActive = pathname === `/folders/${node.id}`;
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-md text-sm",
          isActive ? "bg-accent text-accent-foreground" : "hover:bg-muted",
        )}
        style={{ paddingLeft: `${depth * 14}px` }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={cn(
            "flex size-6 shrink-0 items-center justify-center text-muted-foreground",
            !hasChildren && "invisible",
          )}
          aria-label={expanded ? "Réduire" : "Développer"}
          tabIndex={hasChildren ? 0 : -1}
        >
          <ChevronRight className={cn("size-3.5 transition-transform", expanded && "rotate-90")} />
        </button>
        <Link
          href={`/folders/${node.id}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-2"
        >
          <FolderIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{node.name}</span>
        </Link>
      </div>
      {hasChildren && expanded ? (
        <div>
          {node.children.map((child) => (
            <FolderTreeItem key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
