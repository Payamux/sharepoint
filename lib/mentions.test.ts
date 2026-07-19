import { describe, expect, it } from "vitest";
import { extractMentionHandles, mentionHandle, resolveMentions } from "@/lib/mentions";

describe("extractMentionHandles", () => {
  it("extrait un handle simple", () => {
    expect(extractMentionHandles("Salut @alice, tu peux regarder ça ?")).toEqual(["alice"]);
  });

  it("extrait plusieurs handles distincts", () => {
    expect(extractMentionHandles("@alice et @bob, merci !")).toEqual(["alice", "bob"]);
  });

  it("déduplique les mentions répétées", () => {
    expect(extractMentionHandles("@alice @alice @alice")).toEqual(["alice"]);
  });

  it("normalise en minuscules", () => {
    expect(extractMentionHandles("@Alice")).toEqual(["alice"]);
  });

  it("renvoie une liste vide sans mention", () => {
    expect(extractMentionHandles("Aucune mention ici.")).toEqual([]);
  });

  it("gère les handles avec points et tirets", () => {
    expect(extractMentionHandles("@jean-dupont et @marie.durand")).toEqual([
      "jean-dupont",
      "marie.durand",
    ]);
  });
});

describe("mentionHandle", () => {
  it("prend la partie locale de l'email, en minuscules", () => {
    expect(mentionHandle("Alice@Example.com")).toBe("alice");
  });
});

describe("resolveMentions", () => {
  const members = [
    { id: "1", name: "Alice", email: "alice@example.com" },
    { id: "2", name: "Bob", email: "bob@example.com" },
  ];

  it("résout les handles correspondant à des membres du dossier", () => {
    const resolved = resolveMentions(["alice", "bob"], members);
    expect(resolved.map((u) => u.id).sort()).toEqual(["1", "2"]);
  });

  it("ignore silencieusement un handle qui ne correspond à aucun membre", () => {
    const resolved = resolveMentions(["alice", "not-a-member"], members);
    expect(resolved.map((u) => u.id)).toEqual(["1"]);
  });

  it("ne mentionne jamais un utilisateur hors des membres du dossier", () => {
    // Même si "eve" existe ailleurs dans le système, elle n'est pas membre
    // de CE dossier -> jamais résolue ici.
    const resolved = resolveMentions(["eve"], members);
    expect(resolved).toEqual([]);
  });
});
