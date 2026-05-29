"""
AI Workforce — Backend
Autonomous AI agents that take freelance jobs, learn customer preferences,
complete the work, and get paid via Stripe.
"""

from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends, Cookie
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import httpx
import asyncio
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta

from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout,
    CheckoutSessionRequest,
)

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# ---------- DB ----------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
STRIPE_API_KEY = os.environ["STRIPE_API_KEY"]

# ---------- App ----------
app = FastAPI(title="AI Workforce API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("aiworkforce")


# =====================================================================
# MODELS
# =====================================================================
def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str = Field(default_factory=utcnow_iso)


class Agent(BaseModel):
    agent_id: str
    name: str
    role: str                  # "writer" | "data_manager"
    model_provider: str        # "anthropic" | "gemini"
    model_name: str
    description: str
    skills: List[str]
    rate_usd: float            # per job baseline
    jobs_completed: int = 0
    total_earned_usd: float = 0.0


class Job(BaseModel):
    job_id: str
    owner_user_id: Optional[str] = None  # operator owner (None for portal jobs)
    title: str
    brief: str
    source: str                          # "manual" | "remotive" | "portal"
    source_url: Optional[str] = None
    client_name: Optional[str] = None
    client_email: Optional[str] = None
    budget_usd: float = 50.0
    status: str = "queued"               # queued | processing | drafted | accepted | paid
    assigned_agent_id: Optional[str] = None
    draft_output: Optional[str] = None
    payment_status: str = "unpaid"       # unpaid | paid
    created_at: str = Field(default_factory=utcnow_iso)
    updated_at: str = Field(default_factory=utcnow_iso)


class ClientMemory(BaseModel):
    memory_id: str
    client_email: str
    note: str
    tags: List[str] = Field(default_factory=list)
    created_at: str = Field(default_factory=utcnow_iso)


# =====================================================================
# SEED AGENTS
# =====================================================================
SEED_AGENTS = [
    {
        "agent_id": "agent_writer_01",
        "name": "Aria",
        "role": "writer",
        "model_provider": "anthropic",
        "model_name": "claude-sonnet-4-6",
        "description": "Senior copywriter. Crafts blog posts, marketing copy, scripts, and long-form articles with strong narrative voice.",
        "skills": ["blog writing", "copywriting", "email", "scripts", "SEO"],
        "rate_usd": 75.0,
        "jobs_completed": 0,
        "total_earned_usd": 0.0,
    },
    {
        "agent_id": "agent_data_01",
        "name": "Dax",
        "role": "data_manager",
        "model_provider": "gemini",
        "model_name": "gemini-3-flash-preview",
        "description": "Data wrangler. Cleans CSVs, normalises records, extracts structured info, builds summaries from raw text.",
        "skills": ["CSV cleaning", "data extraction", "summarisation", "tagging", "deduplication"],
        "rate_usd": 40.0,
        "jobs_completed": 0,
        "total_earned_usd": 0.0,
    },
]


async def ensure_seed():
    for a in SEED_AGENTS:
        await db.agents.update_one({"agent_id": a["agent_id"]}, {"$setOnInsert": a}, upsert=True)
        # Backfill defaults for existing rows missing the counters
        await db.agents.update_one(
            {"agent_id": a["agent_id"], "jobs_completed": {"$exists": False}},
            {"$set": {"jobs_completed": 0, "total_earned_usd": 0.0}},
        )


@app.on_event("startup")
async def on_start():
    await ensure_seed()
    log.info("AI Workforce backend ready")


@app.on_event("shutdown")
async def on_stop():
    client.close()


# =====================================================================
# AUTH (Emergent Google OAuth)
# =====================================================================
async def get_current_user(request: Request) -> User:
    """Reads session_token from cookie OR Authorization Bearer header."""
    token = request.cookies.get("session_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not sess:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = sess["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")

    user_doc = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user_doc)


@api.post("/auth/session")
async def auth_session(request: Request, response: Response):
    """Exchange session_id (from URL fragment) for a persistent session_token."""
    session_id = request.headers.get("X-Session-ID")
    if not session_id:
        body = await request.json()
        session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id missing")

    async with httpx.AsyncClient(timeout=15) as hc:
        r = await hc.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id},
        )
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid Emergent session")
    data = r.json()

    email = data["email"]
    name = data.get("name", email.split("@")[0])
    picture = data.get("picture")
    session_token = data["session_token"]

    # upsert user
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one({"user_id": user_id}, {"$set": {"name": name, "picture": picture}})
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": utcnow_iso(),
        })

    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at.isoformat(),
        "created_at": utcnow_iso(),
    })

    response.set_cookie(
        "session_token",
        session_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=7 * 24 * 60 * 60,
    )
    user_doc = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return user_doc


@api.get("/auth/me")
async def auth_me(user: User = Depends(get_current_user)):
    return user.model_dump()


@api.post("/auth/logout")
async def auth_logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# =====================================================================
# AGENTS
# =====================================================================
@api.get("/agents")
async def list_agents():
    agents = await db.agents.find({}, {"_id": 0}).to_list(20)
    return agents


@api.get("/agents/{agent_id}")
async def get_agent(agent_id: str):
    a = await db.agents.find_one({"agent_id": agent_id}, {"_id": 0})
    if not a:
        raise HTTPException(404, "Agent not found")
    return a


# =====================================================================
# JOB FEED (Remotive public API)
# =====================================================================
@api.get("/feed/remotive")
async def remotive_feed(category: Optional[str] = None, limit: int = 12):
    """Public Remotive remote-jobs feed. Free, no API key needed."""
    params = {"limit": limit}
    if category:
        params["category"] = category
    try:
        async with httpx.AsyncClient(timeout=15) as hc:
            r = await hc.get("https://remotive.com/api/remote-jobs", params=params)
        data = r.json()
        jobs = data.get("jobs", [])[:limit]
        # Slim down payload
        clean = [{
            "external_id": str(j.get("id")),
            "title": j.get("title"),
            "company": j.get("company_name"),
            "category": j.get("category"),
            "job_type": j.get("job_type"),
            "salary": j.get("salary"),
            "url": j.get("url"),
            "tags": j.get("tags", [])[:6],
            "description_snippet": (j.get("description", "")[:400] or "") + "...",
        } for j in jobs]
        return {"jobs": clean}
    except Exception as e:
        log.exception("remotive fetch failed")
        return {"jobs": [], "error": str(e)}


# =====================================================================
# JOBS (operator-owned)
# =====================================================================
class JobCreate(BaseModel):
    title: str
    brief: str
    source: str = "manual"
    source_url: Optional[str] = None
    client_name: Optional[str] = None
    client_email: Optional[str] = None
    budget_usd: float = 50.0


@api.post("/jobs")
async def create_job(payload: JobCreate, user: User = Depends(get_current_user)):
    job = Job(
        job_id=f"job_{uuid.uuid4().hex[:10]}",
        owner_user_id=user.user_id,
        **payload.model_dump(),
    )
    await db.jobs.insert_one(job.model_dump())
    return job.model_dump()


@api.get("/jobs")
async def list_jobs(user: User = Depends(get_current_user)):
    jobs = await db.jobs.find(
        {"$or": [{"owner_user_id": user.user_id}, {"source": "portal"}]},
        {"_id": 0},
    ).sort("created_at", -1).to_list(200)
    return jobs


@api.get("/jobs/{job_id}")
async def get_job(job_id: str, user: User = Depends(get_current_user)):
    j = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    if not j:
        raise HTTPException(404, "Job not found")
    return j


# =====================================================================
# AI EXECUTION + MEMORY
# =====================================================================
async def fetch_client_memories(client_email: Optional[str]) -> List[Dict[str, Any]]:
    if not client_email:
        return []
    return await db.client_memories.find(
        {"client_email": client_email}, {"_id": 0}
    ).sort("created_at", -1).to_list(20)


def build_system_prompt(agent: Dict[str, Any], memories: List[Dict[str, Any]]) -> str:
    base = (
        f"You are {agent['name']}, an autonomous AI freelancer specialising as a "
        f"{agent['role'].replace('_', ' ')}. {agent['description']}\n\n"
        "You are completing a paid client job. Deliver a high-quality, ready-to-ship output. "
        "Be specific, actionable, and structured. Do not apologise or hedge."
    )
    if memories:
        prefs = "\n".join(f"- {m['note']}" for m in memories[:10])
        base += (
            "\n\n=== CLIENT MEMORY (recall what you've learned about this client) ===\n"
            f"{prefs}\n\nApply these preferences carefully when producing the deliverable."
        )
    return base


async def run_agent(agent: Dict[str, Any], job: Dict[str, Any]) -> str:
    memories = await fetch_client_memories(job.get("client_email"))
    system = build_system_prompt(agent, memories)
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"job_{job['job_id']}",
        system_message=system,
    ).with_model(agent["model_provider"], agent["model_name"])

    user_msg = UserMessage(text=(
        f"JOB TITLE: {job['title']}\n\n"
        f"BRIEF:\n{job['brief']}\n\n"
        f"BUDGET: ${job.get('budget_usd', 0):.2f}\n\n"
        "Produce the final deliverable now. Use clear sections and headings where appropriate."
    ))
    return await chat.send_message(user_msg)


@api.post("/jobs/{job_id}/process")
async def process_job(job_id: str, user: User = Depends(get_current_user)):
    job = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    if not job:
        raise HTTPException(404, "Job not found")

    # Choose agent: writer for text-y jobs, data_manager otherwise
    title_lower = (job["title"] + " " + job["brief"]).lower()
    data_words = ["csv", "data", "spreadsheet", "extract", "clean", "scrape", "table"]
    role = "data_manager" if any(w in title_lower for w in data_words) else "writer"
    agent = await db.agents.find_one({"role": role}, {"_id": 0})

    await db.jobs.update_one(
        {"job_id": job_id},
        {"$set": {"status": "processing", "assigned_agent_id": agent["agent_id"], "updated_at": utcnow_iso()}},
    )

    try:
        output = await run_agent(agent, job)
    except Exception as e:
        log.exception("agent failed")
        await db.jobs.update_one(
            {"job_id": job_id},
            {"$set": {"status": "queued", "updated_at": utcnow_iso()}},
        )
        raise HTTPException(500, f"Agent failed: {e}")

    await db.jobs.update_one(
        {"job_id": job_id},
        {"$set": {"status": "drafted", "draft_output": output, "updated_at": utcnow_iso()}},
    )
    updated = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    return updated


class AcceptBody(BaseModel):
    feedback: Optional[str] = None


@api.post("/jobs/{job_id}/accept")
async def accept_job(job_id: str, body: AcceptBody, user: User = Depends(get_current_user)):
    job = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    if not job:
        raise HTTPException(404, "Job not found")

    await db.jobs.update_one(
        {"job_id": job_id},
        {"$set": {"status": "accepted", "updated_at": utcnow_iso()}},
    )

    # Increment agent stats
    if job.get("assigned_agent_id"):
        await db.agents.update_one(
            {"agent_id": job["assigned_agent_id"]},
            {"$inc": {"jobs_completed": 1, "total_earned_usd": float(job.get("budget_usd", 0))}},
        )

    # Save learning memory if feedback supplied
    if body.feedback and job.get("client_email"):
        mem = ClientMemory(
            memory_id=f"mem_{uuid.uuid4().hex[:10]}",
            client_email=job["client_email"],
            note=body.feedback,
            tags=[job.get("source", "manual")],
        )
        await db.client_memories.insert_one(mem.model_dump())

    return {"ok": True}


class MemoryCreate(BaseModel):
    client_email: str
    note: str
    tags: List[str] = []


@api.post("/memories")
async def create_memory(payload: MemoryCreate, user: User = Depends(get_current_user)):
    mem = ClientMemory(
        memory_id=f"mem_{uuid.uuid4().hex[:10]}",
        **payload.model_dump(),
    )
    await db.client_memories.insert_one(mem.model_dump())
    return mem.model_dump()


@api.get("/memories")
async def list_memories(client_email: Optional[str] = None, user: User = Depends(get_current_user)):
    q = {"client_email": client_email} if client_email else {}
    items = await db.client_memories.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return items


@api.delete("/memories/{memory_id}")
async def delete_memory(memory_id: str, user: User = Depends(get_current_user)):
    await db.client_memories.delete_one({"memory_id": memory_id})
    return {"ok": True}


# =====================================================================
# STATS
# =====================================================================
@api.get("/stats/overview")
async def stats_overview(user: User = Depends(get_current_user)):
    jobs = await db.jobs.find(
        {"$or": [{"owner_user_id": user.user_id}, {"source": "portal"}]},
        {"_id": 0},
    ).to_list(1000)
    revenue = sum(float(j.get("budget_usd", 0)) for j in jobs if j.get("payment_status") == "paid")
    pending = sum(float(j.get("budget_usd", 0)) for j in jobs if j.get("status") == "accepted" and j.get("payment_status") != "paid")
    return {
        "total_jobs": len(jobs),
        "in_progress": sum(1 for j in jobs if j.get("status") in ("queued", "processing", "drafted")),
        "accepted": sum(1 for j in jobs if j.get("status") == "accepted"),
        "revenue_usd": round(revenue, 2),
        "pending_usd": round(pending, 2),
        "memory_count": await db.client_memories.count_documents({}),
    }


# =====================================================================
# CLIENT PORTAL (public — no auth)
# =====================================================================
class PortalJobCreate(BaseModel):
    title: str
    brief: str
    client_name: str
    client_email: EmailStr
    budget_usd: float = 50.0


@api.post("/portal/jobs")
async def portal_create_job(payload: PortalJobCreate):
    job = Job(
        job_id=f"job_{uuid.uuid4().hex[:10]}",
        owner_user_id=None,
        source="portal",
        **payload.model_dump(),
    )
    await db.jobs.insert_one(job.model_dump())
    return job.model_dump()


@api.get("/portal/jobs/{job_id}")
async def portal_get_job(job_id: str):
    j = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    if not j or j.get("source") != "portal":
        raise HTTPException(404, "Job not found")
    return j


# =====================================================================
# STRIPE PAYMENTS
# =====================================================================
class CheckoutCreate(BaseModel):
    job_id: str
    origin_url: str


@api.post("/payments/checkout/session")
async def create_checkout(payload: CheckoutCreate, request: Request):
    job = await db.jobs.find_one({"job_id": payload.job_id}, {"_id": 0})
    if not job:
        raise HTTPException(404, "Job not found")
    if job.get("status") not in ("drafted", "accepted"):
        raise HTTPException(400, "Job is not ready for payment")

    # Server-controlled amount (no frontend manipulation)
    amount = float(job.get("budget_usd", 50.0))

    host_url = str(request.base_url)
    webhook_url = f"{host_url.rstrip('/')}/api/webhook/stripe"
    sc = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)

    origin = payload.origin_url.rstrip("/")
    req = CheckoutSessionRequest(
        amount=amount,
        currency="usd",
        success_url=f"{origin}/portal/success?session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{origin}/portal/job/{payload.job_id}",
        metadata={"job_id": payload.job_id, "type": "job_payment"},
    )
    session = await sc.create_checkout_session(req)

    await db.payment_transactions.insert_one({
        "session_id": session.session_id,
        "job_id": payload.job_id,
        "amount": amount,
        "currency": "usd",
        "status": "initiated",
        "payment_status": "pending",
        "metadata": {"job_id": payload.job_id},
        "created_at": utcnow_iso(),
    })
    return {"url": session.url, "session_id": session.session_id}


@api.get("/payments/checkout/status/{session_id}")
async def checkout_status(session_id: str, request: Request):
    host_url = str(request.base_url)
    webhook_url = f"{host_url.rstrip('/')}/api/webhook/stripe"
    sc = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)
    status = await sc.get_checkout_status(session_id)

    tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if tx and tx.get("payment_status") != "paid":
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"status": status.status, "payment_status": status.payment_status}},
        )
        if status.payment_status == "paid":
            job_id = tx.get("job_id")
            if job_id:
                await db.jobs.update_one(
                    {"job_id": job_id},
                    {"$set": {"payment_status": "paid", "status": "paid", "updated_at": utcnow_iso()}},
                )
    return {
        "status": status.status,
        "payment_status": status.payment_status,
        "amount_total": status.amount_total,
        "currency": status.currency,
    }


@api.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    sig = request.headers.get("Stripe-Signature", "")
    sc = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url="")
    try:
        evt = await sc.handle_webhook(body, sig)
    except Exception as e:
        log.exception("webhook parse fail")
        raise HTTPException(400, str(e))

    if evt.payment_status == "paid":
        await db.payment_transactions.update_one(
            {"session_id": evt.session_id},
            {"$set": {"payment_status": "paid", "status": "complete"}},
        )
        meta = evt.metadata or {}
        job_id = meta.get("job_id")
        if job_id:
            await db.jobs.update_one(
                {"job_id": job_id},
                {"$set": {"payment_status": "paid", "status": "paid", "updated_at": utcnow_iso()}},
            )
    return {"received": True}


# =====================================================================
# Mount + CORS
# =====================================================================
@api.get("/")
async def root():
    return {"service": "AI Workforce", "status": "ok"}


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
