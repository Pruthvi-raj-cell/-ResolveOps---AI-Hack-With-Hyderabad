import os, time
from sqlalchemy import (
    Column as C,
    Integer as I,
    String as S,
    Float as F,
    JSON,
    ForeignKey,
    create_engine,
    Table,
    MetaData,
    select,
    event,
)
from pgvector.sqlalchemy import Vector

engine = create_engine(
    os.getenv("DATABASE_URL", "sqlite:///resolve.db"), pool_pre_ping=True
)
pg = engine.dialect.name == "postgresql"


def fk(db, _):
    db.execute("PRAGMA foreign_keys=ON")


if not pg:
    event.listen(engine, "connect", fk)

if os.getenv("DEMO", "1") == "1":
    from contextvars import ContextVar

    workspace = ContextVar("workspace", default=engine)

    class WorkspaceDatabase:
        def __getattr__(self, name):
            return getattr(workspace.get(), name)

    engine = WorkspaceDatabase()

meta = MetaData()


def table(name, *fields):
    return Table(
        name,
        meta,
        C("id", I, primary_key=True),
        *fields,
        C("created_at", F, index=True, default=time.time),
        C("updated_at", F, default=time.time, onupdate=time.time),
    )


def ref(key, t, nullable=False):
    return C(
        key,
        I,
        ForeignKey(t.name + ".id", ondelete="CASCADE"),
        nullable=nullable,
        index=True,
    )


def field(k, t=S):
    return C(k, t, nullable=False)


roles = table("roles", C("name", S, unique=True))
users = table(
    "users",
    field("name"),
    C("email", S, unique=True),
    field("password"),
    C("session", S),
    C("theme", S, default="Light"),
    C("notify", I, default=1),
)
ur = table(
    "user_roles", C("user", I, ForeignKey("users.id"), unique=True), ref("role", roles)
)
services = table(
    "services", C("name", S, unique=True), C("url", S), field("dependencies")
)
metrics = table(
    "service_metrics",
    ref("service", services),
    field("latency", F),
    field("errors", F),
    C("cpu", F),
    C("memory", F),
    field("status"),
)
checks = table("health_checks", ref("metric", metrics), field("result"))
inc = table(
    "incidents",
    C("title", S, index=True, nullable=False),
    field("description"),
    ref("service", services),
    ref("owner", users, True),
    field("severity"),
    C("status", S, index=True, nullable=False),
    C("signature", S, index=True),
    C("started", F),
    C("resolved", F),
    C("demo", I, default=0),
)


def child(name, *cols):
    return table(name, ref("incident", inc), *cols)


events = child("incident_events", field("message"))
logs = child("incident_logs", field("body"))
assign = child("incident_assignments", ref("owner", users, True))
analysis = child("ai_analyses", field("source"), field("result", JSON))
hyp = child("root_cause_hypotheses", ref("analysis", analysis), field("cause"))
rec = child(
    "remediation_recommendations", ref("analysis", analysis), field("data", JSON)
)
actions = child(
    "remediation_actions",
    ref("recommendation", rec),
    ref("actor", users),
    field("outcome"),
)
feedback = child(
    "recommendation_feedback",
    ref("recommendation", rec),
    ref("actor", users),
    field("rating"),
)
emb = child(
    "incident_embeddings",
    field("vector", Vector(256).with_variant(JSON(), "sqlite") if pg else JSON),
)
articles = table(
    "knowledge_articles",
    field("title"),
    field("body"),
    field("kind"),
    field("status"),
    ref("author", users),
)
reports = child(
    "postmortems", field("cause"), field("fix"), field("body"), field("duration", F)
)
notes = child("notifications", field("message"))
risks = table(
    "risk_alerts",
    ref("service", services),
    field("pattern"),
    field("evidence"),
    field("action"),
)
audit = table("audit_logs", ref("actor", users), field("action"))
settings = table("application_settings", field("config", JSON))


def rows(c, t, where=True, limit=None):
    return [
        dict(r)
        for r in c.execute(
            select(t).where(where).order_by(t.c.id.desc()).limit(limit)
        ).mappings()
    ]


def one(c, t, id):
    return dict(c.execute(select(t).where(t.c.id == id)).mappings().one())


def add(c, t, **data):
    return c.execute(t.insert().values(**data)).inserted_primary_key[0]


def update(c, t, id, **data):
    c.execute(t.update().where(t.c.id == id).values(**data))
