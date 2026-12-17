# Architecture and API notes

The Next.js app uses React, TypeScript, Tailwind, local Inter fonts, Lucide, Recharts and a customized Radix dialog following the shadcn composition pattern. Hash routes preserve browser navigation. Next proxies /api/v1 including /live to FastAPI. The browser reloads stored state on a WebSocket invalidation and periodically reconciles. A single FastAPI worker owns scheduling, rate counters, the write lock and the WebSocket registry.

## Data and API

[backend/db.py](backend/db.py) uses SQLAlchemy Core tables and a transaction-scoped repository. [Alembic](migrations/versions/001.py) bootstraps the schema. The initial revision reads the live metadata, so freeze it before adding subsequent schema revisions. Integer primary keys double as readable incident references. Timestamps use epoch seconds. Foreign keys cascade owned history. Seed data and simulations are flagged. [backend/main.py](backend/main.py) contains route schemas and role checks. See /openapi.json for field types and allowed values.

All paths below are under /api/v1. Send JSON with X-Resolve set to 1 on POST, the configured Origin for browser requests, and retain both cookies. Authenticate by posting email and password to /login. Tokens expire in 15 minutes and seven days. POST /refresh rotates both tokens. POST /logout invalidates the session.

| Method | Path | Purpose |
|---|---|---|
| GET | /state | Current user, services, metrics, incidents, alerts and analytics inputs |
| GET | /incidents/{id} | Timeline, evidence, recommended actions, feedback and resolved history |
| POST | /incidents or /incidents/{id} | Create or submit all editable fields |
| POST | /investigate/{id} | Queue diagnosis after commit |
| POST | /recommendations/{rid} | Record rating, failed attempt or explicit sandbox approval |
| POST | /simulate/{n} | Inject scenario index 0 through 5 |
| GET | /knowledge?q=pool&semantic=true | Retrieve articles and history |
| POST | /articles or /articles/{id} | Create, edit, review or archive |
| POST | /profile | Own display name, notifications, theme and optional password change |
| POST | /users, /settings, /services, /reset | Administrator operations |
| WS | /live | Authenticated refresh signals and keepalive |

## Detection and learning

[worker.py](backend/worker.py) polls approved URLs. [services.py](backend/services.py) persists each metric and health check, detects threshold breaches, reuses unresolved signatures and suppresses repeated alerts during cooldown. Radar flags three successive rises or a measurement above the preceding mean plus three population standard deviations, with a 60% threshold floor. Three identical log entries also trigger an alert. Signals remain visible for 24 hours and are not forecasts.

[intelligence.py](backend/intelligence.py) redacts common key/value secrets and normalizes whitespace. A local 256-dimensional vector combines six diagnostic concept indicators and hashed terms. PostgreSQL orders candidates by pgvector cosine distance. SQLite computes cosine locally. Service matches and historical ratings adjust rank. Displayed similarity is raw cosine scaled by 100. Vocabulary outside the incident patterns relies on word overlap. Historical reports are linked by incident ID. Input is passed as untrusted data, validated responses are advisory, and no generated text is evaluated as code. Provider availability is evaluated on each request with two attempts and a 15-second HTTP timeout. The postmortem stores verified inputs first and can append a model draft. Sandbox verification tests simulated measurements only.

## Metric definitions

Dashboard counts use browser-local calendar days. Open count compares with the midnight backlog. Resolution duration runs from creation to the latest resolution. Uptime counts non-outage observations across services during the last 24 hours versus the preceding 24 hours. Health counts only operational services as healthy. The service view uses up to 1,000 latest samples per service. Recorded samples are weighted equally. Empty denominators display a dash.

Analytics uses incidents created within the selected window. MTTD estimates onset from the previous sample or a seeded timestamp. Recurrence means a previous same-title case for that service. Sandbox acceptance compares approved recommendations to generated recommendations in the window. Action success counts verified sandbox attempts among recorded attempts. Reopening clears current resolution time while preserving prior events and reports.

## Operating limits

This build targets a single team and demo-scale data. The client paginates a state snapshot. Move filters, aggregations and pagination into SQL and introduce retention before growing the dataset. Production deployment needs shared rate limits, durable work queues, multi-worker event delivery, TLS, backups, secret rotation, reviewed network controls, monitoring of the monitor and independent security testing. Best-effort redaction cannot guarantee secret removal. The API uses same-origin requests with no cross-origin allowlist. Audit records capture authenticated mutation paths and user IDs, while case changes have separate timeline entries.
