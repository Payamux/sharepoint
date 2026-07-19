/**
 * Source unique de vérité pour l'autorisation d'accès aux dossiers
 * (PROJET.md section 3). Toute route ou Server Action qui lit ou modifie le
 * contenu d'un dossier (fichiers, notes, commentaires) DOIT passer par ce
 * module — jamais de vérification de permission dupliquée ailleurs.
 *
 * Règles :
 * - Deny by default : `getEffectiveFolderPermission` renvoie `null` si aucun
 *   accès explicite n'existe, y compris pour le rôle ADMIN (voir plus bas).
 * - Héritage : une permission accordée sur un dossier s'applique à ses
 *   sous-dossiers, sauf si un accès plus spécifique existe sur un dossier
 *   descendant (le plus proche ancêtre avec un accès explicite l'emporte).
 * - Un utilisateur sans accès à un dossier ne doit jamais pouvoir distinguer
 *   « dossier inexistant » de « accès refusé » — les appelants doivent
 *   traiter `null`/`false` en renvoyant un 404, jamais un 403.
 *
 * Le rôle global ADMIN ne contourne PAS ces règles : il donne accès à
 * l'administration (comptes, création de dossiers, attribution des droits,
 * audit — voir lib/actions/admin-actions.ts), pas au contenu des dossiers.
 * Un admin qui crée un dossier reçoit une FolderAccess MANAGER explicite
 * comme n'importe quel utilisateur (voir la logique de création de dossier,
 * étape 4) ; en dehors de ça, "aucun accès sans permission explicite"
 * s'applique aussi à lui.
 */
import type { FolderPermission } from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/db";

const PERMISSION_RANK: Record<FolderPermission, number> = {
  VIEWER: 1,
  CONTRIBUTOR: 2,
  MANAGER: 3,
};

/** Le folderId d'un dossier ne peut pas remonter indéfiniment ; garde-fou
 * défensif contre une chaîne parentId corrompue/cyclique. */
const MAX_ANCESTOR_DEPTH = 100;

/** effective >= required dans la hiérarchie VIEWER < CONTRIBUTOR < MANAGER. */
export function hasFolderPermission(
  effective: FolderPermission | null,
  required: FolderPermission,
): boolean {
  if (!effective) return false;
  return PERMISSION_RANK[effective] >= PERMISSION_RANK[required];
}

/**
 * Résout la permission effective d'un utilisateur sur un dossier, en
 * remontant la chaîne des ancêtres jusqu'au premier accès explicite
 * rencontré. Renvoie `null` si le dossier n'existe pas ou si aucun ancêtre
 * (jusqu'à la racine) n'accorde d'accès.
 */
export async function getEffectiveFolderPermission(
  userId: string,
  folderId: string,
): Promise<FolderPermission | null> {
  let currentFolderId: string | null = folderId;

  for (let depth = 0; currentFolderId && depth < MAX_ANCESTOR_DEPTH; depth++) {
    const access: { permission: FolderPermission } | null = await prisma.folderAccess.findUnique({
      where: { folderId_userId: { folderId: currentFolderId, userId } },
      select: { permission: true },
    });
    const folderRow: { parentId: string | null } | null = await prisma.folder.findUnique({
      where: { id: currentFolderId },
      select: { parentId: true },
    });

    // Le dossier de départ n'existe pas : indiscernable d'un accès refusé.
    if (depth === 0 && !folderRow) return null;

    if (access) return access.permission;
    currentFolderId = folderRow?.parentId ?? null;
  }

  return null;
}

/** Convenience combinant résolution + vérification de seuil. */
export async function canAccessFolder(
  userId: string,
  folderId: string,
  required: FolderPermission,
): Promise<boolean> {
  const effective = await getEffectiveFolderPermission(userId, folderId);
  return hasFolderPermission(effective, required);
}

// ---------------------------------------------------------------------------
// Arborescence accessible (sidebar)
// ---------------------------------------------------------------------------

export interface FolderTreeNode {
  id: string;
  name: string;
  parentId: string | null;
  permission: FolderPermission;
  children: FolderTreeNode[];
}

interface FolderRow {
  id: string;
  name: string;
  parentId: string | null;
}

interface GrantRow {
  folderId: string;
  permission: FolderPermission;
}

/**
 * Calcule, en mémoire, l'arborescence des dossiers accessibles à partir de
 * la liste complète des dossiers et des accès directs d'un utilisateur. Un
 * dossier est accessible s'il est lui-même accordé, ou descendant (à
 * n'importe quelle profondeur) d'un dossier accordé ; sa permission
 * effective est celle de l'accès explicite le plus proche dans sa chaîne
 * d'ancêtres (lui-même en priorité — c'est la règle d'override).
 *
 * Si l'utilisateur a accès à un dossier sans avoir accès à son parent réel
 * (ex. accès accordé uniquement sur un sous-dossier), ce dossier devient un
 * nœud racine dans l'arborescence renvoyée — il n'y a pas de « trou »
 * visible dans l'arbre.
 *
 * Exportée séparément de `getAccessibleFolderTree` pour être testée sans
 * dépendance à Prisma.
 */
export function buildAccessibleFolderTree(
  allFolders: FolderRow[],
  grants: GrantRow[],
): FolderTreeNode[] {
  if (grants.length === 0) return [];

  const grantMap = new Map(grants.map((g) => [g.folderId, g.permission]));
  const folderById = new Map(allFolders.map((f) => [f.id, f]));
  const childrenByParent = new Map<string | null, FolderRow[]>();
  for (const folder of allFolders) {
    const siblings = childrenByParent.get(folder.parentId) ?? [];
    siblings.push(folder);
    childrenByParent.set(folder.parentId, siblings);
  }

  const effectivePermission = new Map<string, FolderPermission>();

  function visit(folder: FolderRow, inherited: FolderPermission) {
    const effective = grantMap.get(folder.id) ?? inherited;
    effectivePermission.set(folder.id, effective);
    for (const child of childrenByParent.get(folder.id) ?? []) {
      visit(child, effective);
    }
  }

  for (const [folderId, permission] of grantMap) {
    const folder = folderById.get(folderId);
    if (folder && !effectivePermission.has(folderId)) {
      visit(folder, permission);
    }
  }

  // Regroupe les dossiers accessibles par parent "affiché" : le parent réel
  // s'il est lui aussi accessible, sinon racine de la vue (voir la note
  // ci-dessus sur les accès accordés en profondeur sans accès au parent).
  const displayChildrenByParent = new Map<string | null, FolderRow[]>();
  for (const folder of allFolders) {
    if (!effectivePermission.has(folder.id)) continue;
    const parentAccessible = folder.parentId !== null && effectivePermission.has(folder.parentId);
    const displayParentId = parentAccessible ? folder.parentId : null;
    const siblings = displayChildrenByParent.get(displayParentId) ?? [];
    siblings.push(folder);
    displayChildrenByParent.set(displayParentId, siblings);
  }

  function buildNodes(parentId: string | null): FolderTreeNode[] {
    return (displayChildrenByParent.get(parentId) ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((folder) => ({
        id: folder.id,
        name: folder.name,
        parentId: folder.parentId,
        permission: effectivePermission.get(folder.id) as FolderPermission,
        children: buildNodes(folder.id),
      }));
  }

  return buildNodes(null);
}

/** Arborescence des dossiers accessibles à un utilisateur, pour la sidebar. */
export async function getAccessibleFolderTree(userId: string): Promise<FolderTreeNode[]> {
  const [grants, allFolders] = await Promise.all([
    prisma.folderAccess.findMany({
      where: { userId },
      select: { folderId: true, permission: true },
    }),
    prisma.folder.findMany({
      select: { id: true, name: true, parentId: true },
    }),
  ]);

  return buildAccessibleFolderTree(allFolders, grants);
}

/**
 * Chemin (racine accessible -> dossier cible inclus) d'un dossier au sein
 * d'une arborescence déjà filtrée par accessibilité (voir
 * `buildAccessibleFolderTree`). Utilisé pour construire un fil d'Ariane :
 * ne remonte jamais au-delà de ce que l'utilisateur peut voir, donc ne
 * révèle jamais le nom d'un ancêtre auquel il n'a pas accès. Renvoie `null`
 * si le dossier ne figure pas dans l'arbre fourni.
 */
export function findFolderPath(
  tree: FolderTreeNode[],
  folderId: string,
): FolderTreeNode[] | null {
  for (const node of tree) {
    if (node.id === folderId) return [node];
    const childPath = findFolderPath(node.children, folderId);
    if (childPath) return [node, ...childPath];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Membres d'un dossier (mentions @utilisateur)
// ---------------------------------------------------------------------------

export interface FolderMember {
  id: string;
  name: string;
  email: string;
}

/**
 * Utilisateurs ayant un accès effectif (direct ou hérité) à un dossier —
 * PROJET.md section 5 : les mentions @utilisateur dans les commentaires
 * doivent être restreintes aux membres du dossier. Un accès sur un ancêtre
 * compte : aucun override ne peut jamais révoquer un accès hérité (voir
 * `getEffectiveFolderPermission`), donc un tel utilisateur a bien accès au
 * contenu de ce dossier.
 */
export async function getFolderMembers(folderId: string): Promise<FolderMember[]> {
  const folderIds: string[] = [];
  let currentId: string | null = folderId;

  for (let depth = 0; currentId && depth < MAX_ANCESTOR_DEPTH; depth++) {
    folderIds.push(currentId);
    const folderRow: { parentId: string | null } | null = await prisma.folder.findUnique({
      where: { id: currentId },
      select: { parentId: true },
    });
    currentId = folderRow?.parentId ?? null;
  }

  const grants = await prisma.folderAccess.findMany({
    where: { folderId: { in: folderIds } },
    select: { user: { select: { id: true, name: true, email: true } } },
    distinct: ["userId"],
  });

  return grants.map((g) => g.user);
}
