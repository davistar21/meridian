#!/usr/bin/env bash
# Create the first admin of the live site. Run in Azure Cloud Shell (not on your laptop):
#   bash infra/azure/first-admin.sh
# Asks for an email and a name, then shows the password and authenticator link once.
set -euo pipefail
. "$(dirname "$0")/on-vm.sh"

read -rp "Admin email: " email
read -rp "Admin name: " name
case "$email" in ?*@?*.?*) ;; *) echo "That isn't an email address." >&2; exit 1 ;; esac
[ -n "$name" ] || { echo "A name is needed." >&2; exit 1; }

echo "Creating the account. This takes about a minute."
on_vm -e "ADMIN_EMAIL=$email" -e "ADMIN_NAME=$name" -- first-admin
