#!/usr/bin/env bash
#
# Sauvegarde chiffrée de la base de données et des fichiers
# (PROJET.md section 6 : « Sauvegardes chiffrées automatiques quotidiennes
# (BDD + fichiers), testées régulièrement, stockées hors du serveur »).
#
# À planifier via cron sur le VPS, ex. tous les jours à 3h :
#   0 3 * * * BACKUP_PASSPHRASE_FILE=/etc/secureshare/backup.key \
#             /opt/secureshare/scripts/backup.sh >> /var/log/secureshare-backup.log 2>&1
#
# Variables d'environnement requises :
#   BACKUP_PASSPHRASE_FILE   Fichier contenant la passphrase de chiffrement
#                            (permissions 600, jamais en clair dans le script
#                            ni en argument de ligne de commande visible via `ps`).
#
# Optionnelles :
#   BACKUP_DIR               Répertoire local des sauvegardes (défaut : ./backups)
#   BACKUP_RETENTION_DAYS    Jours conservés localement (défaut : 14)
#   BACKUP_REMOTE            Destination rclone pour le stockage hors site
#                            (ex. "b2:mon-bucket/secureshare"), nécessite rclone.
#                            Sans cette variable, l'exigence "hors du serveur"
#                            n'est PAS satisfaite — seule une copie locale existe.
#
# Test de restauration : ce script vérifie que chaque archive chiffrée se
# déchiffre correctement (intégrité), mais une restauration complète en
# environnement de test doit être exercée périodiquement par un humain —
# un script ne peut pas se substituer à cet exercice.

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

if [[ -f "$PROJECT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$PROJECT_DIR/.env"
  set +a
fi

BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ -z "${BACKUP_PASSPHRASE_FILE:-}" || ! -f "$BACKUP_PASSPHRASE_FILE" ]]; then
  echo "Erreur : BACKUP_PASSPHRASE_FILE doit pointer vers un fichier contenant la passphrase de chiffrement." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

echo "[$TIMESTAMP] Dump de la base de données…"
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-secureshare}" "${POSTGRES_DB:-secureshare}" \
  >"$WORKDIR/db-$TIMESTAMP.sql"

echo "[$TIMESTAMP] Archivage des fichiers…"
docker compose exec -T app tar -czf - -C /app storage \
  >"$WORKDIR/storage-$TIMESTAMP.tar.gz"

echo "[$TIMESTAMP] Chiffrement (AES-256-CBC)…"
for FILE in "$WORKDIR/db-$TIMESTAMP.sql" "$WORKDIR/storage-$TIMESTAMP.tar.gz"; do
  openssl enc -aes-256-cbc -pbkdf2 -salt \
    -pass "file:$BACKUP_PASSPHRASE_FILE" \
    -in "$FILE" -out "$BACKUP_DIR/$(basename "$FILE").enc"
done

echo "[$TIMESTAMP] Vérification d'intégrité (déchiffrement à blanc)…"
for FILE in "$BACKUP_DIR/db-$TIMESTAMP.sql.enc" "$BACKUP_DIR/storage-$TIMESTAMP.tar.gz.enc"; do
  SIZE=$(openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$FILE" | wc -c)
  if [[ "$SIZE" -eq 0 ]]; then
    echo "Erreur : la sauvegarde $FILE est vide ou corrompue après déchiffrement." >&2
    exit 1
  fi
done

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "[$TIMESTAMP] Envoi hors site vers $BACKUP_REMOTE…"
    rclone copy "$BACKUP_DIR/db-$TIMESTAMP.sql.enc" "$BACKUP_REMOTE"
    rclone copy "$BACKUP_DIR/storage-$TIMESTAMP.tar.gz.enc" "$BACKUP_REMOTE"
  else
    echo "Avertissement : BACKUP_REMOTE défini mais rclone introuvable — sauvegarde uniquement locale." >&2
  fi
else
  echo "Avertissement : BACKUP_REMOTE non défini — sauvegarde uniquement locale, l'exigence \"hors du serveur\" n'est pas satisfaite." >&2
fi

echo "[$TIMESTAMP] Purge des sauvegardes locales de plus de ${BACKUP_RETENTION_DAYS} jours…"
find "$BACKUP_DIR" -type f -name '*.enc' -mtime "+${BACKUP_RETENTION_DAYS}" -delete

echo "[$TIMESTAMP] Sauvegarde terminée : $BACKUP_DIR/db-$TIMESTAMP.sql.enc, $BACKUP_DIR/storage-$TIMESTAMP.tar.gz.enc"
