"""Single-worker judge build with no operator credentials or external monitoring."""

import os, secrets, tempfile
from pathlib import Path
from fastapi.staticfiles import StaticFiles

root = Path(tempfile.mkdtemp(prefix="resolve-judge-"))
os.environ.update(
    RESOLVE_JUDGE="1",
    DEMO="1",
    AI_PROVIDER="Rules",
    MONITOR_HOSTS="",
    DATABASE_URL="sqlite:///" + (root / "unused.db").as_posix(),
    ADMIN_PASSWORD=secrets.token_hex(32),
    ORIGIN=os.getenv("RENDER_EXTERNAL_URL")
    or os.environ.get("ORIGIN", "http://localhost:7860"),
)
from .main import app
from .sandbox import health

app.get("/healthz")(health)
app.mount(
    "/",
    StaticFiles(directory=os.environ.get("WEB_ROOT", "out"), html=True),
    name="dashboard",
)
