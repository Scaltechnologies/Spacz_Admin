# Deploying SPACZ Admin to a Hostinger VPS

Every push to `main` runs lint, typecheck and tests. It then builds the Docker image, pushes it to GitHub Container Registry (GHCR), SSHes into the VPS and restarts the stack. Pull requests run only the checks.

```
GitHub Actions ──build──▶ ghcr.io/scaltechnologies/spacz_admin:<sha>
       │
       └─ssh─▶ VPS /opt/spacz-admin: docker compose pull && up -d
                 caddy (:80/:443, auto HTTPS) ──▶ admin (nginx serving the SPA)
```

## One-time setup

### 1. Create the VPS
In hPanel → VPS, choose **Ubuntu 24.04** (plain OS, no panel). Note the IP address and root password.
If the hPanel VPS firewall is enabled, allow TCP 22, 80, 443 and UDP 443.

### 2. Point DNS at it
Create an `A` record for the admin domain (e.g. `admin.spacz.in`) pointing to the VPS IP.
Caddy requests the TLS certificate on the first deploy, so DNS must resolve by then.

### 3. Create the deploy key (on your machine)
```bash
ssh-keygen -t ed25519 -C github-actions-deploy -f spacz_deploy -N ""
```
This creates `spacz_deploy` (private key, goes to GitHub) and `spacz_deploy.pub` (public key, goes to the VPS).

### 4. Bootstrap the server
```bash
scp deploy/setup-vps.sh root@<VPS_IP>:/root/
ssh root@<VPS_IP>
DEPLOY_PUBKEY="$(cat <<'EOF'
<paste the contents of spacz_deploy.pub>
EOF
)" bash /root/setup-vps.sh
```
Check that the deploy user can log in: `ssh -i spacz_deploy deploy@<VPS_IP> docker ps`

### 5. Configure GitHub
Repo → Settings → Environments → create **production**. Optionally add required reviewers so each deploy must be approved.

Under Settings → Secrets and variables → Actions:

| Kind     | Name           | Value                                      |
|----------|----------------|--------------------------------------------|
| Secret   | `VPS_HOST`     | VPS IP address                             |
| Secret   | `VPS_USER`     | `deploy`                                   |
| Secret   | `VPS_SSH_KEY`  | full contents of the private key `spacz_deploy` |
| Secret   | `VPS_PORT`     | optional, defaults to 22                   |
| Variable | `DOMAIN`       | `admin.spacz.in` (your admin domain)       |
| Variable | `API_BASE_URL` | optional, defaults to `https://api.spacz.in` (baked into the build) |
| Variable | `API_ORIGIN`   | optional, defaults to `https://api.spacz.in` (CSP `connect-src`) |

### 6. Deploy
Push to `main`, or run the workflow manually from the Actions tab. When the run finishes, the site is live at `https://<DOMAIN>`.

## Day-to-day

- **Roll back:** on the VPS, set `TAG=<older sha>` in `/opt/spacz-admin/.env`, then run `docker compose up -d`. Or re-run an older successful workflow run.
- **Logs:** `cd /opt/spacz-admin && docker compose logs -f`
- **Status:** `docker compose ps`
- **Backend CORS:** the gateway must allow the origin `https://<DOMAIN>`.
