#!/usr/bin/env bash
# Does docs/deploy.md steps 1-3 in one go, inside ONE existing resource group.
# Run in Azure Cloud Shell (Bash), signed in with your own invited account:
#
#   RG=<team-resource-group> OWNER=<your-name> bash infra/azure/provision.sh
#
# Creates a Standard_LRS storage account and one Ubuntu VM (2 vCPU, 8 GB), then builds and
# starts infra/compose.prod.yaml on it. Safe to re-run to deploy new commits.
# Passwords and keys are generated on the VM and stay there across re-runs.
# SSH is not opened: everything goes through Azure's own run-command channel.
set -euo pipefail

RG="${RG:?set RG to the team resource group}"
OWNER="${OWNER:-unknown}"
BRANCH="${BRANCH:-$(git rev-parse --abbrev-ref HEAD)}"
REPO_URL="${REPO_URL:-https://github.com/davistar21/meridian.git}"
VM_SIZE="${VM_SIZE:-Standard_D2as_v6}"
VM="${VM:-meridian-vm}"
LOCATION="${LOCATION:-$(az group show -n "$RG" --query location -o tsv)}"
SUFFIX="$(printf '%s' "$(az group show -n "$RG" --query id -o tsv)" | sha1sum | cut -c1-8)"
STORAGE="${STORAGE:-meridianev${SUFFIX}}"
DNS_LABEL="${DNS_LABEL:-meridian-${SUFFIX}}"
SITE="${DNS_LABEL}.${LOCATION}.cloudapp.azure.com"
TAGS=(team=cyberforce project=meridian "owner=${OWNER}")
HERE="$(cd "$(dirname "$0")" && pwd)"

say() { printf '\n== %s\n' "$*"; }

say "Group $RG ($LOCATION), branch $BRANCH, site https://$SITE"

say "Storage account $STORAGE"
if ! az storage account show -n "$STORAGE" -g "$RG" -o none 2>/dev/null; then
  az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" \
    --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 \
    --allow-blob-public-access false --https-only true --tags "${TAGS[@]}" -o none
fi
CONN="$(az storage account show-connection-string -n "$STORAGE" -g "$RG" -o tsv)"
BLOB_ORIGIN="$(az storage account show -n "$STORAGE" -g "$RG" --query primaryEndpoints.blob -o tsv)"
az storage container create --name evidence --public-access off --connection-string "$CONN" -o none
# Phones PUT evidence with signed URLs and staff GET it, only from our site.
az storage cors clear --services b --connection-string "$CONN"
az storage cors add --services b --methods GET HEAD PUT OPTIONS \
  --origins "https://$SITE" --allowed-headers '*' \
  --exposed-headers 'etag,x-ms-request-id' --max-age 3600 --connection-string "$CONN"

say "VM $VM ($VM_SIZE)"
if ! az vm show -n "$VM" -g "$RG" -o none 2>/dev/null; then
  az vm create -g "$RG" -n "$VM" -l "$LOCATION" --image Ubuntu2404 --size "$VM_SIZE" \
    --admin-username meridian --generate-ssh-keys --authentication-type ssh \
    --public-ip-sku Standard --public-ip-address-dns-name "$DNS_LABEL" \
    --nsg-rule NONE --os-disk-size-gb 64 --custom-data "$HERE/cloud-init.yaml" \
    --tags "${TAGS[@]}" -o none
fi
az vm open-port -g "$RG" -n "$VM" --port 80,443 --priority 1010 -o none

# The remote script is plain sh. Values are quoted for the shell with printf %q.
REMOTE="$(mktemp)"
trap 'rm -f "$REMOTE"' EXIT
chmod 600 "$REMOTE"
{
  for pair in "SITE=$SITE" "BRANCH=$BRANCH" "REPO_URL=$REPO_URL" "CONN=$CONN" \
    "BLOB_ORIGIN=${BLOB_ORIGIN%/}" "AI_ENDPOINT=${AZURE_OPENAI_ENDPOINT:-}" \
    "AI_KEY=${AZURE_OPENAI_API_KEY:-}" "AI_DEPLOYMENT=${AZURE_OPENAI_DEPLOYMENT:-}" \
    "CLASSIFIER=${CLASSIFIER_PROVIDER:-}" "GROQ=${GROQ_API_KEY:-}"; do
    printf '%s=%q\n' "${pair%%=*}" "${pair#*=}"
  done
  cat "$HERE/deploy-on-vm.sh"
} >"$REMOTE"

say "Building and starting on the VM (the first time takes 10 to 20 minutes)"
OUT="$(az vm run-command invoke -g "$RG" -n "$VM" --command-id RunShellScript \
  --scripts @"$REMOTE" --query 'value[0].message' -o tsv)"
printf '%s\n' "$OUT"
# run-command reports success even when the script inside it failed.
case "$OUT" in
  *MERIDIAN_DEPLOY_OK*) ;;
  *) echo "Deploy failed on the VM. Full log there: /var/log/meridian-deploy.log" >&2; exit 1 ;;
esac

say "Checking https://$SITE/api/health"
for _ in $(seq 1 30); do
  if curl -fsS --max-time 10 "https://$SITE/api/health"; then
    printf '\n\nLive: https://%s\n' "$SITE"
    echo "Next: create the first admin (docs/deploy.md)."
    echo "Stop paying for compute: az vm deallocate -g $RG -n $VM"
    exit 0
  fi
  sleep 10
done
echo "The containers started but the site isn't answering over HTTPS yet." >&2
exit 1
