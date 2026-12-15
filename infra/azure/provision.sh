#!/usr/bin/env bash
# Put Meridian on Azure inside ONE existing resource group (the hackathon's rules:
# no new resource groups, nothing premium). Run it in Azure Cloud Shell (Bash),
# signed in with your own invited account:
#
#   git clone https://github.com/davistar21/meridian.git && cd meridian
#   git switch feat/azure-deploy        # until this is merged
#   RG=<your-team-resource-group> OWNER=<your-name> bash infra/azure/provision.sh
#
# What it creates (all tagged team=cyberforce, project=meridian):
#   - Storage account (Standard_LRS) + private "evidence" container, CORS for the site
#   - One Ubuntu VM (Standard_B2s by default), ports 80/443 open, SSH by key only,
#     with a cloud-app DNS name so Caddy can get an HTTPS certificate (phones need HTTPS)
# Then it writes infra/prod.env, copies it to the VM and starts the stack there.
#
# Safe to re-run: existing resources are reused, secrets in an existing prod.env are kept.
# Optional: SEED=1 loads the synthetic demo data (demo staff accounts with a known password!).
set -euo pipefail

RG="${RG:?set RG to your team resource group}"
OWNER="${OWNER:-unknown}"
BRANCH="${BRANCH:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)}"
REPO_URL="${REPO_URL:-https://github.com/davistar21/meridian.git}"
VM_SIZE="${VM_SIZE:-Standard_B2s}"
LOCATION="${LOCATION:-$(az group show -n "$RG" --query location -o tsv)}"
SUFFIX="$(printf '%s' "$RG" | sha1sum | cut -c1-6)"
STORAGE="${STORAGE:-meridianev${SUFFIX}}"
VM="${VM:-meridian-vm}"
DNS_LABEL="${DNS_LABEL:-meridian-${SUFFIX}}"
SITE="${DNS_LABEL}.${LOCATION}.cloudapp.azure.com"
TAGS=(team=cyberforce project=meridian "owner=${OWNER}")
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$HERE/prod.env"

say() { printf '\n== %s\n' "$*"; }

say "Resource group $RG ($LOCATION); site https://$SITE"
az group show -n "$RG" -o none # fails early if you can't see the group

say "Storage account $STORAGE"
if ! az storage account show -n "$STORAGE" -g "$RG" -o none 2>/dev/null; then
  az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" \
    --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 \
    --allow-blob-public-access false --https-only true --tags "${TAGS[@]}" -o none
fi
CONN="$(az storage account show-connection-string -n "$STORAGE" -g "$RG" -o tsv)"
az storage container create --name evidence --public-access off --connection-string "$CONN" -o none
# Phones PUT evidence with signed URLs; staff GET media and packs. Origins are the gate.
az storage cors clear --services b --connection-string "$CONN"
az storage cors add --services b --methods GET HEAD PUT OPTIONS \
  --origins "https://$SITE" --allowed-headers '*' \
  --exposed-headers 'etag,x-ms-request-id' --max-age 3600 --connection-string "$CONN"

say "prod.env"
existing() { [ -f "$ENV_FILE" ] && grep -E "^$1=." "$ENV_FILE" | head -1 | cut -d= -f2- || true; }
rand_b64url() { openssl rand 32 | base64 | tr '+/' '-_' | tr -d '=\n'; }
PG_PASS="$(existing POSTGRES_PASSWORD)"; PG_PASS="${PG_PASS:-$(openssl rand -hex 24)}"
ISSUER_KEY="$(existing ISSUER_KEY_ENC_KEY)"; ISSUER_KEY="${ISSUER_KEY:-$(rand_b64url)}"
AOAI_ENDPOINT="${AZURE_OPENAI_ENDPOINT:-$(existing AZURE_OPENAI_ENDPOINT)}"
AOAI_KEY="${AZURE_OPENAI_API_KEY:-$(existing AZURE_OPENAI_API_KEY)}"
AOAI_DEPLOYMENT="${AZURE_OPENAI_DEPLOYMENT:-$(existing AZURE_OPENAI_DEPLOYMENT)}"
CLASSIFIER="${CLASSIFIER_PROVIDER:-$(existing CLASSIFIER_PROVIDER)}"; CLASSIFIER="${CLASSIFIER:-mock}"
umask 077
cat >"$ENV_FILE" <<EOF
SITE_ADDRESS=$SITE
POSTGRES_PASSWORD=$PG_PASS
LOG_LEVEL=info
APP_VERSION=$BRANCH
BLOB_CONNECTION_STRING=$CONN
BLOB_CONTAINER=evidence
BLOB_PUBLIC_ORIGIN=https://$STORAGE.blob.core.windows.net
ISSUER_KEY_ENC_KEY=$ISSUER_KEY
AUTH_DEV_LOGIN=false
CLASSIFIER_PROVIDER=$CLASSIFIER
AZURE_OPENAI_ENDPOINT=$AOAI_ENDPOINT
AZURE_OPENAI_API_KEY=$AOAI_KEY
AZURE_OPENAI_DEPLOYMENT=$AOAI_DEPLOYMENT
TRANSCRIBER=none
ELECTION_WINDOW_OPENS=06:00
ELECTION_WINDOW_CLOSES=23:59
ELECTION_WINDOW_CLOSES_DAYS_AFTER=1
LATE_SUBMISSION_DAYS=7
EOF
echo "wrote $ENV_FILE (keep it out of git and chat)"

say "VM $VM ($VM_SIZE)"
if ! az vm show -n "$VM" -g "$RG" -o none 2>/dev/null; then
  az vm create -g "$RG" -n "$VM" -l "$LOCATION" --image Ubuntu2404 --size "$VM_SIZE" \
    --admin-username meridian --generate-ssh-keys --authentication-type ssh \
    --public-ip-sku Standard --public-ip-address-dns-name "$DNS_LABEL" \
    --os-disk-size-gb 64 --custom-data "$HERE/azure/cloud-init.yaml" \
    --tags "${TAGS[@]}" -o none
  az vm open-port -g "$RG" -n "$VM" --port 80,443 --priority 1010 -o none
fi

say "Waiting for Docker on the VM"
az vm run-command invoke -g "$RG" -n "$VM" --command-id RunShellScript \
  --scripts "cloud-init status --wait >/dev/null; docker --version" --query 'value[0].message' -o tsv

say "Deploying branch $BRANCH (first build takes ~10 minutes)"
ENV_B64="$(base64 -w0 "$ENV_FILE")"
az vm run-command invoke -g "$RG" -n "$VM" --command-id RunShellScript \
  --scripts "set -e
    mkdir -p /opt && cd /opt
    [ -d meridian/.git ] || git clone '$REPO_URL' meridian
    cd meridian && git fetch --all -q && git switch -q '$BRANCH' && git pull -q --ff-only
    echo '$ENV_B64' | base64 -d > infra/prod.env && chmod 600 infra/prod.env
    docker compose --env-file infra/prod.env -f infra/compose.prod.yaml up -d --build 2>&1 | tail -20
    if [ '${SEED:-0}' = 1 ]; then
      docker compose --env-file infra/prod.env -f infra/compose.prod.yaml run --rm migrate \
        pnpm --filter @meridian/web db:seed 2>&1 | tail -5
    fi
    docker compose --env-file infra/prod.env -f infra/compose.prod.yaml ps" \
  --query 'value[0].message' -o tsv

say "Done"
echo "Site:   https://$SITE   (health: https://$SITE/api/health)"
echo "SSH:    ssh meridian@$SITE"
echo "Stop paying when idle: az vm deallocate -g $RG -n $VM"
