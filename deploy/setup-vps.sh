#!/usr/bin/env bash
# One-time bootstrap for a fresh Hostinger VPS (Ubuntu 22.04 / 24.04). Run as root:
#
#   DEPLOY_PUBKEY="ssh-ed25519 AAAA... github-actions-deploy" bash setup-vps.sh
#
# Installs Docker, creates a non-root `deploy` user that GitHub Actions logs in as,
# opens only SSH/HTTP/HTTPS, and creates the app directory. Safe to re-run.
set -euo pipefail

DEPLOY_USER="${DEPLOY_USER:-deploy}"
APP_DIR="${APP_DIR:-/opt/spacz-admin}"
: "${DEPLOY_PUBKEY:?Set DEPLOY_PUBKEY to the public half of the GitHub Actions deploy key}"

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get upgrade -y
apt-get install -y ca-certificates curl ufw fail2ban unattended-upgrades

# Docker Engine + compose plugin (official convenience script).
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

# Deploy user (key-only login, allowed to run docker).
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$DEPLOY_USER"
fi
usermod -aG docker "$DEPLOY_USER"
SSH_DIR="/home/$DEPLOY_USER/.ssh"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$SSH_DIR"
touch "$SSH_DIR/authorized_keys"
grep -qxF "$DEPLOY_PUBKEY" "$SSH_DIR/authorized_keys" || echo "$DEPLOY_PUBKEY" >> "$SSH_DIR/authorized_keys"
chmod 600 "$SSH_DIR/authorized_keys"
chown "$DEPLOY_USER:$DEPLOY_USER" "$SSH_DIR/authorized_keys"

# App directory (compose files and .env are written here by the pipeline).
install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR"

# Firewall: SSH, HTTP, HTTPS (+ UDP 443 for HTTP/3).
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

systemctl enable --now fail2ban
systemctl enable --now unattended-upgrades

echo
echo "Done. Docker $(docker --version | cut -d' ' -f3 | tr -d ,) installed; user '$DEPLOY_USER' ready; app dir $APP_DIR."
