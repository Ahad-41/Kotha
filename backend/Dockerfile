# Build context is the repo root (pnpm workspace) - see docker-compose.yml.
FROM node:20-slim AS base
# openssl here too (not just in `runtime`) so `prisma generate` in the build
# stage detects the real libssl instead of guessing an engine target.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo

# --- deps: install the whole workspace (needed to build; matches the lockfile) ---
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile

# --- build: compile backend to dist ---
FROM deps AS build
COPY . .
RUN pnpm --filter backend prisma:generate
RUN pnpm --filter backend build

# --- prod-deps: production-only deps for backend (+ its workspace deps) ---
# A separate `pnpm install` from `build`'s, so it has its own ungenerated
# @prisma/client stub - regenerate here too, or JobStatus etc. come back
# `undefined` at runtime even though `build` generated it correctly.
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile --prod --filter backend...
COPY backend/prisma backend/prisma
RUN pnpm --filter backend prisma:generate

# --- runtime ---
FROM node:20-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ffmpeg \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/backend/node_modules ./backend/node_modules
COPY --from=build /repo/backend/dist ./backend/dist
COPY --from=build /repo/backend/prisma ./backend/prisma
COPY --from=build /repo/backend/package.json ./backend/package.json
COPY backend/docker-entrypoint.sh ./backend/docker-entrypoint.sh
RUN chmod +x ./backend/docker-entrypoint.sh

WORKDIR /repo/backend
ENV NODE_ENV=production
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://localhost:4000/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
