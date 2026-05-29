"""Backend API tests for AI Workforce."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://smart-work-learn.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


# ---------- fixtures ----------
@pytest.fixture(scope="session")
def session_token():
    """Seed user+session via mongosh and return token."""
    import subprocess
    ts = int(time.time() * 1000)
    user_id = f"test-user-{ts}"
    token = f"test_session_{ts}"
    js = f'''
db.users.insertOne({{user_id:"{user_id}",email:"test.op.{ts}@example.com",name:"Test Op",picture:"x",created_at:new Date().toISOString()}});
db.user_sessions.insertOne({{user_id:"{user_id}",session_token:"{token}",expires_at:new Date(Date.now()+7*24*60*60*1000).toISOString(),created_at:new Date().toISOString()}});
'''
    subprocess.run(["mongosh", "test_database", "--quiet", "--eval", js], check=True, capture_output=True)
    return token


@pytest.fixture(scope="session")
def auth_headers(session_token):
    return {"Authorization": f"Bearer {session_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def created_job(auth_headers):
    payload = {
        "title": "Write a 200-word product launch announcement",
        "brief": "Announce a new SaaS feature 'AI Workforce'. Friendly tone, single CTA.",
        "source": "manual",
        "client_name": "Test Client",
        "client_email": "client@testco.com",
        "budget_usd": 75.0,
    }
    r = requests.post(f"{API}/jobs", json=payload, headers=auth_headers, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- basic ----------
class TestBasic:
    def test_root(self):
        r = requests.get(f"{API}/", timeout=10)
        assert r.status_code == 200
        assert r.json()["status"] == "ok"


# ---------- agents ----------
class TestAgents:
    def test_list_agents(self):
        r = requests.get(f"{API}/agents", timeout=10)
        assert r.status_code == 200
        agents = r.json()
        assert isinstance(agents, list)
        names = {a["name"] for a in agents}
        assert "Aria" in names
        assert "Dax" in names
        aria = next(a for a in agents if a["name"] == "Aria")
        for k in ("agent_id", "name", "role", "model_provider", "model_name", "jobs_completed", "total_earned_usd"):
            assert k in aria, f"missing {k}"
        assert aria["model_provider"] == "anthropic"

    def test_get_agent_ok(self):
        r = requests.get(f"{API}/agents/agent_writer_01", timeout=10)
        assert r.status_code == 200
        assert r.json()["name"] == "Aria"

    def test_get_agent_404(self):
        r = requests.get(f"{API}/agents/does_not_exist", timeout=10)
        assert r.status_code == 404


# ---------- feed ----------
class TestFeed:
    def test_remotive(self):
        r = requests.get(f"{API}/feed/remotive?limit=5", timeout=30)
        assert r.status_code == 200
        data = r.json()
        assert "jobs" in data
        # Remotive is public, normally non-empty
        if "error" not in data:
            assert isinstance(data["jobs"], list)


# ---------- portal (public) ----------
class TestPortal:
    def test_portal_create_and_get(self):
        payload = {
            "title": "Portal: Quick blog post",
            "brief": "Write 300 words about remote work.",
            "client_name": "Portal Client",
            "client_email": "portal.client@example.com",
            "budget_usd": 60.0,
        }
        r = requests.post(f"{API}/portal/jobs", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        job = r.json()
        assert job["source"] == "portal"
        assert job["job_id"].startswith("job_")
        # GET
        r2 = requests.get(f"{API}/portal/jobs/{job['job_id']}", timeout=15)
        assert r2.status_code == 200
        assert r2.json()["job_id"] == job["job_id"]

    def test_portal_get_non_portal_returns_404(self, created_job):
        # created_job is source=manual so portal endpoint should 404
        r = requests.get(f"{API}/portal/jobs/{created_job['job_id']}", timeout=15)
        assert r.status_code == 404


# ---------- auth ----------
class TestAuth:
    def test_me_unauth(self):
        r = requests.get(f"{API}/auth/me", timeout=10)
        assert r.status_code == 401

    def test_me_with_token(self, auth_headers):
        r = requests.get(f"{API}/auth/me", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        data = r.json()
        assert "email" in data and "user_id" in data


# ---------- jobs CRUD ----------
class TestJobs:
    def test_create_job(self, created_job):
        assert created_job["source"] == "manual"
        assert created_job["status"] == "queued"
        assert created_job["owner_user_id"]

    def test_list_jobs(self, auth_headers, created_job):
        r = requests.get(f"{API}/jobs", headers=auth_headers, timeout=15)
        assert r.status_code == 200
        jobs = r.json()
        ids = [j["job_id"] for j in jobs]
        assert created_job["job_id"] in ids

    def test_get_job(self, auth_headers, created_job):
        r = requests.get(f"{API}/jobs/{created_job['job_id']}", headers=auth_headers, timeout=15)
        assert r.status_code == 200
        assert r.json()["job_id"] == created_job["job_id"]


# ---------- AI processing (real LLM) ----------
class TestProcess:
    def test_process_then_accept(self, auth_headers, created_job):
        job_id = created_job["job_id"]
        # process — real LLM call, allow up to 90s
        r = requests.post(f"{API}/jobs/{job_id}/process", headers=auth_headers, timeout=120)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["status"] == "drafted"
        assert data["draft_output"]
        assert len(data["draft_output"]) > 20
        assert data["assigned_agent_id"]

        # accept with feedback
        r2 = requests.post(
            f"{API}/jobs/{job_id}/accept",
            json={"feedback": "Loved the tone. Always keep CTA singular."},
            headers=auth_headers,
            timeout=20,
        )
        assert r2.status_code == 200

        # verify status
        r3 = requests.get(f"{API}/jobs/{job_id}", headers=auth_headers, timeout=15)
        assert r3.json()["status"] == "accepted"

        # verify memory got persisted
        r4 = requests.get(
            f"{API}/memories?client_email=client@testco.com",
            headers=auth_headers,
            timeout=15,
        )
        assert r4.status_code == 200
        memos = r4.json()
        assert any("CTA singular" in m["note"] for m in memos)


# ---------- memories CRUD ----------
class TestMemories:
    def test_crud(self, auth_headers):
        payload = {"client_email": "TEST_mem@example.com", "note": "Prefers short sentences.", "tags": ["style"]}
        r = requests.post(f"{API}/memories", json=payload, headers=auth_headers, timeout=15)
        assert r.status_code == 200
        mem = r.json()
        assert mem["client_email"] == payload["client_email"]
        mid = mem["memory_id"]

        r2 = requests.get(f"{API}/memories", headers=auth_headers, timeout=15)
        assert r2.status_code == 200
        ids = [m["memory_id"] for m in r2.json()]
        assert mid in ids

        r3 = requests.delete(f"{API}/memories/{mid}", headers=auth_headers, timeout=15)
        assert r3.status_code == 200


# ---------- stats ----------
class TestStats:
    def test_overview(self, auth_headers):
        r = requests.get(f"{API}/stats/overview", headers=auth_headers, timeout=15)
        assert r.status_code == 200
        data = r.json()
        for k in ("total_jobs", "in_progress", "revenue_usd", "pending_usd", "memory_count"):
            assert k in data, f"missing {k}"


# ---------- payments ----------
class TestPayments:
    def test_checkout_session_and_status(self, auth_headers, created_job):
        # need job in drafted/accepted; created_job test above changed status
        job_id = created_job["job_id"]
        payload = {"job_id": job_id, "origin_url": BASE_URL}
        r = requests.post(f"{API}/payments/checkout/session", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "url" in data and "session_id" in data
        assert data["url"].startswith("http")

        sid = data["session_id"]
        r2 = requests.get(f"{API}/payments/checkout/status/{sid}", timeout=30)
        assert r2.status_code == 200
        st = r2.json()
        for k in ("status", "payment_status"):
            assert k in st
