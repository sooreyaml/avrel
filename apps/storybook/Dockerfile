# syntax=docker/dockerfile:1
# Build from the repository root:
#   docker build -f apps/storybook/Dockerfile -t avrel-storybook .
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS pruner
RUN npm install --global turbo@2.11.17
COPY . .
RUN turbo prune --scope=@avrel/storybook --docker

FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
COPY tsconfig.base.json ./tsconfig.base.json
COPY fixtures ./fixtures
RUN pnpm exec turbo run build --filter=@avrel/storybook

FROM caddy:2-alpine AS runner
COPY apps/storybook/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /repo/apps/storybook/storybook-static /srv
RUN addgroup -S -g 10001 avrel \
    && adduser -S -D -H -u 10001 -G avrel avrel \
    && mkdir -p /tmp/caddy/config /tmp/caddy/data \
    && chown -R avrel:avrel /tmp/caddy
ENV XDG_CONFIG_HOME=/tmp/caddy/config \
    XDG_DATA_HOME=/tmp/caddy/data
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
