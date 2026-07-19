# Déploiement et exploitation

Procédure de déploiement de SecureShare sur un VPS auto-hébergé, et opérations courantes
(mise à jour, sauvegardes, dépannage). Voir [PROJET.md](./PROJET.md) pour la spécification et
[README.md](./README.md) pour le développement local.

## 1. Prérequis

- Un VPS Ubuntu 22.04+/Debian 12+, avec un utilisateur non-root disposant de `sudo` et d'une clé
  SSH déjà installée dans `~/.ssh/authorized_keys`.
- Un nom de domaine dont l'enregistrement DNS `A` (et `AAAA` le cas échéant) pointe vers l'IP du
  VPS — nécessaire pour le TLS automatique de Caddy (validation ACME HTTP-01).
- Ports 80 et 443 accessibles depuis Internet (le port 22/SSH aussi, idéalement restreint par
  IP si possible).

## 2. Provisioning initial du VPS

Sur le VPS neuf, en tant qu'utilisateur avec `sudo` :

```bash
git clone <url-du-depot> /opt/secureshare
cd /opt/secureshare
sudo ./scripts/vps-setup.sh
```

Ce script (à exécuter **une seule fois**) :

- met à jour le système et installe Docker Engine + le plugin Compose ;
- installe et configure UFW (n'autorise que SSH, 80 et 443, tout le reste est bloqué) ;
- installe et active fail2ban (jail `sshd`, voir `deploy/fail2ban/jail.local`) ;
- désactive l'authentification par mot de passe SSH — **uniquement** s'il détecte une clé déjà
  installée pour l'utilisateur courant, pour éviter de vous exclure du serveur.

**Avant de fermer votre session SSH actuelle**, ouvrez un second terminal et vérifiez que la
connexion par clé fonctionne toujours.

## 3. Déploiement initial de l'application

```bash
cd /opt/secureshare
cp .env.example .env
```

Renseignez `.env` (voir les commentaires de `.env.example` pour chaque variable) :

- `DOMAIN` : votre nom de domaine.
- `POSTGRES_PASSWORD`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `TOTP_ENCRYPTION_KEY` : générez des
  valeurs aléatoires avec `openssl rand -base64 32`.
- `SMTP_*` : un compte SMTP réel (sans ça, les emails de vérification/reset sont uniquement
  loggés en console, inutilisable en production).
- `ANTIVIRUS_ENABLED=true` : **obligatoire en production** (voir PROJET.md section 6).
- `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_REMOTE` : voir section 6 ci-dessous.

Puis :

```bash
docker compose up -d --build
```

Le premier démarrage du service `clamav` peut prendre plusieurs minutes (téléchargement de la
base de signatures) — `app` attend que `clamav` soit en bonne santé avant de démarrer
(`depends_on: condition: service_healthy`), donc un premier `docker compose up` peut sembler
bloqué : c'est normal, suivez `docker compose logs -f clamav`.

Créez le premier compte administrateur (sans lui, aucun compte `PENDING` ne peut jamais être
approuvé) :

```bash
docker compose exec \
  -e SEED_ADMIN_EMAIL=admin@example.com \
  -e SEED_ADMIN_PASSWORD='un-mot-de-passe-fort-12-caracteres-minimum' \
  app npm run db:seed
```

Connectez-vous sur `https://<votre-domaine>/login` et configurez la 2FA — obligatoire dès la
première connexion, y compris pour ce compte.

## 4. Mise à jour de l'application

```bash
cd /opt/secureshare
git pull
docker compose up -d --build
```

Le conteneur `app` exécute `prisma migrate deploy` avant de démarrer (voir `Dockerfile`), donc
les migrations de schéma s'appliquent automatiquement au redémarrage. Les autres services
(`db`, `clamav`, `proxy`) ne sont recréés que si leur configuration a changé.

## 5. Logs et supervision

```bash
docker compose logs -f app       # logs applicatifs
docker compose logs -f proxy     # accès HTTP/TLS (Caddy)
docker compose logs -f clamav    # scan antivirus
docker compose ps                # état des conteneurs et healthchecks
```

Le journal d'audit applicatif (connexions, échecs, approbations, suppressions…) est consultable
par les administrateurs dans l'interface, sous **Administration → Journal d'audit**.

## 6. Sauvegardes

Voir [README.md § Sauvegardes](./README.md#sauvegardes) pour `scripts/backup.sh` et la
planification cron. Pour restaurer :

```bash
# Déchiffrer
openssl enc -d -aes-256-cbc -pbkdf2 -pass file:/etc/secureshare/backup.key \
  -in db-<timestamp>.sql.enc -out db-restore.sql

# Restaurer la base (service db arrêté ou base de test dédiée)
docker compose exec -T db psql -U "$POSTGRES_USER" "$POSTGRES_DB" < db-restore.sql

# Fichiers
openssl enc -d -aes-256-cbc -pbkdf2 -pass file:/etc/secureshare/backup.key \
  -in storage-<timestamp>.tar.gz.enc -out storage-restore.tar.gz
docker compose cp storage-restore.tar.gz app:/tmp/
docker compose exec app tar -xzf /tmp/storage-restore.tar.gz -C /app
```

**Testez cette procédure régulièrement sur un environnement de test** — un script ne peut pas se
substituer à un exercice de restauration réel (PROJET.md section 6 : sauvegardes « testées
régulièrement »).

## 7. Rotation des secrets

- **AUTH_SECRET** : sa rotation invalide toutes les sessions actives (JWT signés avec l'ancienne
  clé deviennent illisibles). Planifiez une fenêtre de maintenance.
- **ENCRYPTION_KEY / TOTP_ENCRYPTION_KEY** : ne peuvent pas être tournées sans re-chiffrer les
  données existantes (fichiers, secrets TOTP) avec la nouvelle clé — nécessite un script de
  migration dédié, non fourni dans cette v1.
- **Mots de passe** (DB, SMTP) : modifiables indépendamment via `.env` + redémarrage des
  conteneurs concernés.

## 8. Renforcement optionnel : fail2ban au niveau applicatif

`deploy/fail2ban/jail.local` couvre la protection SSH standard. Pour bannir également les IP qui
multiplient les échecs de connexion applicatifs (au-delà du rate limiting déjà géré en base par
l'application, qui bloque le *compte*/l'IP côté application mais ne coupe pas la connexion
réseau), activez les logs d'accès structurés de Caddy :

```caddyfile
{$DOMAIN} {
	encode zstd gzip
	log {
		output file /var/log/caddy/access.log
		format json
	}
	reverse_proxy app:3000
}
```

puis un filtre fail2ban ciblant `/api/auth/precheck` avec un statut 401/429. **Non fourni
clé-en-main** : la structure exacte du JSON dépend de la version de Caddy et doit être vérifiée
contre vos logs réels (`docker compose exec proxy cat /var/log/caddy/access.log`) avant d'écrire
la regex du filtre — une regex mal calée ne bannira simplement personne, sans casser quoi que ce
soit, donc testez avec `fail2ban-regex` avant d'activer le jail.

## 9. Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| `app` ne démarre pas, reste en attente | `clamav` pas encore en bonne santé | `docker compose logs -f clamav`, patienter (premier démarrage) |
| Upload de fichier rejeté immédiatement | `ANTIVIRUS_ENABLED=true` mais `clamav` injoignable | Vérifier `docker compose ps clamav` et les logs — le scan échoue fermé par conception |
| Certificat TLS non délivré | DNS ne pointe pas encore vers le VPS, ou port 80/443 bloqué | Vérifier `dig <domaine>`, `ufw status`, `docker compose logs proxy` |
| Emails non reçus | `SMTP_HOST` non configuré | En son absence, les emails sont uniquement loggés (`docker compose logs app \| grep email`) |
