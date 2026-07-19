# SecureShare — Plateforme de partage sécurisé de documents

Spécification du projet, destinée à être utilisée avec Claude Code.

## 1. Vue d'ensemble

Plateforme web interne permettant à des collègues (adresses email de domaines différents) de partager des informations sensibles : fichiers, notes rédigées en ligne, et commentaires, organisés en **dossiers**. L'accès à chaque dossier est contrôlé finement par les administrateurs.

**Priorités : sécurité > sobriété du design > fonctionnalités.**

## 2. Stack technique

- **Framework** : Next.js 15 (App Router) + TypeScript strict
- **Base de données** : PostgreSQL 16 + Prisma (ou Drizzle)
- **Auth** : Auth.js (NextAuth v5) — credentials email/mot de passe + TOTP 2FA
- **Stockage fichiers** : disque local du VPS (volume Docker) ou MinIO (S3-compatible) — fichiers chiffrés au repos
- **UI** : Tailwind CSS + shadcn/ui — design sobre, professionnel
- **Validation** : Zod sur toutes les entrées (client ET serveur)
- **Déploiement** : Docker Compose sur VPS auto-hébergé, derrière un reverse proxy (Caddy ou Nginx) avec TLS automatique (Let's Encrypt)

## 3. Rôles et permissions

### Rôles globaux

| Rôle | Capacités |
|---|---|
| `ADMIN` | Tout : gestion utilisateurs, approbation des comptes, création de dossiers, attribution des droits, logs d'audit |
| `MEMBER` | Accès uniquement aux dossiers auxquels des droits lui ont été attribués |

### Permissions par dossier (attribuées par un admin, par utilisateur)

| Permission | Capacités |
|---|---|
| `VIEWER` | Voir le dossier, lire les notes, télécharger les fichiers, lire les commentaires |
| `CONTRIBUTOR` | VIEWER + uploader des fichiers, créer/éditer ses notes, commenter |
| `MANAGER` | CONTRIBUTOR + supprimer tout contenu du dossier, gérer les sous-dossiers |

Règles :
- **Deny by default** : aucun accès sans permission explicite.
- Un utilisateur sans permission sur un dossier ne doit même pas savoir que le dossier existe (pas de 403 révélateur → renvoyer 404).
- Les permissions se vérifient **côté serveur à chaque requête**, jamais uniquement côté client.

## 4. Cycle de vie des comptes

1. **Inscription libre** : email (tout domaine accepté) + mot de passe.
2. **Vérification email** : lien à usage unique, expirant sous 24 h.
3. **Approbation admin obligatoire** : le compte reste `PENDING` (aucun accès) tant qu'un admin ne l'a pas approuvé. Les admins reçoivent une notification.
4. **Activation 2FA** : à la première connexion approuvée, configuration TOTP obligatoire (QR code, codes de récupération).
5. **Désactivation** : un admin peut suspendre ou supprimer un compte à tout moment ; les sessions actives sont révoquées immédiatement.

## 5. Fonctionnalités

### Dossiers
- Arborescence de dossiers et sous-dossiers (les permissions du parent s'héritent, surchargables par dossier).
- Page dossier : liste des fichiers, notes, fil de commentaires.

### Fichiers
- Upload par drag & drop, taille max configurable (défaut 100 Mo).
- Types autorisés en liste blanche (pdf, docx, xlsx, pptx, png, jpg, txt, csv, zip). Vérifier le **contenu réel** (magic bytes), pas seulement l'extension.
- Versionnage simple : re-uploader un fichier du même nom crée une nouvelle version, historique consultable.
- Téléchargement via URL signée à durée courte, jamais d'URL publique directe.

### Notes
- Éditeur markdown simple (préviews, pas de WYSIWYG lourd).
- Historique des modifications (qui, quand).

### Commentaires
- Fil de commentaires par dossier et par fichier/note.
- Mention `@utilisateur` (uniquement parmi les membres du dossier).

### Administration
- Dashboard admin : comptes en attente, gestion des utilisateurs, matrice dossiers × utilisateurs × permissions.
- **Journal d'audit** : toute action sensible est loguée (connexion, échec de connexion, téléchargement, upload, suppression, changement de permission, approbation de compte) avec utilisateur, IP, horodatage. Consultable par les admins, non modifiable.

## 6. Exigences de sécurité (non négociables)

### Authentification & sessions
- Mots de passe hashés avec **Argon2id** (jamais bcrypt par défaut faible, jamais MD5/SHA).
- Politique : 12 caractères min, vérification contre les mots de passe compromis (API haveibeenpwned k-anonymity).
- 2FA TOTP obligatoire pour tous, avec codes de récupération.
- Sessions : cookies `HttpOnly`, `Secure`, `SameSite=Lax`, expiration 8 h d'inactivité, rotation de session à la connexion.
- Rate limiting sur login, inscription, reset password (ex. 5 tentatives / 15 min / IP+compte), avec verrouillage progressif.
- Reset de mot de passe : token à usage unique, expirant sous 1 h, invalidation des sessions après reset.

### Protection applicative
- Toutes les entrées validées avec Zod côté serveur.
- Requêtes SQL uniquement via l'ORM (pas de SQL brut interpolé).
- Protection CSRF sur toutes les mutations.
- Headers de sécurité : CSP stricte (pas de `unsafe-inline`), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.
- Pas de données sensibles dans les URLs, les logs applicatifs ni les messages d'erreur (erreurs génériques côté client, détails côté serveur uniquement).
- IDs non prédictibles (UUID v4 / cuid), jamais d'IDs auto-incrémentés exposés.

### Fichiers & données
- Fichiers stockés **hors de la racine web**, noms aléatoires sur disque (le nom d'origine est en BDD).
- Chiffrement au repos : disque chiffré (LUKS) au minimum ; idéalement chiffrement applicatif AES-256-GCM par fichier avec clés gérées via variable d'environnement / KMS.
- TLS 1.2+ obligatoire partout (géré par le reverse proxy).
- Scan antivirus des uploads (ClamAV en conteneur) avant mise à disposition.
- Sauvegardes chiffrées automatiques quotidiennes (BDD + fichiers), testées régulièrement, stockées hors du serveur.

### Infrastructure
- Docker Compose : conteneurs `app`, `db`, `proxy`, (`minio`, `clamav` optionnels). BDD et stockage **non exposés** publiquement, réseau Docker interne.
- Conteneurs en utilisateur non-root, images minimales, `docker scout`/`trivy` en CI.
- Secrets uniquement via variables d'environnement (`.env` jamais commité, `.env.example` fourni).
- Fail2ban + firewall (UFW) sur le VPS ; SSH par clé uniquement.
- Mises à jour de dépendances automatisées (Renovate/Dependabot).

## 7. Modèle de données (schéma indicatif)

```
User          : id, email, passwordHash, name, role (ADMIN|MEMBER),
                status (PENDING|ACTIVE|SUSPENDED), totpSecret, createdAt
Folder        : id, name, parentId?, createdById, createdAt
FolderAccess  : id, folderId, userId, permission (VIEWER|CONTRIBUTOR|MANAGER),
                grantedById, grantedAt        — unique (folderId, userId)
File          : id, folderId, name, storagePath, mimeType, size, checksum,
                version, uploadedById, createdAt
Note          : id, folderId, title, contentMd, createdById, updatedAt
Comment       : id, folderId, fileId?, noteId?, authorId, contentMd, createdAt
AuditLog      : id, userId?, action, targetType, targetId, ip, userAgent, createdAt
Session / VerificationToken : gérés par Auth.js
```

## 8. Design

- Sobre et professionnel : fond neutre, une couleur d'accent, typographie lisible (Inter), beaucoup d'espace blanc.
- Layout : sidebar (arborescence des dossiers accessibles) + zone de contenu.
- Mode sombre optionnel.
- Responsive (usage desktop prioritaire, mobile utilisable).
- Pas d'animations superflues, pas de tracking tiers, aucune ressource externe (fonts auto-hébergées).

## 9. Structure de projet suggérée

```
/
├── app/                  # App Router (routes, layouts, pages)
│   ├── (auth)/           # login, register, verify, 2fa
│   ├── (app)/            # dashboard, folders/[id], admin/
│   └── api/              # route handlers (upload, download signé…)
├── components/           # UI (shadcn) + composants métier
├── lib/
│   ├── auth.ts           # config Auth.js
│   ├── permissions.ts    # ⭐ logique centrale d'autorisation (une seule source de vérité)
│   ├── audit.ts          # helper de journalisation
│   ├── storage.ts        # abstraction stockage fichiers + chiffrement
│   └── validations/      # schémas Zod
├── prisma/schema.prisma
├── docker-compose.yml
├── Dockerfile
└── .env.example
```

## 10. Plan de développement (ordre suggéré pour Claude Code)

1. **Setup** : Next.js + TypeScript strict + Prisma + Docker Compose (app + db), schéma de BDD complet.
2. **Auth** : inscription, vérification email, login, statut PENDING, approbation admin, 2FA TOTP, rate limiting.
3. **Permissions** : module `lib/permissions.ts` + middleware de vérification, tests unitaires exhaustifs (c'est le cœur de la sécurité).
4. **Dossiers** : CRUD, arborescence, héritage des permissions, UI sidebar.
5. **Fichiers** : upload (validation magic bytes), stockage chiffré, versions, téléchargement signé.
6. **Notes & commentaires**.
7. **Admin** : dashboard, gestion utilisateurs, matrice de permissions, journal d'audit.
8. **Durcissement** : headers de sécurité, CSP, ClamAV, sauvegardes, revue de sécurité complète (`/security-review`).
9. **Déploiement** : reverse proxy + TLS, fail2ban, documentation d'exploitation.

## 11. Tests & qualité

- Tests unitaires obligatoires sur `lib/permissions.ts` et les flux d'auth (Vitest).
- Tests d'intégration des routes API sensibles (accès refusé = 404, escalade de privilèges impossible).
- Lint + typecheck en CI, aucun `any` non justifié.
- Avant chaque livraison : passer la revue de sécurité de Claude Code.

## 12. Hors périmètre (v1)

- SSO / OAuth entreprise (envisageable en v2)
- Édition collaborative temps réel
- Application mobile native
- Partage externe par lien public (contraire à l'objectif)
