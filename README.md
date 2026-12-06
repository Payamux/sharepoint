# SecureShare

Plateforme interne de partage sécurisé de documents. Voir [PROJET.md](./PROJET.md) pour la spécification complète.

## Stack

Next.js 15 (App Router) · TypeScript strict · PostgreSQL + Prisma · Auth.js (credentials + TOTP) · Tailwind CSS + shadcn/ui.

## Développement

Prérequis : Node.js 20+, Docker.

```bash
cp .env.example .env      # renseigner les secrets
docker compose up -d db   # démarre uniquement PostgreSQL
npm install
npx prisma migrate dev
SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD="change-me-please" npm run db:seed
npm run dev
```

Pour tester la stack complète en conteneurs (app + db + clamav) sans nom de domaine ni TLS,
ajouter la surcouche locale — elle publie le port 3000 et repasse `NODE_ENV` en `development`,
faute de quoi le cookie de session `Secure` posé en production serait refusé sur `http://` :

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

Ne jamais renommer ce fichier en `docker-compose.override.yml` : Compose le chargerait
automatiquement, y compris sur le VPS.

L'application est servie sur [http://localhost:3000](http://localhost:3000). Le seed crée le
premier compte administrateur (statut `ACTIVE`, email pré-vérifié) — sans lui, aucun compte
`PENDING` ne peut jamais être approuvé. La 2FA reste à configurer à la première connexion,
comme pour tout autre compte.

## Scripts

```bash
npm run dev        # serveur de développement
npm run build      # build de production
npm run start      # sert le build de production
npm run lint       # ESLint
npm run db:seed    # crée/met à jour le compte admin initial (SEED_ADMIN_EMAIL/PASSWORD)
npx prisma studio  # explorateur de données
```

## Déploiement

Voir [DEPLOYMENT.md](./DEPLOYMENT.md) pour la procédure complète (provisioning VPS, déploiement
initial, mises à jour, dépannage). En bref :

```bash
sudo ./scripts/vps-setup.sh   # une seule fois, sur un VPS neuf : Docker, UFW, fail2ban, SSH par clé
docker compose up -d --build
docker compose exec \
  -e SEED_ADMIN_EMAIL=admin@example.com \
  -e SEED_ADMIN_PASSWORD='change-me-please' \
  app npm run db:seed
```

Voir `docker-compose.yml` pour la topologie des conteneurs (app, db, proxy, clamav) et
`.env.example` pour les variables requises. Le service `clamav` est démarré par défaut ; son
premier démarrage peut prendre plusieurs minutes (téléchargement de la base de signatures) avant
que `app` ne devienne disponible (dépendance `service_healthy`). `ANTIVIRUS_ENABLED=true` doit
être positionné en production.

## Sauvegardes

`scripts/backup.sh` sauvegarde quotidiennement la base de données et les fichiers, chiffrés en
AES-256-CBC, avec vérification d'intégrité automatique. À planifier via cron sur le VPS :

```cron
0 3 * * * BACKUP_PASSPHRASE_FILE=/etc/secureshare/backup.key /opt/secureshare/scripts/backup.sh >> /var/log/secureshare-backup.log 2>&1
```

- `BACKUP_PASSPHRASE_FILE` : fichier séparé (permissions 600, hors du dépôt) contenant la
  passphrase de chiffrement — jamais dans `.env`, jamais en argument de commande visible.
- `BACKUP_REMOTE` (`.env`) : destination [rclone](https://rclone.org) pour le stockage hors site
  (ex. `b2:mon-bucket/secureshare`). Sans cette variable, les sauvegardes restent uniquement
  locales et ne satisfont pas l'exigence « hors du serveur ».
- Le script vérifie que chaque archive se déchiffre correctement, mais un exercice de
  restauration complet en environnement de test doit être fait périodiquement par un humain.
