/**
 * Mentions @utilisateur dans les commentaires (PROJET.md section 5),
 * restreintes aux membres du dossier. Le "handle" d'un utilisateur est la
 * partie locale de son email (avant @), en minuscules — simple, unique,
 * sans UI de saisie assistée à maintenir.
 */

const MENTION_PATTERN = /@([a-zA-Z0-9_.-]+)/g;

export interface MentionableUser {
  id: string;
  name: string;
  email: string;
}

export function mentionHandle(email: string): string {
  return email.split("@")[0]?.toLowerCase() ?? "";
}

/** Extrait les handles @xxx bruts d'un texte (déduplication incluse). */
export function extractMentionHandles(text: string): string[] {
  const handles = new Set<string>();
  for (const match of text.matchAll(MENTION_PATTERN)) {
    handles.add(match[1].toLowerCase());
  }
  return [...handles];
}

/**
 * Résout des handles bruts contre la liste des membres effectifs du
 * dossier — tout handle ne correspondant à aucun membre est simplement
 * ignoré (jamais d'erreur bloquante pour un texte contenant un "@" qui
 * n'est pas une mention valide).
 */
export function resolveMentions(
  handles: string[],
  members: MentionableUser[],
): MentionableUser[] {
  const byHandle = new Map(members.map((m) => [mentionHandle(m.email), m]));
  const resolved = new Map<string, MentionableUser>();
  for (const handle of handles) {
    const user = byHandle.get(handle);
    if (user) resolved.set(user.id, user);
  }
  return [...resolved.values()];
}
