from contextlib import asynccontextmanager
from collections import defaultdict
from typing import Literal
import asyncio
from fastapi import (
    FastAPI,
    Request,
    Response,
    WebSocket,
    BackgroundTasks,
    Depends,
    APIRouter,
)
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.exc import NoResultFound, IntegrityError
from .services import *
from .auth import *
from .worker import worker, valid
from .intelligence import clean, cosine
from . import lab
from . import log_analysis

lock = asyncio.Lock()
clients = set()


async def publish():
    for ws in list(clients):
        if ws.state.database is not engine.pool:
            continue
        try:
            await asyncio.wait_for(ws.send_text("refresh"), 2)
        except Exception:
            clients.discard(ws)


async def job(fn, id):
    await asyncio.to_thread(fn, id)
    await publish()


@asynccontextmanager
async def lifespan(app):
    if os.getenv("RESOLVE_JUDGE") == "1":
        from .sandbox import prepare

        prepare()
        yield
        return
    with engine.begin() as c:
        if not rows(c, roles):
            for name in ("Administrator", "Engineer", "Viewer"):
                add(c, roles, name=name)
            add(c, settings, config=defaults)
            demo = os.getenv("DEMO", "1") == "1"
            for j, name in enumerate(["Aarav", "The Prestige", "Sam"] if demo else ["Admin"]):
                create_user(
                    c,
                    name,
                    ["admin", "engineer", "viewer"][j] + "@resolve.local",
                    os.getenv("ADMIN_PASSWORD", "ResolveDemo!42")
                    if demo
                    else os.environ["ADMIN_PASSWORD"],
                    j + 1,
                )
            if demo:
                seed(c)
    task = asyncio.create_task(worker(lock, publish))
    yield
    task.cancel()


app = FastAPI(title="ResolveOps AI", lifespan=lifespan)
api = APIRouter(prefix="/api/v1")
hits = defaultdict(list)


@app.middleware("http")
async def protect(r: Request, call_next):
    if r.method != "GET":
        if (
            r.headers.get("x-resolve") != "1"
            or r.headers.get("origin", origin) != origin
        ):
            return JSONResponse({"detail": "Invalid origin"}, 403)
        k = (r.client.host, r.url.path.endswith("/login"))
        now = time.time()
        hits[k] = [x for x in hits[k] if x > now - 60]
        if len(hits[k]) >= (12 if k[1] else 120):
            return JSONResponse({"detail": "Try again in one minute"}, 429)
        hits[k].append(now)
        async with getattr(r.state, "writes", lock):
            res = await call_next(r)
        if res.status_code < 300:
            await publish()
    else:
        res = await call_next(r)
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


@app.exception_handler(NoResultFound)
async def missing(*args):
    return JSONResponse({"detail": "Record not found"}, 404)


@app.exception_handler(IntegrityError)
async def conflict(*args):
    return JSONResponse({"detail": "Duplicate or invalid record"}, 409)


@api.websocket("/live")
async def live(ws: WebSocket):
    try:
        require(ws.headers.get("origin") == origin)
        with engine.connect() as c:
            current(c, ws)
        await ws.accept()
        ws.state.database = engine.pool
        clients.add(ws)
        while True:
            await asyncio.sleep(20)
            with engine.connect() as c:
                current(c, ws)
            await ws.send_text("ping")
    except Exception:
        clients.discard(ws)
    finally:
        try:
            await ws.close()
        except Exception:
            pass


class Login(BaseModel):
    email: str
    password: str = Field(max_length=256)


@api.post("/login")
def login(body: Login, response: Response):
    with engine.begin() as c:
        found = rows(c, users, users.c.email == body.email.lower())
        require(
            found and check(found[0], body.password), "Invalid email or password", 401
        )
        id = found[0]["id"]
        issue(c, id, response)
        add(c, audit, actor=id, action="Sign in")
    return True


@api.post("/refresh")
def refresh(request: Request, response: Response):
    with engine.begin() as c:
        issue(c, current(c, request, "refresh")["id"], response)
    return True


def session(request: Request):
    with engine.begin() as c:
        u = current(c, request)
        u["sandbox"] = getattr(request.state, "sandbox", False)
        if request.method != "GET":
            add(c, audit, actor=u["id"], action=request.url.path)
            if request.url.path.split("/")[-1] not in ["profile", "logout"]:
                require(u["role"] <= 2)
        yield c, u


db = Depends(session, scope="function")


@api.post("/logout")
def logout(response: Response, x=db):
    c, u = x
    update(c, users, u["id"], session=None)
    for k in ("access", "refresh"):
        response.delete_cookie(k, path="/api/v1")


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    theme: Literal["Light", "Dark"]
    notify: bool
    currentPassword: str = ""
    password: str = ""


@api.post("/profile")
def profile(p: Profile, x=db):
    c, u = x
    data = dict(name=p.name, theme=p.theme, notify=int(p.notify))
    if p.password:
        require(
            check(u, p.currentPassword) and len(p.password) >= 10,
            "Check current password and use at least 10 characters",
            400,
        )
        data.update(password=hasher.hash(p.password), session=None)
    update(c, users, u["id"], **data)


class User(Login):
    name: str = Field(max_length=60)
    role: int = Field(ge=1, le=3)


@api.post("/users")
def manage(p: User, x=db):
    c, u = x
    require(u["role"] == 1)
    found = rows(c, users, users.c.email == p.email.lower())
    if found:
        id = found[0]["id"]
        require(id != u["id"], "Cannot change your own role")
        c.execute(ur.update().where(ur.c.user == id).values(role=p.role))
        update(c, users, id, session=None)
    else:
        require(
            p.name.strip() and len(p.password) >= 10, "Use at least 10 characters", 400
        )
        create_user(c, p.name, p.email, p.password, p.role)


class Config(BaseModel):
    provider: Literal["Rules", "Ollama", "OpenAI"]
    model: str = Field(min_length=1, max_length=100)
    latency: int = Field(ge=1, le=30000)
    errors: float = Field(gt=0, le=100)
    cpu: int = Field(gt=0, le=100)
    memory: int = Field(gt=0, le=100)
    interval: int = Field(ge=5, le=86400)
    cooldown: int = Field(ge=1, le=86400)


@api.post("/settings")
def configure(p: Config, x=db):
    c, u = x
    require(u["role"] == 1)
    update(c, settings, 1, config=p.model_dump())


class Service(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    url: str
    dependencies: str = ""


@api.post("/services")
def register(p: Service, x=db):
    c, u = x
    require(u["role"] == 1)
    require(
        valid(p.url),
        "Use an HTTP(S) endpoint on MONITOR_HOSTS without credentials or query strings",
        400,
    )
    return add(c, services, **p.model_dump())


@api.post("/simulate/{n}")
def trigger(n: int, bg: BackgroundTasks, x=db):
    c, u = x
    require(0 <= n < 6 and os.getenv("DEMO", "1") == "1")
    id = simulate(c, n)
    if not rows(c, analysis, analysis.c.incident == id):
        bg.add_task(job, investigate, id)
    return id


@api.post("/analyze-logs")
def analyze_logs(p: log_analysis.LogInput, x=db):
    c, _ = x
    require(p.text.strip(), "Paste a non-empty log excerpt.", 400)
    return log_analysis.inspect(c, p)


@api.post("/lab")
async def measure(p: lab.Experiment, request: Request, bg: BackgroundTasks, x=db):
    c, u = x
    require(u["sandbox"], "The Failure Lab requires a private demo sandbox.")
    incident = await lab.experiment(c, request.state.lab, p.mode)
    if incident and p.mode != "check":
        bg.add_task(job, investigate, incident)
    return dict(incident=incident, **lab.snapshot(c))


@api.post("/reset")
def reset(x=db):
    c, u = x
    require(u["role"] == 1 and os.getenv("DEMO", "1") == "1")
    c.execute(inc.delete().where(inc.c.demo == 1))
    for s in rows(c, services, services.c.url.is_(None)):
        for t in (risks, metrics):
            c.execute(t.delete().where(t.c.service == s["id"]))
        sample(c, s["id"], healthy(), "Operational")
    for j in range(6):
        title, _, cause, fix, *_ = patterns[j]
        id = open_case(
            c,
            title,
            title,
            rows(c, services, services.c.name == names[j])[0]["id"],
            demo=1,
            at=time.time() - 3600,
        )
        finish(c, id, cause, fix)


class Case(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=8000)
    service: int
    severity: Literal["P1", "P2", "P3", "P4"]
    owner: int | None = None
    status: Literal[
        "Open", "Investigating", "Identified", "In Progress", "Monitoring", "Resolved"
    ] = "Open"
    log: str = Field(default="", max_length=20000)
    cause: str = ""
    fix: str = ""


@api.post("/incidents")
@api.post("/incidents/{id}")
def save(p: Case, bg: BackgroundTasks, id: int = 0, x=db):
    c, u = x
    d = p.model_dump(exclude={"log", "cause", "fix", "status"})
    for k in ("title", "description"):
        d[k] = clean(d[k])
    require(d["title"] and d["description"], "Title and description are required", 400)
    if p.owner:
        require(
            rows(c, ur, (ur.c.user == p.owner) & (ur.c.role != 3)),
            "Choose an administrator or engineer",
            400,
        )
    if not id:
        require(
            not rows(
                c,
                inc,
                (inc.c.service == p.service)
                & (inc.c.title == d["title"])
                & (inc.c.status != "Resolved"),
            ),
            "Matching active incident exists",
            409,
        )
        id = open_case(c, **d)
    i = one(c, inc, id)
    require(not lab.is_lab(i), "Use verified HTTP recovery for lab incidents.", 409)
    if i["demo"]:
        require(p.service == i["service"], "Demo service is fixed", 400)
    if i["owner"] != p.owner:
        add(c, assign, incident=id, owner=p.owner)
    changes = [
        k + " → " + str(v)[:120]
        for k, v in dict(d, status=p.status).items()
        if v != i[k]
    ]
    if changes:
        record(c, id, u["name"] + " · " + ", ".join(changes), True)
    update(c, inc, id, **d)
    if p.log:
        line = clean(p.log)
        add(c, logs, incident=id, body=line)
        record(c, id, "Log · " + line)
        if len(rows(c, logs, (logs.c.incident == id) & (logs.c.body == line), 3)) == 3:
            add(
                c,
                risks,
                service=p.service,
                pattern="Recurring log",
                evidence=line[:200],
                action="Review matching incidents and trace the repeated error",
            )
    if p.status == "Resolved" and not i["resolved"]:
        require(p.cause.strip() and p.fix.strip(), "Enter verified cause and fix", 400)
        bg.add_task(job, enrich, finish(c, id, clean(p.cause), clean(p.fix)))
    elif p.status != "Resolved":
        update(c, inc, id, status=p.status, resolved=None)
    return id


@api.post("/investigate/{id}")
def run(id: int, bg: BackgroundTasks, x=db):
    c, u = x
    one(c, inc, id)
    record(c, id, u["name"] + " requested investigation")
    bg.add_task(job, investigate, id)


class Decision(BaseModel):
    rating: Literal["Helpful", "Incorrect", "Partial", "Approve sandbox", "Failed"]


@api.post("/recommendations/{rid}")
async def decide(rid: int, p: Decision, request: Request, bg: BackgroundTasks, x=db):
    c, u = x
    r = one(c, rec, rid)
    id = r["incident"]
    i = one(c, inc, id)
    record(c, id, u["name"] + " · " + p.rating + " · " + r["data"]["action"])
    data = dict(actor=u["id"], recommendation=rid, incident=id)
    if p.rating in ["Helpful", "Incorrect", "Partial"]:
        return add(c, feedback, **data, rating=p.rating)
    if p.rating == "Failed":
        return add(c, actions, **data, outcome="Failed")
    require(
        i["demo"] and not i["resolved"] and not one(c, services, i["service"])["url"],
        "Active sandbox cases only",
    )
    require(
        rows(c, analysis, analysis.c.incident == id, 1)[0]["id"] == r["analysis"],
        "Refresh the investigation",
        409,
    )
    if lab.is_lab(i):
        require(u["sandbox"])
        verified = await lab.recover(c, request.state.lab, i, u["id"], rid)
        return {"verified": verified}
    for _ in range(2):
        monitor(c, i["service"], baseline(c))
    require(
        all(
            m["status"] == "Operational"
            for m in rows(c, metrics, metrics.c.service == i["service"], 2)
        )
    )
    add(c, actions, **data, outcome="Verified (sandbox)")
    record(c, id, "Sandbox · two healthy checks verified", True)
    bg.add_task(
        job,
        enrich,
        finish(
            c,
            id,
            classify(i["signature"] or i["title"])[2],
            "Sandbox · " + r["data"]["action"].removeprefix("Sandbox · "),
        ),
    )


class Article(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(min_length=1, max_length=20000)
    kind: Literal["Playbook", "Guide", "Procedure"]
    status: Literal["Draft", "Reviewed", "Archived"]


@api.post("/articles")
@api.post("/articles/{id}")
def write(p: Article, id: int = 0, x=db):
    c, u = x
    if id:
        return update(c, articles, id, **p.model_dump())
    return add(c, articles, author=u["id"], **p.model_dump())


@api.get("/knowledge")
def knowledge(q: str = "", semantic: bool = False, x=db):
    c, u = x
    v = vector(q)
    a = rows(c, articles)
    if semantic and q:
        for r in a:
            r["score"] = round(100 * cosine(v, vector(r["title"] + " " + r["body"])))
        return dict(
            articles=sorted(
                [r for r in a if r["score"] > 10], key=lambda r: -r["score"]
            ),
            history=similar(c, q),
        )
    return dict(
        articles=[r for r in a if q.lower() in (r["title"] + " " + r["body"]).lower()],
        history=[
            dict(id=r["incident"], report=r)
            for r in rows(c, reports, reports.c.body.icontains(q, autoescape=True), 50)
        ],
    )


@api.get("/incidents/{id}")
def detail(id: int, x=db):
    c, u = x
    i = one(c, inc, id)
    a = rows(c, analysis, analysis.c.incident == id, 1)
    return dict(
        case=i,
        lab=lab.snapshot(c, id) if u["sandbox"] and lab.is_lab(i) else None,
        timeline=rows(c, events, events.c.incident == id)[::-1],
        similar=similar(c, symptoms(c, i), i["service"], id, i["signature"]),
        analysis=a[0] if a else None,
        steps=rows(c, rec, rec.c.analysis == a[0]["id"])[::-1] if a else [],
        reports=rows(c, reports, reports.c.incident == id),
        feedback=rows(c, feedback, feedback.c.incident == id),
    )


@api.get("/state")
def state(x=db):
    c, u = x
    sv = rows(c, services)[::-1]
    for s in sv:
        if u["role"] != 1 and s["url"]:
            s["url"] = "HTTP"
        s["samples"] = rows(c, metrics, metrics.c.service == s["id"], 1000)
    team = [
        dict(id=r.id, name=r.name, email=r.email, role=r.role)
        for r in c.execute(
            select(users.c.id, users.c.name, users.c.email, ur.c.role).join(ur)
        )
    ]
    alerts = rows(c, risks, risks.c.created_at > time.time() - 86400, 20)
    for r in alerts:
        r["history"] = similar(c, r["pattern"] + " " + r["evidence"], r["service"])[:2]
    return dict(
        user=public(u),
        lab=lab.snapshot(c) if u["sandbox"] else None,
        team=team,
        services=sv,
        incidents=rows(c, inc),
        settings=config(c),
        scenarios=[p[0] for p in patterns[:-1]]
        if os.getenv("DEMO", "1") == "1"
        else [],
        alerts=alerts,
        notifications=rows(c, notes, limit=15) if u["notify"] else [],
        actions=rows(c, actions),
        feedback=rows(c, feedback),
        recommendations=[
            dict(id=r.id, incident=r.incident, created_at=r.created_at)
            for r in c.execute(select(rec.c.id, rec.c.incident, rec.c.created_at))
        ],
    )


if os.getenv("DEMO", "1") == "1":
    from .sandbox import enter, Isolate

    app.post("/api/v1/sandbox")(enter)
    app.add_middleware(Isolate)
else:

    @app.post("/api/v1/sandbox")
    def account_required():
        return False


app.include_router(api)
