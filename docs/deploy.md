# Deploying Meridian on Azure

One small VM runs everything with Docker Compose: web, worker, Postgres with PostGIS, and Caddy for HTTPS. Evidence goes to Azure Blob Storage. Everything lives in the team's assigned resource group; we can't create resource groups.

Keep costs low. The organisers ask us not to create expensive resources without approval.

## Quick way: one command

Steps 1 and 2 and the CORS step below, done for you. In the Azure portal open Cloud Shell (Bash) and run:

```sh
git clone https://github.com/davistar21/meridian.git && cd meridian
RG=<team-resource-group> OWNER=<your-name> bash infra/azure/provision.sh
```

Run it again to deploy new commits. Secrets are generated on the VM and kept. SSH stays closed. Then create the first admin from Cloud Shell:

```sh
az vm run-command invoke -g <team-resource-group> -n meridian-vm --command-id RunShellScript --query 'value[0].message' -o tsv --scripts "cd /opt/meridian && docker compose -f infra/compose.prod.yaml --env-file infra/prod.env run --rm -T -e ADMIN_EMAIL=you@example.org -e ADMIN_NAME='Your Name' migrate pnpm --filter @meridian/web first-admin"
```

Optional AI: deploy a small Azure OpenAI chat model that accepts images (for example `gpt-4.1-mini`), then run `provision.sh` again with `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY` and `AZURE_OPENAI_DEPLOYMENT` set. Add `CLASSIFIER_PROVIDER=azure` for type hints.

The rest of this page is the same thing by hand.

## 1. In the Azure portal (team resource group)

1. **Storage account** (Standard, LRS). Then:
   - Create a private container named `evidence`.
   - Copy the connection string from Access keys.
   - Its blob address (`https://<account>.blob.core.windows.net`) is `BLOB_PUBLIC_ORIGIN`.
2. **Virtual machine**: Ubuntu 24.04 LTS, size D2as_v6 (2 vCPU, 8 GB; B2s is not offered to our subscription in South Africa North), SSH key sign-in only, 64 GB disk.
   - Network security group: allow inbound 22 (your IP only), 80 and 443. Nothing else.
   - Give the public IP a DNS name label (Configuration). That gives `<label>.<region>.cloudapp.azure.com`, which works as `MERIDIAN_DOMAIN`.

## 2. On the VM

```sh
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # sign out and back in
git clone https://github.com/davistar21/meridian.git && cd meridian
cp infra/prod.env.example infra/prod.env && nano infra/prod.env   # fill in; never commit it
docker compose -f infra/compose.prod.yaml --env-file infra/prod.env up -d --build
```

The `migrate` service applies migrations, then web and worker start. Caddy fetches the certificate on the first request to the domain.

Builds need about 4 GB of RAM. If a build is killed on a smaller VM, add swap: `sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`.

## 3. Once, after the first start

- **Blob CORS**, so phones can upload. From a machine with the repo and the connection string:
  `APP_ORIGINS=https://<MERIDIAN_DOMAIN> BLOB_CONNECTION_STRING='…' pnpm --filter @meridian/web blob:cors`
- **First admin**: the database starts empty. On the VM:
  `docker compose -f infra/compose.prod.yaml --env-file infra/prod.env run --rm -e ADMIN_EMAIL=you@example.org -e ADMIN_NAME="Your Name" migrate pnpm --filter @meridian/web first-admin`
  It prints the password and an authenticator link once. That admin adds everyone else from the Users page. It refuses once an admin exists.
- **Custodians**: real custodians make their keys offline and register only the public half. The demo key script refuses to run in production.

## Updating

```sh
git pull && docker compose -f infra/compose.prod.yaml --env-file infra/prod.env up -d --build
```

## Not done yet

- No CI image builds or automatic deploy on merge. Updates are the manual pull above.
- No nightly `pg_dump` backup to Blob, and no error monitoring.
