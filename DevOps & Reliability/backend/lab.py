"""Bounded loopback HTTP service and measured failure experiments for demo sessions."""

import asyncio
import json
import secrets
import time
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from .auth import require
from .db import (
    actions, add, checks, inc, logs, metrics, one, rows, services, update,
)
from .services import config, finish, monitor, record, sample
from .intelligence import Diagnosis, Step

NAME = "Failure Lab HTTP"
DELAY = 1.2
SIGNATURES = {
    "delay": "HTTP lab · Latency spike",
    "error": "HTTP lab · Service outage",
}


class Experiment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["check", "delay", "error"]


class Target:
    """One private HTTP listener per sandbox. Callers cannot choose a destination."""

    def __init__(self):
        self.mode = "healthy"
        self.server = None
        self.timer = None
        self.path = "/health/" + secrets.token_hex(16)

    def close(self):
        if self.timer:
            self.timer.cancel()
        if self.server:
            self.server.close()
            self.server = None

    async def serve(self, reader, writer):
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 2)
            if head.split(b"\r\n", 1)[0] != f"GET {self.path} HTTP/1.1".encode():
                return
            mode = self.mode
            if mode == "delay":
                await asyncio.sleep(DELAY)
            failed = mode == "error"
            status = "503 Service Unavailable" if failed else "200 OK"
            body = b'{"status":"unavailable"}' if failed else b'{"status":"ok"}'
            writer.write(
                (f"HTTP/1.1 {status}\r\nContent-Type: application/json\r\n"
                 f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n").encode()
                + body
            )
            await writer.drain()
        except (TimeoutError, ConnectionError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
            pass
        finally:
            writer.close()

    async def probe(self, phase):
        try:
            if not self.server:
                self.server = await asyncio.start_server(
                    self.serve, "127.0.0.1", 0, limit=4096, backlog=4
                )
            if self.timer:
                self.timer.cancel()
            self.timer = asyncio.get_running_loop().call_later(60, self.close)
            port = self.server.sockets[0].getsockname()[1]
            async with httpx.AsyncClient(trust_env=False, timeout=4, follow_redirects=False) as client:
                start = time.perf_counter()
                response = await client.get(f"http://127.0.0.1:{port}{self.path}")
                latency = round((time.perf_counter() - start) * 1000, 2)
        except (OSError, httpx.HTTPError) as exc:
            raise HTTPException(503, "Lab service unreachable. Retry the check.") from exc
        return dict(
            phase=phase, code=response.status_code, body=response.text,
            latency=latency, at=time.time(),
        )


def is_lab(case):
    return bool(case["demo"] and case["signature"] in SIGNATURES.values())


def diagnose_lab(case, context, limit):
    delay = case["signature"] == SIGNATURES["delay"]
    evidence = "Response time exceeded the limit" if delay else "The service returned HTTP 503"
    cause = "Injected response delay" if delay else "The lab responder is in unavailable mode"
    step = Step(
        action="Remove the delay" if delay else "Restore normal HTTP responses",
        explanation=f"{evidence} after a healthy baseline.",
        impact="Only the private test service changes.",
        risk="Low",
        prerequisites="Compare the baseline and fault responses before approving.",
        verification=f"Two consecutive HTTP 200 responses below {limit} ms.",
        rollback="If verification fails, restore the fault and leave the incident open.",
    )
    prior = next((h for h in context["history"] if h["repeat"] and h["feedback"] != "Incorrect"), None)
    if prior:
        step.explanation += f" The same fault was resolved in INC-{prior['id']:04d}. {prior['report']['fix']}."
    result = Diagnosis(
        summary=evidence, causes=[cause], confidence="High", components=[NAME],
        impact="Test requests may time out." if delay else "Test requests fail.",
        missing=[], recommendations=[step],
    )
    return "Controlled HTTP experiment", dict(
        **result.model_dump(), classification=case["signature"],
        suggested=case["severity"], evidence=context,
    )


def snapshot(c, incident=None):
    found = rows(c, services, services.c.name == NAME, 1)
    limit = config(c)["latency"]
    if not found:
        return dict(limit=limit, readings=[], active=None, service=None)
    sid = found[0]["id"]
    active = rows(
        c, inc, (inc.c.service == sid) & inc.c.signature.in_(SIGNATURES.values())
        & inc.c.resolved.is_(None), 1,
    )
    query = (select(checks.c.result).join(metrics).where(metrics.c.service == sid)
             .order_by(checks.c.id.desc()))
    if incident is not None:
        query = query.where(checks.c.result.startswith(f"lab:{incident}:"))
    readings = [
        json.loads(value.split(":", 2)[2])
        for value in c.scalars(query.limit(12)) if value.startswith("lab:")
    ]
    return dict(limit=limit, readings=readings[::-1], service=sid,
                active=active[0]["id"] if active else None)


def values(reading):
    return dict(latency=reading["latency"], errors=0 if reading["code"] == 200 else 100,
                cpu=None, memory=None)


def healthy(reading, limit):
    return reading["code"] == 200 and reading["latency"] < limit


def save_reading(c, sid, reading, incident=None, measured=False):
    if not measured:
        status = "Operational" if healthy(reading, config(c)["latency"]) else (
            "Outage" if reading["code"] != 200 else "Degraded"
        )
        sample(c, sid, values(reading), status, reading["at"])
    mid = rows(c, metrics, metrics.c.service == sid, 1)[0]["id"]
    check = rows(c, checks, checks.c.metric == mid, 1)[0]["id"]
    update(c, checks, check, result=f"lab:{incident or 0}:" + json.dumps(reading))
    if incident:
        message = (f"{reading['phase']} · GET /health · HTTP {reading['code']} · "
                   f"{reading['latency']} ms · {reading['body']}")
        record(c, incident, message)
        add(c, logs, incident=incident, body=message)
    return check


async def experiment(c, target, mode):
    state = snapshot(c)
    sid = state["service"] or add(c, services, name=NAME, dependencies="Private HTTP responder")
    active = state["active"]
    limit = state["limit"]
    require(not active or mode == "check", "Recover the current lab incident first.", 409)
    baseline = None
    if not active:
        target.mode = "healthy"
        baseline = await target.probe("Baseline")
        require(healthy(baseline, limit), "Baseline outside limits. Retry before injecting a fault.", 503)
        check = save_reading(c, sid, baseline)
        if mode == "check":
            return None
    else:
        signature = one(c, inc, active)["signature"]
        mode = next(k for k, v in SIGNATURES.items() if v == signature)
    target.mode = mode
    reading = await target.probe("Recheck" if active else "Fault")
    require(
        (mode == "error" and reading["code"] == 503)
        or (mode == "delay" and reading["code"] == 200 and reading["latency"] >= limit),
        "The probe did not confirm the selected fault. Retry the experiment.", 503,
    )
    incident = monitor(c, sid, values(reading), SIGNATURES[mode], reading["code"] == 503)
    if baseline:
        update(c, checks, check, result=f"lab:{incident}:" + json.dumps(baseline))
        record(c, incident, f"Baseline · HTTP 200 · {baseline['latency']} ms")
    save_reading(c, sid, reading, incident, measured=True)
    return incident


async def recover(c, target, case, actor, recommendation):
    incident, sid = case["id"], case["service"]
    require(snapshot(c)["active"] == incident, "This experiment is no longer active.", 409)
    fault = next(k for k, v in SIGNATURES.items() if v == case["signature"])
    target.mode = "healthy"
    verified = False
    try:
        probes = [await target.probe(f"Recovery {n}") for n in (1, 2)]
        for reading in probes:
            save_reading(c, sid, reading, incident)
        verified = all(healthy(p, config(c)["latency"]) for p in probes)
        add(c, actions, actor=actor, incident=incident, recommendation=recommendation,
            outcome="Verified (HTTP lab)" if verified else "Failed")
        if not verified:
            record(c, incident, "Verification failed. Fault restored. Incident remains open.", True)
            return False
        cause = "Injected 1,200 ms response delay" if fault == "delay" else "Injected HTTP 503 response"
        fix = "Removed the lab fault and verified two healthy HTTP responses"
        record(c, incident, fix, True)
        finish(c, incident, cause, fix)
        return True
    finally:
        if not verified:
            target.mode = fault
