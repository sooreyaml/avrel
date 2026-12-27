# Coolify deployment runbook

Avrel is self-hosted with Coolify. This runbook prepares the Showcase, Storybook, and the optional reference backend. Get approval before deploying or changing a live Coolify server.

## Topology

| Service                              | URL                                | Container port | Health check             |
| ------------------------------------ | ---------------------------------- | -------------- | ------------------------ |
| Showcase and `/r/*.json` registry    | `https://avrel.<domain>`           | 3000           | `/api/health`            |
| Storybook                            | `https://storybook.avrel.<domain>` | 8080           | `/healthz`               |
| FastAPI reference backend (optional) | `https://api.avrel.<domain>`       | 8000           | `/health` and `/healthz` |

To use different hostnames, including an apex domain, set `SHOWCASE_HOST`, `STORYBOOK_HOST`, and `API_HOST` without a scheme. For example, `avrelkit.com`, `storybook.avrelkit.com`, and `api.avrelkit.com`. Point DNS records for those hostnames to the Coolify server. The default URLs and CORS origin follow these overrides.

Storybook listens on 8080 inside its container because it runs as a non-root user. Traefik exposes all three services publicly over HTTPS on port 443.

All three images are multi-stage and run as non-root users. Build them from the repository root:

```sh
docker build -f apps/showcase/Dockerfile -t avrel-showcase .
docker build -f apps/storybook/Dockerfile -t avrel-storybook .
docker build -f examples/backends/Dockerfile -t avrel-backend .
docker images 'avrel-*'
```

The size targets are under 150 MB for the Showcase and under 30 MB for Storybook. Check the resulting sizes with `docker images`.

Run them locally:

```sh
docker run --rm -d --name avrel-backend -p 127.0.0.1:8000:8000 avrel-backend
docker run --rm -d --name avrel-storybook -p 127.0.0.1:6006:8080 avrel-storybook
docker run --rm -d --name avrel-showcase -p 127.0.0.1:3000:3000 \
  -e AVREL_BACKEND_URL=http://localhost:8000 \
  -e AVREL_STORYBOOK_URL=http://localhost:6006 \
  -e AVREL_PUBLIC_URL=http://localhost:3000 avrel-showcase

curl -fsS http://localhost:3000/api/health
curl -fsS http://localhost:6006/healthz
curl -fsS http://localhost:8000/health
docker ps --filter name=avrel-
docker stop avrel-showcase avrel-storybook avrel-backend
```

## Prerequisites

- A Linux server managed by Coolify, using the Traefik proxy.
- DNS A/AAAA records for `avrel.<domain>`, `storybook.avrel.<domain>`, and, if used, `api.avrel.<domain>`.
- Inbound ports 80 and 443 open on the server.
- Coolify access to the Avrel repository and the branch or commit to deploy.

## Deploy with Coolify

1. In Coolify, open the target project and environment and create a **Docker Compose** resource from the Avrel Git repository.
2. Set **Base Directory** to `/` and **Docker Compose Location** to `/docker-compose.coolify.yml`. The root context is required because the images include shared packages and fixtures.
3. Add the environment variables from `.env.example`. At minimum set `AVREL_DOMAIN` to the base domain, for example `example.com`, without `https://`.
4. Confirm that the server's Traefik entry points are named `http` and `https` and that its certificate resolver is `letsencrypt`. Coolify's default Traefik configuration uses these names. If yours differ, adjust the labels; set `AVREL_CERT_RESOLVER` for a different resolver.
5. Apply the Traefik timeout settings below before deploying.
6. Deploy and wait for all containers to report healthy. The Showcase, Storybook, and backend need no database or persistent volume.
7. Run the verification commands below.

The Compose file contains explicit Traefik labels. If Coolify also generates routing from domains entered in its UI, check the generated Compose configuration for duplicate routers. Either keep the labels in this file or remove them and enter the same domains and ports in Coolify, preserving the backend streaming labels.

To omit the optional backend, remove the `backend` service from the Compose configuration in Coolify and set `AVREL_BACKEND_URL` to another backend, or leave it as the derived URL. The Showcase always starts in replay mode and falls back to replay if the backend is unavailable.

### Separate Dockerfile applications

Alternatively, create three Coolify applications with the **Dockerfile** build pack:

| Application | Dockerfile location             | Ports exposes |
| ----------- | ------------------------------- | ------------- |
| Showcase    | `/apps/showcase/Dockerfile`     | 3000          |
| Storybook   | `/apps/storybook/Dockerfile`    | 8080          |
| Backend     | `/examples/backends/Dockerfile` | 8000          |

Use `/` as the base directory for each. Set the domains in Coolify and copy the corresponding environment variables and backend labels from `docker-compose.coolify.yml`.

## Environment variables

| Variable                                                           | Used by                    | Meaning                                                                                                             |
| ------------------------------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `AVREL_DOMAIN`                                                     | Compose                    | Base domain used to derive hostnames and URLs.                                                                      |
| `AVREL_CERT_RESOLVER`                                              | Traefik                    | TLS certificate resolver; defaults to `letsencrypt`.                                                                |
| `SHOWCASE_HOST`, `STORYBOOK_HOST`, `API_HOST`                      | Compose                    | Optional hostname overrides for Traefik and the derived URLs.                                                       |
| `NEXT_PUBLIC_API_URL`                                              | Showcase build and Compose | Optional backend URL fallback. Runtime `AVREL_BACKEND_URL` takes precedence.                                        |
| `AVREL_PUBLIC_URL`                                                 | Showcase runtime           | Public Showcase origin used in installation snippets.                                                               |
| `AVREL_STORYBOOK_URL`                                              | Showcase runtime           | Link to Storybook.                                                                                                  |
| `AVREL_BACKEND_URL`                                                | Showcase runtime           | Default backend shown in the workspace. A URL saved by the visitor takes precedence.                                |
| `NEXT_PUBLIC_AVREL_BACKEND_URL`, `NEXT_PUBLIC_AVREL_STORYBOOK_URL` | Showcase                   | Fallbacks when the corresponding runtime variable is empty.                                                         |
| `AVREL_RELEASE_TAG`                                                | Showcase build and runtime | When set during the image build, `/r/*.json` receives immutable cache headers. Leave empty for mutable deployments. |
| `AVREL_REVISION`, `SOURCE_COMMIT`                                  | Showcase runtime           | Revision reported by `/api/health`.                                                                                 |
| `AVREL_CORS_ORIGINS`                                               | Backend runtime            | Comma-separated allowed browser origins.                                                                            |
| `AVREL_MODE`                                                       | Backend runtime            | `mock` by default. Live LLM execution is not implemented in the reference backends.                                 |
| `AVREL_PROVIDER`                                                   | Backend runtime            | Provider for the raw SDK backend; defaults to `openai`.                                                             |
| `AVREL_RUNTIME`                                                    | Backend container          | `raw_sdk`, `langgraph`, `pydantic_ai`, or `strands`.                                                                |

Runtime Showcase settings are returned by `/api/config` with `Cache-Control: no-store`, so changing them only requires restarting the container. The HTTPS Showcase must connect to an HTTPS backend; browsers block mixed content.

The reference backend stores runs in memory and has no authentication. Run a single replica with a single worker, and use mock mode for a public demo.

## Networks

The Compose file does not define an additional network. Coolify attaches all three services to a single dedicated application network and connects Traefik to it. If the Compose file is run directly, Docker Compose creates a default network.

Coolify escapes `# Coolify deployment runbook

Avrel is self-hosted with Coolify. This runbook prepares the Showcase, Storybook, and the optional reference backend. Get approval before deploying or changing a live Coolify server.

## Topology

| Service                              | URL                                | Container port | Health check             |
| ------------------------------------ | ---------------------------------- | -------------- | ------------------------ |
| Showcase and `/r/*.json` registry    | `https://avrel.<domain>`           | 3000           | `/api/health`            |
| Storybook                            | `https://storybook.avrel.<domain>` | 8080           | `/healthz`               |
| FastAPI reference backend (optional) | `https://api.avrel.<domain>`       | 8000           | `/health` and `/healthz` |

To use different hostnames, including an apex domain, set `SHOWCASE_HOST`, `STORYBOOK_HOST`, and `API_HOST` without a scheme. For example, `avrelkit.com`, `storybook.avrelkit.com`, and `api.avrelkit.com`. Point DNS records for those hostnames to the Coolify server. The default URLs and CORS origin follow these overrides.

Storybook listens on 8080 inside its container because it runs as a non-root user. Traefik exposes all three services publicly over HTTPS on port 443.

All three images are multi-stage and run as non-root users. Build them from the repository root:

```sh
docker build -f apps/showcase/Dockerfile -t avrel-showcase .
docker build -f apps/storybook/Dockerfile -t avrel-storybook .
docker build -f examples/backends/Dockerfile -t avrel-backend .
docker images 'avrel-*'
```

The size targets are under 150 MB for the Showcase and under 30 MB for Storybook. Check the resulting sizes with `docker images`.

Run them locally:

```sh
docker run --rm -d --name avrel-backend -p 127.0.0.1:8000:8000 avrel-backend
docker run --rm -d --name avrel-storybook -p 127.0.0.1:6006:8080 avrel-storybook
docker run --rm -d --name avrel-showcase -p 127.0.0.1:3000:3000 \
  -e AVREL_BACKEND_URL=http://localhost:8000 \
  -e AVREL_STORYBOOK_URL=http://localhost:6006 \
  -e AVREL_PUBLIC_URL=http://localhost:3000 avrel-showcase

curl -fsS http://localhost:3000/api/health
curl -fsS http://localhost:6006/healthz
curl -fsS http://localhost:8000/health
docker ps --filter name=avrel-
docker stop avrel-showcase avrel-storybook avrel-backend
```

## Prerequisites

- A Linux server managed by Coolify, using the Traefik proxy.
- DNS A/AAAA records for `avrel.<domain>`, `storybook.avrel.<domain>`, and, if used, `api.avrel.<domain>`.
- Inbound ports 80 and 443 open on the server.
- Coolify access to the Avrel repository and the branch or commit to deploy.

## Deploy with Coolify

1. In Coolify, open the target project and environment and create a **Docker Compose** resource from the Avrel Git repository.
2. Set **Base Directory** to `/` and **Docker Compose Location** to `/docker-compose.coolify.yml`. The root context is required because the images include shared packages and fixtures.
3. Add the environment variables from `.env.example`. At minimum set `AVREL_DOMAIN` to the base domain, for example `example.com`, without `https://`.
4. Confirm that the server's Traefik entry points are named `http` and `https` and that its certificate resolver is `letsencrypt`. Coolify's default Traefik configuration uses these names. If yours differ, adjust the labels; set `AVREL_CERT_RESOLVER` for a different resolver.
5. Apply the Traefik timeout settings below before deploying.
6. Deploy and wait for all containers to report healthy. The Showcase, Storybook, and backend need no database or persistent volume.
7. Run the verification commands below.

The Compose file contains explicit Traefik labels. If Coolify also generates routing from domains entered in its UI, check the generated Compose configuration for duplicate routers. Either keep the labels in this file or remove them and enter the same domains and ports in Coolify, preserving the backend streaming labels.

To omit the optional backend, remove the `backend` service from the Compose configuration in Coolify and set `AVREL_BACKEND_URL` to another backend, or leave it as the derived URL. The Showcase always starts in replay mode and falls back to replay if the backend is unavailable.

### Separate Dockerfile applications

Alternatively, create three Coolify applications with the **Dockerfile** build pack:

| Application | Dockerfile location             | Ports exposes |
| ----------- | ------------------------------- | ------------- |
| Showcase    | `/apps/showcase/Dockerfile`     | 3000          |
| Storybook   | `/apps/storybook/Dockerfile`    | 8080          |
| Backend     | `/examples/backends/Dockerfile` | 8000          |

Use `/` as the base directory for each. Set the domains in Coolify and copy the corresponding environment variables and backend labels from `docker-compose.coolify.yml`.

## Environment variables

| Variable                                                           | Used by                    | Meaning                                                                                                             |
| ------------------------------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `AVREL_DOMAIN`                                                     | Compose                    | Base domain used to derive hostnames and URLs.                                                                      |
| `AVREL_CERT_RESOLVER`                                              | Traefik                    | TLS certificate resolver; defaults to `letsencrypt`.                                                                |
| `SHOWCASE_HOST`, `STORYBOOK_HOST`, `API_HOST`                      | Compose                    | Optional hostname overrides for Traefik and the derived URLs.                                                       |
| `NEXT_PUBLIC_API_URL`                                              | Showcase build and Compose | Optional backend URL fallback. Runtime `AVREL_BACKEND_URL` takes precedence.                                        |
| `AVREL_PUBLIC_URL`                                                 | Showcase runtime           | Public Showcase origin used in installation snippets.                                                               |
| `AVREL_STORYBOOK_URL`                                              | Showcase runtime           | Link to Storybook.                                                                                                  |
| `AVREL_BACKEND_URL`                                                | Showcase runtime           | Default backend shown in the workspace. A URL saved by the visitor takes precedence.                                |
| `NEXT_PUBLIC_AVREL_BACKEND_URL`, `NEXT_PUBLIC_AVREL_STORYBOOK_URL` | Showcase                   | Fallbacks when the corresponding runtime variable is empty.                                                         |
| `AVREL_RELEASE_TAG`                                                | Showcase build and runtime | When set during the image build, `/r/*.json` receives immutable cache headers. Leave empty for mutable deployments. |
| `AVREL_REVISION`, `SOURCE_COMMIT`                                  | Showcase runtime           | Revision reported by `/api/health`.                                                                                 |
| `AVREL_CORS_ORIGINS`                                               | Backend runtime            | Comma-separated allowed browser origins.                                                                            |
| `AVREL_MODE`                                                       | Backend runtime            | `mock` by default. Live LLM execution is not implemented in the reference backends.                                 |
| `AVREL_PROVIDER`                                                   | Backend runtime            | Provider for the raw SDK backend; defaults to `openai`.                                                             |
| `AVREL_RUNTIME`                                                    | Backend container          | `raw_sdk`, `langgraph`, `pydantic_ai`, or `strands`.                                                                |

Runtime Showcase settings are returned by `/api/config` with `Cache-Control: no-store`, so changing them only requires restarting the container. The HTTPS Showcase must connect to an HTTPS backend; browsers block mixed content.

The reference backend stores runs in memory and has no authentication. Run a single replica with a single worker, and use mock mode for a public demo.

in container labels by default. Disable **Escape special characters in labels** (`is_container_label_escape_enabled=false`) for this application so that the hostname variables in the Traefik labels are interpolated.

If Docker reports `all predefined address pools have been fully subnetted`, the server cannot create another network automatically. Do not remove networks belonging to other applications. For this application only, set a custom Docker Compose start command that creates its dedicated network with a small, unused private subnet and connects Traefik:

```sh
bash -c "docker network inspect <application-uuid> >/dev/null 2>&1 || docker network create --attachable --subnet <unused-subnet> <application-uuid>; docker network inspect <application-uuid> >/dev/null 2>&1 && { docker network connect <application-uuid> coolify-proxy >/dev/null 2>&1 || true; } && docker compose --project-name <application-uuid> up -d"
```

## Traefik streaming configuration

The backend sends SSE with:

```http
Content-Type: text/event-stream; charset=utf-8
Cache-Control: no-cache, no-transform
X-Accel-Buffering: no
```

It also sends a keepalive comment every 15 seconds. The Compose labels for the backend are:

```yaml
- traefik.http.services.avrel-api.loadbalancer.server.port=8000
- traefik.http.services.avrel-api.loadbalancer.responseforwarding.flushinterval=-1ms
- traefik.http.routers.avrel-api.middlewares=avrel-api-compress
- traefik.http.middlewares.avrel-api-compress.compress.excludedcontenttypes=text/event-stream
```

A negative `flushInterval` flushes each chunk immediately. Compression excludes `text/event-stream`. Do not attach Traefik `buffering` middleware to the backend router. If another proxy or CDN sits in front of Coolify, disable buffering and compression for SSE there as well.

Traefik forwards WebSocket upgrades (`Connection: Upgrade` and `Upgrade: websocket`) automatically. Clients connect to `wss://api.avrel.<domain>/avrel/ws?thread_id=<id>`. Do not strip upgrade headers or add middleware that buffers WebSocket traffic.

### Timeouts

In Coolify, open **Servers → your server → Proxy** and edit the Traefik configuration. Add these flags to the Traefik command:

```yaml
- --entrypoints.https.transport.respondingTimeouts.readTimeout=300s
- --entrypoints.https.transport.respondingTimeouts.writeTimeout=0s
- --entrypoints.https.transport.respondingTimeouts.idleTimeout=300s
- --entrypoints.http.transport.respondingTimeouts.readTimeout=300s
- --entrypoints.http.transport.respondingTimeouts.writeTimeout=0s
- --entrypoints.http.transport.respondingTimeouts.idleTimeout=300s
```

`writeTimeout=0s` disables the overall response write deadline for long-lived streams. Keep any nonzero read or idle timeout at 300 seconds or more. If the proxy already applies global compression, add `text/event-stream` to that middleware's excluded content types or remove global compression from the backend route. Restarting the proxy affects other applications on the server, so schedule that change accordingly.

## Verify the deployment

```sh
export AVREL_DOMAIN=example.com

curl -fsS "https://avrel.$AVREL_DOMAIN/api/health"
curl -fsS "https://storybook.avrel.$AVREL_DOMAIN/healthz"
curl -fsS "https://api.avrel.$AVREL_DOMAIN/health"
curl -fsSI -H "Origin: https://example.org" "https://avrel.$AVREL_DOMAIN/r/index.json"
```

The registry response must include `Access-Control-Allow-Origin: *`. In a consumer project:

```sh
npx shadcn add "https://avrel.$AVREL_DOMAIN/r/approval-card.json"
```

Create a run and watch its stream:

```sh
RUN_ID=$(curl -fsS "https://api.avrel.$AVREL_DOMAIN/avrel/runs" \
  -H 'Content-Type: application/json' \
  -d '{"type":"run.create","thread_id":"thr_deploy_check","message":{"id":"msg_deploy_check","content":"Review this change"},"metadata":{"mock_delay_ms":200}}' \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).run_id))')

curl -N -i "https://api.avrel.$AVREL_DOMAIN/avrel/runs/$RUN_ID/stream" \
  -H 'Accept: text/event-stream' -H 'Accept-Encoding: gzip'
```

Events should arrive individually, without `Content-Encoding: gzip`, and stop at the approval request. Then open the Showcase workspace, connect over SSE and over WebSocket, send a message, and resolve the approval in each mode. Check the browser's Network panel for a `101 Switching Protocols` WebSocket connection.

## Rollback

Redeploy the previous known-good commit or image in Coolify. No data migration is required. Restarting the backend discards its in-memory demo runs.

## Troubleshooting

- **Browser reports a CORS error:** set `AVREL_CORS_ORIGINS` to the exact Showcase origin and restart the backend.
- **SSE arrives all at once:** check the generated Traefik labels, global compression, and any outer proxy.
- **WebSocket fails:** confirm the backend container starts Uvicorn with `--ws websockets` and that the client uses `wss://` on HTTPS pages.
- **502 or unhealthy container:** inspect `docker ps` and the service logs in Coolify, and confirm the Traefik service ports match the table above.
