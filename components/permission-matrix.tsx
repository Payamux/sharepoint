"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { revokeFolderAccessAction, setFolderAccessAction } from "@/lib/actions/permission-actions";

export interface MatrixFolder {
  id: string;
  name: string;
  depth: number;
}

export interface MatrixUser {
  id: string;
  name: string;
}

export type PermissionValue = "NONE" | "VIEWER" | "CONTRIBUTOR" | "MANAGER";

const LABELS: Record<PermissionValue, string> = {
  NONE: "—",
  VIEWER: "Lecteur",
  CONTRIBUTOR: "Contributeur",
  MANAGER: "Gestionnaire",
};

interface PermissionMatrixProps {
  folders: MatrixFolder[];
  users: MatrixUser[];
  access: Record<string, PermissionValue>;
}

export function PermissionMatrix({ folders, users, access }: PermissionMatrixProps) {
  const router = useRouter();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [localAccess, setLocalAccess] = useState(access);

  async function handleChange(folderId: string, userId: string, value: PermissionValue) {
    const key = `${folderId}:${userId}`;
    const previous = localAccess[key] ?? "NONE";
    setPendingKey(key);
    setLocalAccess((prev) => ({ ...prev, [key]: value }));

    const result =
      value === "NONE"
        ? await revokeFolderAccessAction({ folderId, userId })
        : await setFolderAccessAction({ folderId, userId, permission: value });

    if (!result.success) {
      setLocalAccess((prev) => ({ ...prev, [key]: previous }));
    } else {
      router.refresh();
    }
    setPendingKey(null);
  }

  if (folders.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun dossier.</p>;
  }
  if (users.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun utilisateur actif.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="sticky left-0 z-10 min-w-[12rem] bg-muted/50 p-2 text-left font-medium">
              Dossier
            </th>
            {users.map((user) => (
              <th key={user.id} className="min-w-[9rem] p-2 text-left font-medium">
                {user.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {folders.map((folder) => (
            <tr key={folder.id} className="border-b last:border-0">
              <td className="sticky left-0 z-10 bg-background p-2">
                <span
                  className="block truncate"
                  style={{ paddingLeft: `${folder.depth * 14}px` }}
                  title={folder.name}
                >
                  {folder.name}
                </span>
              </td>
              {users.map((user) => {
                const key = `${folder.id}:${user.id}`;
                const value = localAccess[key] ?? "NONE";
                return (
                  <td key={user.id} className="p-2">
                    <Select
                      value={value}
                      onValueChange={(v) => handleChange(folder.id, user.id, v as PermissionValue)}
                      disabled={pendingKey === key}
                    >
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue>{LABELS[value]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(LABELS) as PermissionValue[]).map((option) => (
                          <SelectItem key={option} value={option}>
                            {LABELS[option]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
