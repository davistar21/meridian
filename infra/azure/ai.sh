#!/usr/bin/env bash
# Turn the AI features on with Azure OpenAI. Run in Azure Cloud Shell (Bash), from main:
#
#   APPROVED=yes RG=<team-resource-group> OWNER=<your-name> bash infra/azure/ai.sh
#
# Creates one Azure OpenAI account and one model deployment in the team's group, checks the
# model answers, then redeploys the site with it. You pay per use, nothing while idle.
# The key goes straight to the VM and is never printed. Safe to re-run.
#
# Off again: az cognitiveservices account delete -g <RG> -n <name it prints>
# The site then falls back to its plain answers.
set -euo pipefail

RG="${RG:?set RG to the team resource group}"
OWNER="${OWNER:-unknown}"
# Needs a model that accepts reasoning_effort "none" and images: GPT-5.4 or GPT-5.5 family.
MODEL="${MODEL:-gpt-5.4-mini}"
MODEL_VERSION="${MODEL_VERSION:-2026-03-17}"
# Thousands of tokens a minute.
CAPACITY="${CAPACITY:-150}"
LOCATION="${LOCATION:-$(az group show -n "$RG" --query location -o tsv)}"
SUFFIX="$(printf '%s' "$(az group show -n "$RG" --query id -o tsv)" | sha1sum | cut -c1-8)"
NAME="${AI_NAME:-meridian-ai-${SUFFIX}}"
HERE="$(cd "$(dirname "$0")" && pwd)"

if ! az cognitiveservices account show -n "$NAME" -g "$RG" -o none 2>/dev/null; then
  if [ "${APPROVED:-}" != yes ]; then
    echo "The organisers review every new Azure resource. Once they agree, run this with APPROVED=yes." >&2
    exit 1
  fi
  echo "== Creating $NAME in $RG ($LOCATION)"
  az cognitiveservices account create -n "$NAME" -g "$RG" -l "$LOCATION" --kind OpenAI --sku S0 \
    --custom-domain "$NAME" --tags team=cyberforce project=meridian "owner=${OWNER}" --yes -o none
fi
if ! az cognitiveservices account deployment show -n "$NAME" -g "$RG" --deployment-name "$MODEL" -o none 2>/dev/null; then
  echo "== Deploying $MODEL"
  az cognitiveservices account deployment create -n "$NAME" -g "$RG" --deployment-name "$MODEL" \
    --model-name "$MODEL" --model-version "$MODEL_VERSION" --model-format OpenAI \
    --sku-name GlobalStandard --sku-capacity "$CAPACITY" -o none
fi

export AZURE_OPENAI_ENDPOINT="https://${NAME}.openai.azure.com"
AZURE_OPENAI_API_KEY="$(az cognitiveservices account keys list -n "$NAME" -g "$RG" --query key1 -o tsv)"
export AZURE_OPENAI_API_KEY AZURE_OPENAI_DEPLOYMENT="$MODEL"

echo "== Asking the model a test question"
ok=""
for _ in $(seq 1 12); do
  # The key is read from a pipe so it doesn't show in the process list.
  if printf 'header = "api-key: %s"' "$AZURE_OPENAI_API_KEY" | curl -fsS --max-time 30 -K - \
    -H 'content-type: application/json' -o /dev/null \
    -d "{\"model\":\"$MODEL\",\"reasoning_effort\":\"none\",\"max_completion_tokens\":20,\"messages\":[{\"role\":\"user\",\"content\":\"Say ok\"}]}" \
    "$AZURE_OPENAI_ENDPOINT/openai/v1/chat/completions"; then
    ok=yes
    break
  fi
  sleep 10 # A new account's address takes a minute or two to start working.
done
[ -n "$ok" ] || { echo "The model isn't answering, so the site was left as it is." >&2; exit 1; }

RG="$RG" OWNER="$OWNER" bash "$HERE/provision.sh"

echo "== Scoring the model on the test questions"
. "$HERE/on-vm.sh"
on_vm -e NODE_ENV=test -e LOG_LEVEL=silent -- eval:voter-ai
