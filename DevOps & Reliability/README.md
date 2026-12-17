# ResolveOps AI

A single-team operations console. The six demo failures run entirely inside the application. Only explicitly registered HTTP probes and configured model calls use external endpoints.

## Self-guided evaluation

In the demo dashboard choose **Start guided demo**. Measure the baseline, introduce a fixed 1.2-second delay or HTTP 503, review the measured responses and approve removal of the fault. Two healthy requests are required. Rate the recommendation, repeat the failure, inspect the previous resolution, then approve the second recovery. Finish with a log excerpt. The lab measures a private loopback service, so its readings exclude internet latency. The lab runs checks on demand. It never sends requests to a judge-supplied URL.

**Analyze logs** is also available independently from Dashboard and Incidents. Use sanitized sample data only. The backend classifies recognized signatures, displays matching lines, flags high utilization, and suggests a check and verification step. Unknown signatures remain unclassified. Saving is optional. Duplicate saved excerpts for the same service reuse the active incident. The lab and log analyzer use deterministic rules. Historical ranking considers service, symptom similarity, recurring signatures and the most recent rating. No model training or paid inference is required.

## Free judge deployment

The dedicated judge configuration uses render.yaml and Dockerfile.judge. Connect the repository branch containing these files to Render as a Docker web service on the Free instance type, with Dockerfile path ./Dockerfile.judge and health path /healthz. The build exports Next.js and serves the UI, API and WebSockets from one origin. Render supplies RENDER_EXTERNAL_URL and PORT. No secret or database connection is necessary. Use one worker. The public version disables administrative access and uses isolated, ephemeral SQLite sandboxes. Cold starts and data loss on restart are expected. The public URL must be added to the submission after deployment. Until then, the PDF and notebook contain saved results from the earlier simulated workflows only.

## Start with Docker Compose

From this directory, run `docker compose up --build`. Open [ResolveOps](http://localhost:3000) once the API has finished seeding. Use the hostname localhost so the browser origin matches the CSRF check. [Interactive API documentation](http://localhost:8000/docs) and the [OpenAPI schema](http://localhost:8000/openapi.json) are served by FastAPI. Compose uses a persistent pgvector PostgreSQL 16 volume. Stop with `docker compose down`. Stop any native servers using these ports before starting Compose.

### Direct dashboard access

The default demo opens the dashboard automatically in a temporary, isolated engineer sandbox. Refreshing the page keeps the current session. Server restarts or an hour of inactivity can reset demo data. The public judge build blocks administrator login and monitoring configuration. Account-based installations with DEMO=0 still require authentication.

### Local API accounts

| Role | Email | Initial password |
|---|---|---|
| Administrator | admin@resolve.local | ResolveDemo!42 |
| Engineer | engineer@resolve.local | ResolveDemo!42 |
| Viewer | viewer@resolve.local | ResolveDemo!42 |

Only use these credentials on a private development machine. The first startup initializes the database. Each sign-in invalidates the previous session for that account.

## Run without Docker

Use Python 3.12 and Node 24. From PowerShell in the project directory run these commands in one terminal.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m alembic upgrade head
.venv\Scripts\python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In a second terminal run the following.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start -- --hostname 127.0.0.1
```

Use `npm.cmd run dev` for frontend development. Native startup defaults to resolve.db in this folder. For PostgreSQL, provision the vector extension, grant the application role schema creation rights and set DATABASE_URL to a postgresql+psycopg URL before both migration and startup. Compose supplies this automatically. [schema.sql](schema.sql) is a generated PostgreSQL reference. Use Alembic to install it.

## Three-minute demo

1. Open the dashboard. Note the open and resolved counts. Select **Services**, **Simulate incident**, then **Database connection pool exhaustion**.
2. Check **Event Timeline** for the monitoring alert. Under **AI Investigation**, inspect the latest metric readings, source, classification and hypothesis. If the model is still running, wait for the live update.
3. Open **Similar Incidents** and follow a source ID to check a prior fix. Use browser Back to return. In **Remediation**, review risk and rollback, mark a suggestion helpful, then approve sandbox recovery and confirm.
4. The simulator records two healthy samples. **Overview** displays the postmortem. Review **Services → Incident Radar**, the dashboard, and search for database in **Knowledge Base**.
5. Repeat with latency, memory, CPU, outage or deployment failure. Triggering the same unresolved scenario reuses its incident. **Settings → Reset demo** removes all simulated incidents and their linked records and replaces simulated metrics and history with a small healthy baseline. Manually created incidents remain. Reset does not restore the original 90-day chart.

For a manual incident, use **Create Incident**. Add a sanitized log excerpt, assign an engineer and run **AI Investigation**. **Update incident** supports status changes including reopening. Resolution requires an engineer-supplied verified cause and fix. No real remediation commands run.

## Configuration

No variables are required for the local demo. Compose reads an optional .env based on [.env.example](.env.example). For native runs export variables in the shell. Use URL-safe database passwords with this Compose template.

- DEMO defaults to 1. For a fresh non-demo install set DEMO=0, a unique ADMIN_PASSWORD, random JWT_SECRET, APP_DB_PASSWORD and POSTGRES_PASSWORD before first boot. Changing these later does not rewrite database users or remove demo accounts. Without JWT_SECRET the signing key changes on process restart.
- ORIGIN is the exact browser origin. HTTPS enables Secure cookies. Set API_URL when building Next.js if the upstream changes. Allow WebSocket upgrades through any proxy.
- MONITOR_HOSTS is a comma-separated list of trusted DNS names without ports, spaces or wildcards. It starts empty. Register a credential-free HTTP(S) path as administrator. The worker uses GET without redirects. Allow only hosts you control and enforce egress rules. HTTP checks report latency and a binary error observation. CPU and memory are unavailable for HTTP-only checks.
- AI_PROVIDER accepts Rules, Ollama or OpenAI. AI_MODEL and provider initialize settings once. Change them in Settings afterward. OLLAMA_URL defaults to http://localhost:11434 natively. Compose points to the Docker host. Install the chosen model separately. For compatible services configure OPENAI_BASE_URL including the version prefix and optionally OPENAI_API_KEY. Do not include /chat/completions. Model requests may send incident context, logs and history to that endpoint. Only use trusted endpoints and sanitized data. Failed or invalid responses use labelled rules. No training occurs.

## Verification

With the native environment installed run the following. Playwright requires a running demo and Microsoft Edge. It signs in and creates a resolved sandbox record. To use another installed browser channel set PW_CHANNEL. Pytest uses an isolated temporary database.

```powershell
.venv\Scripts\python -m pytest -q
.venv\Scripts\ruff check backend --select E9,F63,F7,F82
npm.cmd test
npm.cmd run lint
npm.cmd run check
npm.cmd run build
node_modules\.bin\playwright.cmd test
```

See [architecture and API notes](ARCHITECTURE.md) for data flow, metrics, limits and deployment considerations.

## Files-only hackathon submission

The Drive folder contains a PDF, a self-contained Colab notebook with saved results and a source ZIP. Open the notebook with Google Colaboratory and use Runtime > Run all. The measurement challenge uses only the Python standard library. The optional replay may fetch backend dependencies. Each replay runs the actual API in a temporary folder without exposing a network port, with an isolated SQLite database and freshly generated credentials. Approval is off by default. No LLM or hosted web service is required.

The notebook includes an independent demonstration classifier in submission/challenge.py. It compares six normalized measurements with two nearby observations per class across 21 hand-authored examples. Pool use and rollout status are extra experimental inputs. The application replay uses the existing rule-based engine and historical retrieval. These synthetic cases do not measure accuracy on production traffic.

To regenerate the files, install the main Python requirements plus nbformat, reportlab and pymupdf. Run python submission/build.py followed by python submission/report.py from the project root. The report uses the included test-results/layout1440.png. The six test cases each start from a clean seed so incident IDs repeat.
