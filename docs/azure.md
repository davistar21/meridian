# Running Meridian on Azure

The hackathon gives each team one resource group in Rise Networks' tenant. We can't create resource groups, and we must avoid high-cost resources without approval. So the whole deployment is:

| Resource                           | Size                                                                           | Why                                                                            | Rough cost                                          |
| ---------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------- |
| Storage account (Blob)             | Standard_LRS, one private `evidence` container                                 | Evidence media; the code already speaks Azure Blob (Azurite locally)           | Cents for demo volumes                              |
| Linux VM                           | Standard_B2s (2 vCPU, 4 GB) + 64 GB disk, public IP with a DNS name            | Runs `infra/compose.prod.yaml`: Caddy (HTTPS), web, worker, Postgres + PostGIS | About $1 a day running; $0 compute when deallocated |
| Azure OpenAI deployment (optional) | One small chat model (for example gpt-4.1-mini or gpt-4o-mini), low rate limit | Incident brief and classifier hints                                            | Pay per token; a demo day is well under $1          |

Nothing else: no AKS, no managed Postgres, no premium SKUs. This matches PRD §8 ("one VM, Docker Compose, Caddy").

**Ask on Slack before running it** (the AI4Elections Technical Team): name the three resources above and the VM size. The invite says to avoid "unnecessary or high-cost resources without prior approval".

## 1. Before you start

1. Accept the Azure invite with your own invited email. Open [portal.azure.com](https://portal.azure.com), switch to the Rise Networks directory and check you can see the team's resource group. Note its exact name.
2. Open **Cloud Shell** (the `>_` icon), choose **Bash**. It already has `az`, `git` and `openssl`, and you're signed in. Nothing to install on your laptop.

## 2. One command

```bash
git clone https://github.com/davistar21/meridian.git && cd meridian
git switch feat/azure-deploy      # until it's merged into main
RG=<team-resource-group> OWNER=<your-name> SEED=1 bash infra/azure/provision.sh
```

It creates the storage account and VM, writes `infra/prod.env` with fresh secrets (Postgres password, issuer key), copies it to the VM, builds the images there and starts the stack. The first build takes about 10 minutes. At the end it prints the site address, e.g. `https://meridian-ab12cd.westeurope.cloudapp.azure.com`.

`SEED=1` loads the synthetic demo data, **including the demo staff accounts with the published password** from `docs/setup.md`. That's fine for Demo Day; disable those accounts (Users page) or re-deploy without seeding before any real use.

Check it: `https://<site>/api/health` should show `"status":"ok"` with database and blob both up. Open `/capture` on a phone: camera and sensors work because the site is on HTTPS.

## 3. Turn on the AI (optional)

1. In the portal, inside the team resource group, create an **Azure OpenAI** resource (or a Foundry project) in a region that has the model. Ask on Slack first if it's paid.
2. Deploy one small chat model that accepts images, for example `gpt-4.1-mini`. Set its tokens-per-minute limit low.
3. Copy the endpoint (`https://<name>.openai.azure.com`), a key and the **deployment name**.
4. Re-run with them:

```bash
AZURE_OPENAI_ENDPOINT=https://<name>.openai.azure.com \
AZURE_OPENAI_API_KEY=<key> AZURE_OPENAI_DEPLOYMENT=<deployment> \
CLASSIFIER_PROVIDER=azure RG=<team-resource-group> bash infra/azure/provision.sh
```

The brief switches to Azure automatically once the three values are set; `CLASSIFIER_PROVIDER=azure` turns on the classifier hints. Neither ever receives GPS, pseudonyms or device data (PRD §7).

Claude on Microsoft Foundry is billed through the Marketplace and may not be covered by the credits (PRD §14 Q2). Azure OpenAI is first-party, so it's the safe default here.

## 4. Day to day

| Task                                   | Command (in Cloud Shell, from the repo)                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy the latest commit on the branch | `RG=<rg> bash infra/azure/provision.sh` (safe to re-run; keeps secrets)                                                                 |
| Logs                                   | `ssh meridian@<site>` then `cd /opt/meridian && docker compose --env-file infra/prod.env -f infra/compose.prod.yaml logs -f web worker` |
| Stop paying for the VM                 | `az vm deallocate -g <rg> -n meridian-vm` (data stays on the disk)                                                                      |
| Start again                            | `az vm start -g <rg> -n meridian-vm`                                                                                                    |
| Tidy up after the event                | Delete `meridian-vm`, its disk, NIC, public IP and NSG, and the storage account. Everything is tagged `project=meridian`                |

## 5. Limits we know about

- **One VM, no high availability.** Fine for Demo Day; R3 (runbook, backups) still needs nightly `pg_dump` to Blob before the January pilot.
- **Secrets live in `infra/prod.env`** on the VM and in your Cloud Shell home. Move them to Key Vault before real use.
- **Run-command history** in the portal shows the deploy script; the env file goes over base64, which is not encryption. Acceptable for a demo inside the team's own resource group, not for production.
- The Storage account key in the connection string gives full access. A managed identity on the VM would remove it; that needs code changes in `blob.ts` and `blob.py` (user-delegation SAS).
