"""Isolated, ephemeral demo data for anonymous dashboard access."""

import os, time, secrets, shutil, tempfile
from pathlib import Path
from dataclasses import dataclass, field
import asyncio
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import create_engine, event
from sqlalchemy.pool import NullPool
from starlette.requests import HTTPConnection
from .auth import issue, origin, require, create_user
from .db import workspace, fk, meta, roles, settings, add
from .services import defaults, seed
from .lab import Target

root = Path(tempfile.mkdtemp(prefix="resolve-sandboxes-"))
template = root / "seed.db"
public = os.getenv("RESOLVE_JUDGE") == "1"


def prepare():
    if template.exists():
        return
    db = create_engine("sqlite:///" + template.as_posix())
    with db.begin() as c:
        meta.create_all(c)
        for name in ("Administrator", "Engineer", "Viewer"):
            add(c, roles, name=name)
        add(c, settings, config={**defaults, "provider": "Rules"})
        for j, name in enumerate(("Aarav", "The Prestige", "Sam"), 1):
            create_user(
                c, name, name.lower().replace(" ", ".") + "@demo.invalid", secrets.token_urlsafe(32), j
            )
        seed(c)
    db.dispose()


cookie = "judge_space"
ttl = 3600


@dataclass
class Sandbox:
    file: Path
    database: object
    last: float
    active: int = 0
    target: Target = field(default_factory=Target)
    writes: asyncio.Lock = field(default_factory=asyncio.Lock)


spaces: dict[str, Sandbox] = {}


async def health():
    return {"ready": True}


async def enter(request: Request, response: Response):
    prepare()
    now = time.monotonic()
    for key, old in list(spaces.items()):
        if now - old.last > ttl and old.active == 0:
            old.target.close()
            old.database.dispose()
            old.file.unlink(missing_ok=True)
            spaces.pop(key)
    require(len(spaces) < 64, "All demo slots are in use. Please try later.", 503)
    key = secrets.token_urlsafe(24)
    path = root / (key + ".db")
    shutil.copyfile(template, path)
    db = create_engine("sqlite:///" + path.as_posix(), poolclass=NullPool)
    event.listen(db, "connect", fk)
    with db.begin() as c:
        issue(c, 2, response)
    spaces[key] = Sandbox(path, db, now)
    response.set_cookie(
        cookie,
        key,
        max_age=86400,
        httponly=True,
        secure=origin.startswith("https://"),
        samesite="strict",
        path="/api/v1",
    )
    return True


class Isolate:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        kind = scope["type"]
        if kind not in ("http", "websocket") or not scope["path"].startswith(
            "/api/v1/"
        ):
            return await self.app(scope, receive, send)
        conn = HTTPConnection(scope)
        path = scope["path"].rstrip("/")

        async def deny(status, reason):
            if kind == "websocket":
                await send({"type": "websocket.close", "code": 1008})
            else:
                await JSONResponse({"detail": reason}, status)(scope, receive, send)

        if int(conn.headers.get("content-length") or 0) > 100000:
            return await deny(413, "Request too large")
        if path == "/api/v1/sandbox":
            return await self.app(scope, receive, send)
        if not public and cookie not in conn.cookies:
            return await self.app(scope, receive, send)
        if path in (
            "/api/v1/login",
            "/api/v1/services",
            "/api/v1/users",
            "/api/v1/settings",
            "/api/v1/reset",
        ):
            return await deny(403, "Administrator access is disabled in this demo")
        space = spaces.get(conn.cookies.get(cookie))
        now = time.monotonic()
        if not space or now - space.last > ttl:
            return await deny(401, "Open a new sandbox")
        if kind == "http":
            space.last = now
        conn.state.sandbox = True
        conn.state.lab = space.target
        conn.state.writes = space.writes
        token = workspace.set(space.database)
        space.active += 1
        try:
            await self.app(scope, receive, send)
        finally:
            space.active -= 1
            workspace.reset(token)
