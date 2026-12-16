#!/usr/bin/env bash
# Load the made-up demo incidents on the live site. Run in Azure Cloud Shell:
#   bash infra/azure/demo-data.sh
# Adds no account anyone can sign in to. Safe to run twice.
set -euo pipefail
. "$(dirname "$0")/on-vm.sh"

OUT="$(on_vm -- db:demo-data)"
printf '%s\n' "$OUT"
# run-command reports success even when the command inside it failed.
case "$OUT" in *"demo data loaded"*) ;; *) exit 1 ;; esac
