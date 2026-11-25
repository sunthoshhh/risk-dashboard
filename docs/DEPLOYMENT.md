# Deployment

The application is one container: a Node 22 server that serves the API **and** the built web app on port 8080. It has no cloud-provider-specific code.

## What the platform must provide

| Need | How the app expects it |
|---|---|
| Container runtime | Build the image from the `Dockerfile` (multi-stage, runs as non-root user `node`). |
| Persistent database | Mount a **persistent volume** at `/data` (SQLite file `/data/ba-production.sqlite`). Do not use ephemeral container storage. |
| Persistent file storage | Either the same volume (`STORAGE_PROVIDER=local`, files under `/data/files`) **or** an S3-compatible bucket (`STORAGE_PROVIDER=s3`, see below). With S3 the volume only holds the database. |
| TLS | Terminate HTTPS at the load balancer and set `COOKIE_SECURE=true`. |
| Internal LLM | Reachable OpenAI-compatible `/chat/completions` endpoint. The URL comes **only** from `LLM_ENDPOINT_URL`; nothing is sent anywhere else. |
| Secrets | `SESSION_SECRET`, `LLM_API_KEY`, `EXTRACT_API_KEY` from the platform's secret manager (env injection). Never commit them. |

> **Single instance.** SQLite and the in-process generation jobs mean run **one** replica. Scaling out would need a server database (the SQL is plain; see `server/db.ts`) and a job queue for generation. This is a known limit of the first version.

## Environment variables

Defaults and comments are in `.env.example`.

| Variable | Required | Meaning |
|---|---|---|
| `APP_ENV` | yes | `development`, `test` or `production`. Each environment gets its own database file and storage folder/prefix, so test and production data never mix. `test` uses in-memory storage (used by the automated tests). |
| `PORT` | no (8080) | listen port |
| `SESSION_SECRET` | **prod** | long random string; the server refuses to start in production without it |
| `SESSION_TTL_HOURS` | no (12) | session lifetime |
| `COOKIE_SECURE` | prod | `true` behind HTTPS |
| `DATA_DIR` | no (`./data`; `/data` in the image) | SQLite location |
| `STORAGE_PROVIDER` | no (`local`) | `local` or `s3` |
| `STORAGE_LOCAL_DIR` | no | local file storage root |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE`, `S3_PREFIX` | if `s3` | S3-compatible storage. Credentials via the standard AWS credential chain (IAM role); none are read from config. Objects are written under `<S3_PREFIX><APP_ENV>/`. |
| `LLM_MODE` | no (`mock`) | `mock` returns sample output with no LLM access; `live` calls the internal endpoint |
| `LLM_ENDPOINT_URL`, `LLM_MODEL` | if `live` | internal endpoint base URL (e.g. `https://llm.internal/v1`) and model name |
| `LLM_API_KEY` | no | bearer token for the internal endpoint |
| `LLM_TIMEOUT_MS` | no (120000) | per-call timeout |
| `MAX_CONTEXT_CHARS` | no (60000) | max characters of each document category sent per section (longer text is truncated) |
| `MAX_UPLOAD_MB` | no (25) | per-file size limit |
| `PROMPTS_DIR` | no | folder with the prompt template files (default `server/prompts`) |
| `TABLEAU_EMBED_URL` | no | if set the Dashboard page embeds it; otherwise the built-in mock-up dashboard is shown |
| `EXTRACT_API_KEY` | no | allows `x-api-key` access to `/api/extract/ba-ratings.csv` |
| `ADMIN_USERNAME`, `ADMIN_INITIAL_PASSWORD` | no | first-run admin. If the password is not set a random one is printed **once** in the server log. |

## Steps

1. Build and push the image: `docker build -t ba-module .` then push to your registry (ECR, Artifactory, …).
2. Create the persistent volume / bucket and the secrets.
3. Run the container with the environment above, port 8080, volume at `/data`, health check `GET /api/health`.
4. First start: read the log for `FIRST RUN: created admin user ...` (when `ADMIN_INITIAL_PASSWORD` was not set), sign in as `admin`, and set a new password when prompted.
5. In **Settings** review the definitions, rating scales/matrix, reference format and upload the company Word template; add users.
6. Set `LLM_MODE=live`, `LLM_ENDPOINT_URL`, `LLM_MODEL` once the internal endpoint is ready. Until then `mock` mode works for demos.

Local container run: `docker compose up --build` (uses `.env`).

## Backups

Back up the `/data` volume (the SQLite file and, for local storage, `/data/files`), and the S3 bucket if used. The SQLite database runs in WAL mode; use SQLite's online backup or snapshot the volume while the app is idle.

## Single sign-on later

All authentication goes through the `AuthProvider` interface in `server/auth/auth.ts` (selected in `server/app.ts`). To adopt SSO add a provider that validates the identity provider's assertion and maps it to a local user and role; sessions, roles and routes stay the same.

## The static demo on Vercel/Netlify

The earlier static mock-up deployment needs no server. **This version needs the API**, so it cannot be hosted as static files only. Do not redeploy it to Vercel/Netlify as-is; the old deployed copy keeps working but will not contain login or the BA module.
