import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    folder: { findUnique: vi.fn(), findMany: vi.fn() },
    folderAccess: { findUnique: vi.fn(), findMany: vi.fn() },
  },
}));

import { prisma } from "@/lib/db";
import {
  buildAccessibleFolderTree,
  canAccessFolder,
  findFolderPath,
  getAccessibleFolderTree,
  getEffectiveFolderPermission,
  getFolderMembers,
  hasFolderPermission,
} from "@/lib/permissions";

type Permission = "VIEWER" | "CONTRIBUTOR" | "MANAGER";

// Les méthodes Prisma ont des signatures génériques complexes ; on ne teste
// ici que la forme réellement consommée par lib/permissions.ts.
const mockedPrisma = prisma as unknown as {
  folder: { findUnique: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> };
  folderAccess: { findUnique: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> };
};

function setupFixture(
  folders: Record<string, { parentId: string | null }>,
  access: Record<string, Permission>,
) {
  mockedPrisma.folder.findUnique.mockImplementation(
    async ({ where: { id } }: { where: { id: string } }) => {
      const folder = folders[id];
      return folder ? { parentId: folder.parentId } : null;
    },
  );

  mockedPrisma.folderAccess.findUnique.mockImplementation(
    async ({
      where: {
        folderId_userId: { folderId, userId },
      },
    }: {
      where: { folderId_userId: { folderId: string; userId: string } };
    }) => {
      const permission = access[`${folderId}:${userId}`];
      return permission ? { permission } : null;
    },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("hasFolderPermission", () => {
  it("refuse tout accès quand la permission effective est null (deny by default)", () => {
    expect(hasFolderPermission(null, "VIEWER")).toBe(false);
  });

  it.each([
    ["VIEWER", "VIEWER", true],
    ["VIEWER", "CONTRIBUTOR", false],
    ["VIEWER", "MANAGER", false],
    ["CONTRIBUTOR", "VIEWER", true],
    ["CONTRIBUTOR", "CONTRIBUTOR", true],
    ["CONTRIBUTOR", "MANAGER", false],
    ["MANAGER", "VIEWER", true],
    ["MANAGER", "CONTRIBUTOR", true],
    ["MANAGER", "MANAGER", true],
  ] as const)("effectif=%s requis=%s -> %s", (effective, required, expected) => {
    expect(hasFolderPermission(effective, required)).toBe(expected);
  });
});

describe("getEffectiveFolderPermission", () => {
  // Arborescence : A -> B -> C -> D (chaque flèche = parent -> enfant)
  const folders = {
    A: { parentId: null },
    B: { parentId: "A" },
    C: { parentId: "B" },
    D: { parentId: "C" },
  };

  it("renvoie null quand aucun accès n'existe (deny by default)", async () => {
    setupFixture(folders, {});
    expect(await getEffectiveFolderPermission("bob", "A")).toBeNull();
    expect(await getEffectiveFolderPermission("bob", "D")).toBeNull();
  });

  it("renvoie null pour un dossier inexistant, indiscernable d'un accès refusé", async () => {
    setupFixture(folders, { "A:alice": "MANAGER" });
    expect(await getEffectiveFolderPermission("alice", "does-not-exist")).toBeNull();
  });

  it("renvoie l'accès direct quand il existe", async () => {
    setupFixture(folders, { "A:alice": "VIEWER" });
    expect(await getEffectiveFolderPermission("alice", "A")).toBe("VIEWER");
  });

  it("hérite de l'accès du parent sur un sous-dossier sans accès propre", async () => {
    setupFixture(folders, { "A:alice": "VIEWER" });
    expect(await getEffectiveFolderPermission("alice", "B")).toBe("VIEWER");
  });

  it("hérite à travers plusieurs niveaux jusqu'au premier ancêtre avec un accès", async () => {
    setupFixture(folders, { "A:alice": "VIEWER" });
    expect(await getEffectiveFolderPermission("alice", "D")).toBe("VIEWER");
  });

  it("un accès plus spécifique sur un descendant l'emporte sur l'héritage du parent", async () => {
    setupFixture(folders, { "A:alice": "VIEWER", "C:alice": "MANAGER" });
    // C a son propre accès (MANAGER), qui prime sur le VIEWER hérité de A.
    expect(await getEffectiveFolderPermission("alice", "C")).toBe("MANAGER");
    // D hérite de son ancêtre le plus proche avec un accès explicite : C (MANAGER),
    // pas de A (VIEWER).
    expect(await getEffectiveFolderPermission("alice", "D")).toBe("MANAGER");
    // B n'a pas d'accès propre et son plus proche ancêtre avec accès est A.
    expect(await getEffectiveFolderPermission("alice", "B")).toBe("VIEWER");
  });

  it("n'accorde jamais d'accès implicite à un administrateur sans FolderAccess", async () => {
    // lib/permissions.ts ne reçoit même pas le rôle en paramètre : ce test
    // documente/fige la garantie architecturale qu'aucun contournement
    // n'est possible pour un rôle ADMIN.
    setupFixture(folders, {});
    expect(await getEffectiveFolderPermission("admin-user-id", "A")).toBeNull();
  });

  it("ne boucle pas indéfiniment sur une chaîne parentId cyclique", async () => {
    const cyclic = {
      X: { parentId: "Y" },
      Y: { parentId: "X" },
    };
    setupFixture(cyclic, {});
    const result = await getEffectiveFolderPermission("alice", "X");
    expect(result).toBeNull();
  });
});

describe("canAccessFolder", () => {
  const folders = {
    A: { parentId: null },
    B: { parentId: "A" },
  };

  it("true quand la permission effective satisfait le seuil requis", async () => {
    setupFixture(folders, { "A:alice": "CONTRIBUTOR" });
    expect(await canAccessFolder("alice", "B", "VIEWER")).toBe(true);
    expect(await canAccessFolder("alice", "B", "CONTRIBUTOR")).toBe(true);
  });

  it("false quand la permission effective est insuffisante", async () => {
    setupFixture(folders, { "A:alice": "VIEWER" });
    expect(await canAccessFolder("alice", "B", "MANAGER")).toBe(false);
  });

  it("false quand aucun accès n'existe", async () => {
    setupFixture(folders, {});
    expect(await canAccessFolder("bob", "B", "VIEWER")).toBe(false);
  });
});

describe("buildAccessibleFolderTree", () => {
  // A -> B -> C, et D (racine séparée)
  const folders = [
    { id: "A", name: "A", parentId: null },
    { id: "B", name: "B", parentId: "A" },
    { id: "C", name: "C", parentId: "B" },
    { id: "D", name: "D", parentId: null },
  ];

  it("renvoie un arbre vide sans aucun accès", () => {
    expect(buildAccessibleFolderTree(folders, [])).toEqual([]);
  });

  it("construit l'arbre complet pour un accès à la racine, hérité en cascade", () => {
    const tree = buildAccessibleFolderTree(folders, [{ folderId: "A", permission: "VIEWER" }]);
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ id: "A", permission: "VIEWER" });
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children[0]).toMatchObject({ id: "B", permission: "VIEWER" });
    expect(tree[0].children[0].children[0]).toMatchObject({ id: "C", permission: "VIEWER" });
    // D n'est pas un descendant de A, donc pas accessible.
    expect(tree.find((n) => n.id === "D")).toBeUndefined();
  });

  it("un override plus spécifique remplace la permission héritée sur ce nœud et ses descendants", () => {
    const tree = buildAccessibleFolderTree(folders, [
      { folderId: "A", permission: "VIEWER" },
      { folderId: "B", permission: "MANAGER" },
    ]);
    const nodeA = tree[0];
    const nodeB = nodeA.children[0];
    const nodeC = nodeB.children[0];
    expect(nodeA.permission).toBe("VIEWER");
    expect(nodeB.permission).toBe("MANAGER");
    expect(nodeC.permission).toBe("MANAGER");
  });

  it("un accès accordé en profondeur sans accès au parent devient un nœud racine de la vue", () => {
    // Accès direct uniquement sur C, aucun accès sur A ni B.
    const tree = buildAccessibleFolderTree(folders, [{ folderId: "C", permission: "CONTRIBUTOR" }]);
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ id: "C", permission: "CONTRIBUTOR", parentId: "B" });
    expect(tree[0].children).toEqual([]);
  });

  it("trie les nœuds par nom à chaque niveau", () => {
    const siblings = [
      { id: "Z", name: "Zèbre", parentId: null },
      { id: "A2", name: "Alpha", parentId: null },
    ];
    const tree = buildAccessibleFolderTree(siblings, [
      { folderId: "Z", permission: "VIEWER" },
      { folderId: "A2", permission: "VIEWER" },
    ]);
    expect(tree.map((n) => n.id)).toEqual(["A2", "Z"]);
  });

  it("plusieurs dossiers accordés indépendamment apparaissent tous", () => {
    const tree = buildAccessibleFolderTree(folders, [
      { folderId: "A", permission: "VIEWER" },
      { folderId: "D", permission: "MANAGER" },
    ]);
    expect(tree.map((n) => n.id).sort()).toEqual(["A", "D"]);
  });
});

describe("getAccessibleFolderTree", () => {
  it("délègue à buildAccessibleFolderTree avec les données chargées depuis Prisma", async () => {
    mockedPrisma.folderAccess.findMany.mockResolvedValue([
      { folderId: "A", permission: "VIEWER" },
    ]);
    mockedPrisma.folder.findMany.mockResolvedValue([
      { id: "A", name: "Root", parentId: null },
      { id: "B", name: "Child", parentId: "A" },
    ]);

    const tree = await getAccessibleFolderTree("alice");
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ id: "A", permission: "VIEWER" });
    expect(tree[0].children[0]).toMatchObject({ id: "B", permission: "VIEWER" });
  });
});

describe("findFolderPath", () => {
  const folders = [
    { id: "A", name: "A", parentId: null },
    { id: "B", name: "B", parentId: "A" },
    { id: "C", name: "C", parentId: "B" },
  ];

  it("renvoie le chemin complet quand toute la chaîne est accessible", () => {
    const tree = buildAccessibleFolderTree(folders, [{ folderId: "A", permission: "VIEWER" }]);
    expect(findFolderPath(tree, "C")?.map((n) => n.id)).toEqual(["A", "B", "C"]);
  });

  it("ne remonte jamais au-delà de la racine accessible (pas de fuite de noms d'ancêtres)", () => {
    // Accès direct uniquement sur C : A et B ne doivent apparaître nulle part.
    const tree = buildAccessibleFolderTree(folders, [{ folderId: "C", permission: "VIEWER" }]);
    expect(findFolderPath(tree, "C")?.map((n) => n.id)).toEqual(["C"]);
  });

  it("renvoie null si le dossier n'est pas dans l'arbre accessible", () => {
    const tree = buildAccessibleFolderTree(folders, [{ folderId: "A", permission: "VIEWER" }]);
    expect(findFolderPath(tree, "does-not-exist")).toBeNull();
  });
});

describe("getFolderMembers", () => {
  // A -> B -> C
  const folderChain: Record<string, { parentId: string | null }> = {
    A: { parentId: null },
    B: { parentId: "A" },
    C: { parentId: "B" },
  };

  function mockFolderChain() {
    mockedPrisma.folder.findUnique.mockImplementation(
      async ({ where: { id } }: { where: { id: string } }) => {
        const folder = folderChain[id];
        return folder ? { parentId: folder.parentId } : null;
      },
    );
  }

  it("inclut les membres directs du dossier", async () => {
    mockFolderChain();
    mockedPrisma.folderAccess.findMany.mockResolvedValue([
      { user: { id: "alice", name: "Alice", email: "alice@example.com" } },
    ]);

    const members = await getFolderMembers("C");
    expect(members).toEqual([{ id: "alice", name: "Alice", email: "alice@example.com" }]);
    // Doit interroger sur tout le chemin d'ancêtres (C, B, A).
    expect(mockedPrisma.folderAccess.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { folderId: { in: ["C", "B", "A"] } } }),
    );
  });

  it("inclut les membres hérités d'un ancêtre", async () => {
    mockFolderChain();
    mockedPrisma.folderAccess.findMany.mockResolvedValue([
      { user: { id: "bob", name: "Bob", email: "bob@example.com" } },
    ]);

    const members = await getFolderMembers("C");
    expect(members.map((m) => m.id)).toEqual(["bob"]);
  });

  it("renvoie une liste vide si personne n'a accès", async () => {
    mockFolderChain();
    mockedPrisma.folderAccess.findMany.mockResolvedValue([]);
    expect(await getFolderMembers("C")).toEqual([]);
  });
});
