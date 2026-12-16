# Sourced by the Cloud Shell helpers: runs one command from the web app's scripts on the VM.
RG="${RG:-rg-ai4elections-team-CyberForce}"
VM="${VM:-meridian-vm}"

# on_vm <docker compose run flags> -- <package script>
on_vm() {
  local flags="" arg
  while [ "$1" != "--" ]; do
    printf -v arg '%q' "$1"
    flags+=" $arg"
    shift
  done
  shift
  # The remote shell is plain sh, so $'…' quoting from %q would not survive there.
  case "$flags" in *"\$'"*) echo "Use letters, digits and ordinary punctuation only." >&2; return 1 ;; esac
  az vm run-command invoke -g "$RG" -n "$VM" --command-id RunShellScript \
    --query 'value[0].message' -o tsv --scripts \
    "cd /opt/meridian && docker compose -f infra/compose.prod.yaml --env-file infra/prod.env run --rm -T$flags migrate pnpm --silent --filter @meridian/web $1"
}
