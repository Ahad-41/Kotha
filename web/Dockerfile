# Build context is the repo root (pnpm workspace) - see docker-compose.yml.
FROM node:20-slim AS base
RUN corepack enable
WORKDIR /repo

# --- deps: install the whole workspace (needed to build; matches the lockfile) ---
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile

# --- build ---
FROM deps AS build
COPY . .
# NEXT_PUBLIC_* are baked into the client bundle at build time, so they must
# be build args, not runtime env.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_WS_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_WS_URL=${NEXT_PUBLIC_WS_URL}
RUN pnpm --filter web build

# --- runtime ---
FROM node:20-slim AS runtime
WORKDIR /app

# `output: "standalone"` already mirrors the monorepo layout (node_modules at
# this level, the app under web/) - copy it as-is and add the two things
# standalone tracing doesn't pull in itself.
COPY --from=build /repo/web/.next/standalone ./
COPY --from=build /repo/web/.next/static ./web/.next/static
COPY --from=build /repo/web/public ./web/public

ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://localhost:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "web/server.js"]
