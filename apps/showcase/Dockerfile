# syntax=docker/dockerfile:1
# Build from the repository root:
#   docker build -f apps/showcase/Dockerfile -t avrel-showcase .
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS pruner
RUN npm install --global turbo@2.11.17
COPY . .
RUN turbo prune --scope=@avrel/showcase --docker

FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
COPY tsconfig.base.json ./tsconfig.base.json
COPY fixtures ./fixtures
ARG AVREL_RELEASE_TAG="v2.1"
ARG AVREL_REVISION=""
ARG SOURCE_COMMIT=""
ARG NEXT_PUBLIC_API_URL=""
ENV AVREL_RELEASE_TAG=$AVREL_RELEASE_TAG \
    AVREL_REVISION=$AVREL_REVISION \
    SOURCE_COMMIT=$SOURCE_COMMIT \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm exec turbo run build --filter=@avrel/showcase

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=builder --chown=node:node /repo/apps/showcase/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/showcase/.next/static ./apps/showcase/.next/static
COPY --from=builder --chown=node:node /repo/apps/showcase/public ./apps/showcase/public
COPY --from=builder --chown=node:node /repo/fixtures ./fixtures
ARG AVREL_RELEASE_TAG="v2.1"
ARG AVREL_REVISION=""
ARG SOURCE_COMMIT=""
ARG NEXT_PUBLIC_API_URL=""
ENV AVREL_RELEASE_TAG=$AVREL_RELEASE_TAG \
    AVREL_REVISION=$AVREL_REVISION \
    SOURCE_COMMIT=$SOURCE_COMMIT
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/showcase/server.js"]
