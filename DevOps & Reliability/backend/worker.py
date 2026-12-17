import asyncio, httpx, logging
from urllib.parse import urlsplit
from .services import *


def valid(url):
    p = urlsplit(url)
    return (
        p.scheme in ("http", "https")
        and p.hostname in os.getenv("MONITOR_HOSTS", "").split(",")
        and not p.username
        and not p.password
        and not p.query
        and not p.fragment
        and "\\" not in url
    )


async def probe(s):
    start = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            async with client.stream("GET", s["url"]) as r:
                failed = not r.is_success
    except httpx.HTTPError:
        failed = True
    return dict(
        latency=round(1000 * (time.monotonic() - start)),
        errors=100 if failed else 0,
        cpu=None,
        memory=None,
    ), failed


async def worker(lock, publish):
    while True:
        try:
            with engine.connect() as c:
                interval = config(c)["interval"]
                targets = rows(c, services, services.c.url.is_not(None))
            for s in targets:
                if not valid(s["url"]):
                    continue
                v, failed = await probe(s)
                async with lock:
                    with engine.begin() as c:
                        id = monitor(c, s["id"], v, offline=failed)
                        fresh = id and not rows(c, analysis, analysis.c.incident == id)
                await publish()
                if fresh:
                    await asyncio.to_thread(investigate, id)
                    await publish()
            await asyncio.sleep(interval)
        except Exception:
            logging.exception("Monitoring cycle failed")
            await asyncio.sleep(10)
