import {
  PermissionMatrix,
  type MatrixFolder,
  type PermissionValue,
} from "@/components/permission-matrix";
import { prisma } from "@/lib/db";

interface FolderRow {
  id: string;
  name: string;
  parentId: string | null;
}

function flattenFolders(folders: FolderRow[]): MatrixFolder[] {
  const childrenByParent = new Map<string | null, FolderRow[]>();
  for (const folder of folders) {
    const siblings = childrenByParent.get(folder.parentId) ?? [];
    siblings.push(folder);
    childrenByParent.set(folder.parentId, siblings);
  }
  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.name.localeCompare(b.name));
  }

  const result: MatrixFolder[] = [];
  function visit(parentId: string | null, depth: number) {
    for (const folder of childrenByParent.get(parentId) ?? []) {
      result.push({ id: folder.id, name: folder.name, depth });
      visit(folder.id, depth + 1);
    }
  }
  visit(null, 0);
  return result;
}

export default async function AdminPermissionsPage() {
  const [folders, users, grants] = await Promise.all([
    prisma.folder.findMany({ select: { id: true, name: true, parentId: true } }),
    prisma.user.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.folderAccess.findMany({
      select: { folderId: true, userId: true, permission: true },
    }),
  ]);

  const access: Record<string, PermissionValue> = {};
  for (const grant of grants) {
    access[`${grant.folderId}:${grant.userId}`] = grant.permission;
  }

  return (
    <div className="flex flex-col gap-6 p-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Permissions</h1>
        <p className="text-sm text-muted-foreground">
          Attribution des accès par dossier et par utilisateur. Un accès accordé sur un dossier
          s&apos;hérite par ses sous-dossiers, sauf attribution spécifique.
        </p>
      </div>
      <PermissionMatrix folders={flattenFolders(folders)} users={users} access={access} />
    </div>
  );
}
