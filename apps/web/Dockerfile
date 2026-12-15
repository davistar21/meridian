# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f apps/web/Dockerfile .
# Targets: "runner" (the web app, default) and "migrate" (applies database migrations, then exits).

FROM node:26-slim AS base
RUN npm install -g pnpm@12.18.0
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
# Real APIs only. The production guard refuses to start with mocks on.
ENV NEXT_PUBLIC_API_MOCKS=none
RUN pnpm --filter @meridian/web build

FROM build AS migrate
CMD ["pnpm", "--filter", "@meridian/web", "db:migrate"]

FROM node:26-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
