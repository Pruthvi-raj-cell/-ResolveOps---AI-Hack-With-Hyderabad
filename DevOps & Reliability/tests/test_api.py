import os, tempfile

os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mkdtemp() + "/tests.db"
os.environ.update(DEMO="1", ADMIN_PASSWORD="ResolveDemo!42", AI_PROVIDER="Rules")
from backend.main import app, meta, engine
from backend.intelligence import Diagnosis
from fastapi.testclient import TestClient
import pytest


def test_workflow():
    meta.create_all(engine)
    with TestClient(app, headers={"X-Resolve": "1"}) as client:

        def post(path, **body):
            return client.post("/api/v1/" + path, json=body)

        def get(path):
            return client.get("/api/v1/" + path).json()

        def login(role):
            assert post(
                "login", email=role + "@resolve.local", password="ResolveDemo!42"
            ).is_success

        assert client.get("/api/v1/state").status_code == 401
        login("viewer")
        assert post("simulate/0").status_code == 403
        login("engineer")
        assert post("reset").status_code == 403
        assert post("refresh").is_success
        p = dict(
            title="Test outage",
            description="offline",
            service=1,
            severity="P1",
            log="token=abcdef",
        )
        id = post("incidents", **p).json()
        assert post("incidents", **p).status_code == 409
        post(f"incidents/{id}", **p, status="Investigating")
        case = get(f"incidents/{id}")
        assert case["case"]["status"] == "Investigating" and "abcdef" not in str(case)
        for j in range(6):
            n = post(f"simulate/{j}").json()
            assert n == post(f"simulate/{j}").json()
            d = get(f"incidents/{n}")
            assert d["similar"] and d["steps"]
            assert d["analysis"]["result"]["classification"] == d["case"]["title"]
            assert d["similar"][0]["title"] == d["case"]["title"]
            assert d["analysis"]["source"] == "Rule-based diagnostics"
            assert get("state")["services"][j]["samples"][0]["status"] != "Operational"
            url = "recommendations/" + str(d["steps"][0]["id"])
            assert post(url, rating="Helpful").is_success
            assert post(url, rating="Approve sandbox").is_success
            assert post(url, rating="Approve sandbox").status_code == 403
            assert get(f"incidents/{n}")["reports"]
            assert get("state")["services"][j]["samples"][0]["status"] == "Operational"
        assert get("knowledge?q=database&semantic=true")["history"]
        engine.dispose()
        assert get(f"incidents/{n}")["case"]["status"] == "Resolved"


def test_validation():
    with pytest.raises(ValueError):
        Diagnosis.model_validate({"summary": "bad"})


def test_provider_contract_and_fallback(monkeypatch):
    from backend.intelligence import diagnose, Report, provider
    import httpx

    calls = []

    def fake(url, **kwargs):
        calls.append(url)
        payload = (
            {
                "message": {
                    "content": '{"narrative":"Test report from a fake endpoint."}'
                }
            }
            if url.endswith("/api/chat")
            else {"choices": [{"message": {"content": "{}"}}]}
        )
        return httpx.Response(200, json=payload, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", fake)
    monkeypatch.setenv("OPENAI_BASE_URL", "https://example.invalid")
    assert provider(
        dict(provider="Ollama", model="test"), "context", Report
    ).narrative.startswith("Test")
    src, d = diagnose(
        dict(provider="OpenAI", model="test"),
        dict(service="API", symptoms="Memory leak", history=[]),
    )
    assert src == "Rule-based diagnostics" and len(calls) == 3
    assert d["classification"] == "Memory leak"


def test_endpoint_policy(monkeypatch):
    from backend.worker import valid

    monkeypatch.setenv("MONITOR_HOSTS", "health.example")
    assert valid("https://health.example/live")
    assert not valid("https://health.example.invalid/")
    assert not valid("https://health.example/live?secret=private")


@pytest.fixture
def lab_client():
    meta.create_all(engine)
    with TestClient(app, headers={"X-Resolve": "1"}) as client:
        assert client.post("/api/v1/sandbox").is_success
        yield client


@pytest.mark.parametrize("fault,code", [("error", 503), ("delay", 200)])
def test_http_failure_and_verified_recovery(lab_client, fault, code):
    client = lab_client
    response = client.post("/api/v1/lab", json={"mode": fault})
    response.raise_for_status()
    lab = response.json()
    incident = lab["incident"]
    assert lab["active"] == incident and incident
    before, affected = lab["readings"]
    assert before["code"] == 200 and before["latency"] < lab["limit"]
    assert affected["code"] == code
    assert affected["at"] > before["at"]
    if fault == "delay":
        assert affected["latency"] >= 1150 > lab["limit"]
    else:
        assert "unavailable" in affected["body"]
    assert client.post("/api/v1/lab", json={"mode": fault}).status_code == 409
    repeated = client.post("/api/v1/lab", json={"mode": "check"}).json()
    assert repeated["incident"] == incident
    assert repeated["readings"][-1]["phase"] == "Recheck"
    path = f"/api/v1/incidents/{incident}"
    detail = client.get(path).json()
    assert not detail["reports"] and detail["case"]["status"] == "Open"
    assert detail["analysis"]["source"] == "Controlled HTTP experiment"
    manual = dict(detail["case"], status="Resolved", cause="bypass", fix="bypass")
    assert client.post(path, json=manual).status_code == 409
    action = "/api/v1/recommendations/" + str(detail["steps"][0]["id"])
    assert client.post(action, json={"rating": "Helpful"}).is_success
    assert client.get(path).json()["lab"]["active"] == incident
    approve = {"rating": "Approve sandbox"}
    assert client.post(action, json=approve).json() == {"verified": True}
    final = client.get(path).json()
    assert final["case"]["status"] == "Resolved" and final["reports"]
    assert final["lab"]["active"] is None
    samples = final["lab"]["readings"][-2:]
    assert [m["phase"] for m in samples] == ["Recovery 1", "Recovery 2"]
    assert all(m["code"] == 200 and m["latency"] < lab["limit"] for m in samples)
    assert client.post(action, json=approve).status_code == 403


def test_lab_rejects_untrusted_targets_and_non_sandbox_access(lab_client):
    client = lab_client
    for payload in ({"mode": "other"}, {"mode": "delay", "delay": 999},
                    {"mode": "check", "url": "https://example.invalid"}):
        assert client.post("/api/v1/lab", json=payload).status_code == 422
    client.cookies.clear()
    assert client.post("/api/v1/lab", json={"mode": "error"}).status_code == 401
    assert client.post("/api/v1/login", json={
        "email": "engineer@resolve.local", "password": "ResolveDemo!42",
    }).is_success
    assert client.post("/api/v1/lab", json={"mode": "error"}).status_code == 403


def test_lab_failed_verification_stays_open(lab_client, monkeypatch):
    from backend.lab import Target

    probe = Target.probe

    async def fail_second(self, phase):
        if phase == "Recovery 2":
            self.mode = "error"
        return await probe(self, phase)

    client = lab_client
    incident = client.post("/api/v1/lab", json={"mode": "error"}).json()["incident"]
    path = f"/api/v1/incidents/{incident}"
    rid = client.get(path).json()["steps"][0]["id"]
    monkeypatch.setattr(Target, "probe", fail_second)
    response = client.post(f"/api/v1/recommendations/{rid}", json={"rating": "Approve sandbox"})
    assert response.json() == {"verified": False}
    case = client.get(path).json()
    assert not case["reports"] and case["lab"]["active"] == incident
    assert case["lab"]["readings"][-1]["code"] == 503
    assert client.post("/api/v1/lab", json={"mode": "check"}).json()["incident"] == incident
