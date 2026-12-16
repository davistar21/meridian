# Runs on the VM as root, sent by provision.sh with its settings prepended. Plain sh.
set -eu
export HOME=/root
LOG=/var/log/meridian-deploy.log
ENV_FILE=/opt/meridian/infra/prod.env

cloud-init status --wait >/dev/null 2>&1 || true
docker compose version >/dev/null || { echo "Docker is not installed; see /var/log/cloud-init-output.log"; exit 1; }

[ -d /opt/meridian/.git ] || git clone -q "$REPO_URL" /opt/meridian
cd /opt/meridian
git fetch -q origin "$BRANCH"
git checkout -q --detach FETCH_HEAD

# Keep what's already there; a new Postgres password or issuer key would lock us out of our data.
old() { [ -f "$ENV_FILE" ] && sed -n "s/^$1=//p" "$ENV_FILE" | head -1 || true; }
keep() { if [ -n "$2" ]; then printf '%s' "$2"; else old "$1"; fi; }
PG="$(old POSTGRES_PASSWORD)"; [ -n "$PG" ] || PG="$(openssl rand -hex 24)"
ISSUER="$(old ISSUER_KEY_ENC_KEY)"; [ -n "$ISSUER" ] || ISSUER="$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')"
CLASSIFIER="$(keep CLASSIFIER_PROVIDER "$CLASSIFIER")"

umask 077
cat >"$ENV_FILE.new" <<EOF
MERIDIAN_DOMAIN=$SITE
POSTGRES_PASSWORD=$PG
BLOB_CONNECTION_STRING=$CONN
BLOB_CONTAINER=evidence
BLOB_PUBLIC_ORIGIN=$BLOB_ORIGIN
ISSUER_KEY_ENC_KEY=$ISSUER
APP_VERSION=$(git rev-parse --short HEAD)
GROQ_API_KEY=$(keep GROQ_API_KEY "$GROQ")
AZURE_OPENAI_ENDPOINT=$(keep AZURE_OPENAI_ENDPOINT "$AI_ENDPOINT")
AZURE_OPENAI_API_KEY=$(keep AZURE_OPENAI_API_KEY "$AI_KEY")
AZURE_OPENAI_DEPLOYMENT=$(keep AZURE_OPENAI_DEPLOYMENT "$AI_DEPLOYMENT")
CLASSIFIER_PROVIDER=${CLASSIFIER:-mock}
EOF
mv "$ENV_FILE.new" "$ENV_FILE"

if ! docker compose -f infra/compose.prod.yaml --env-file "$ENV_FILE" up -d --build >"$LOG" 2>&1; then
  tail -25 "$LOG"
  exit 1
fi
docker compose -f infra/compose.prod.yaml --env-file "$ENV_FILE" ps --format '{{.Service}}: {{.Status}}'
echo MERIDIAN_DEPLOY_OK
