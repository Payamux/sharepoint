#!/usr/bin/env bash
#
# Provisioning initial d'un VPS Ubuntu/Debian pour héberger SecureShare
# (PROJET.md section 6 : Docker non-root, pare-feu UFW, fail2ban, SSH par
# clé uniquement). À exécuter UNE FOIS, en root, sur un VPS fraîchement
# installé (Ubuntu 22.04+/Debian 12+).
#
# IMPORTANT — avant de lancer ce script :
#   1. Créez un utilisateur non-root avec accès sudo si ce n'est pas déjà
#      fait, et ajoutez-y votre clé publique SSH
#      (~/.ssh/authorized_keys).
#   2. Testez la connexion SSH par clé dans un AUTRE terminal, sans fermer
#      votre session actuelle — ce script désactive l'authentification par
#      mot de passe SSH, une erreur de clé mal installée vous exclurait du
#      serveur.
#
# Usage : sudo ./scripts/vps-setup.sh

set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Erreur : ce script doit être exécuté en root (sudo ./scripts/vps-setup.sh)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Mise à jour du système…"
apt-get update -y
apt-get upgrade -y

echo "==> Installation de Docker Engine + Compose plugin…"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

echo "==> Installation d'UFW et fail2ban…"
apt-get install -y ufw fail2ban

echo "==> Configuration du pare-feu (UFW) — SSH, HTTP, HTTPS uniquement…"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> Configuration de fail2ban (jail sshd)…"
install -m 0644 "$SCRIPT_DIR/../deploy/fail2ban/jail.local" /etc/fail2ban/jail.local
systemctl enable fail2ban
systemctl restart fail2ban

echo "==> Vérification d'une clé SSH avant de durcir l'authentification…"
TARGET_USER="${SUDO_USER:-root}"
USER_HOME=$(getent passwd "$TARGET_USER" | cut -d: -f6)
if [[ ! -s "$USER_HOME/.ssh/authorized_keys" ]]; then
  echo "ATTENTION : aucune clé dans $USER_HOME/.ssh/authorized_keys." >&2
  echo "L'authentification par mot de passe SSH N'A PAS été désactivée." >&2
  echo "Ajoutez votre clé publique puis relancez ce script, ou éditez" >&2
  echo "/etc/ssh/sshd_config manuellement (PasswordAuthentication no)." >&2
else
  echo "==> Clé SSH détectée pour $TARGET_USER — désactivation de l'authentification par mot de passe…"
  sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
  sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
  systemctl reload sshd
fi

cat <<'EOF'

==> Provisioning terminé. Prochaines étapes :
    1. git clone <url-du-depot> /opt/secureshare && cd /opt/secureshare
    2. cp .env.example .env   # renseigner tous les secrets
    3. docker compose up -d --build
       (le premier démarrage de clamav peut prendre plusieurs minutes)
    4. Planifier scripts/backup.sh via cron (voir README.md)
    5. Créer le premier admin :
       docker compose exec \
         -e SEED_ADMIN_EMAIL=admin@example.com \
         -e SEED_ADMIN_PASSWORD='change-me-please' \
         app npm run db:seed

Le pare-feu n'autorise que SSH (22), HTTP (80) et HTTPS (443). La base de
données, le stockage et ClamAV restent sur le réseau Docker interne, jamais
exposés publiquement.
EOF
