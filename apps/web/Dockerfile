# Build from the repo root:  docker build -f apps/web/Dockerfile -t meridian-web .
# Targets:
#   web   - the Next.js standalone server (what runs in production)
#   tools - the full workspace, for migrations and seeding (pnpm db:migrate / db:seed)

FROM node:26-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
# Node 25+ no longer ships Corepack, so pnpm is installed at the version package.json pins.
RUN npm install -g pnpm@12.18.0 && npm cache clean --force
WORKDIR /repo

FROM base AS tools
COPY . .
RUN pnpm install --frozen-lockfile
# NEXT_PUBLIC_* values are baked in at build time. Production must not serve mocks.
ARG NEXT_PUBLIC_API_MOCKS=none
ENV NEXT_PUBLIC_API_MOCKS=$NEXT_PUBLIC_API_MOCKS
RUN pnpm --filter @meridian/web build

FROM node:26-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=tools --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=tools --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=tools --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/web/server.js"]
