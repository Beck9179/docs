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

# ---------- Embeddings (vector memory) ----------
EMBED_PROXY = "https://integrations.emergentagent.com/llm/openai/v1/embeddings"
EMBED_MODEL = "text-embedding-3-small"  # 1536 dims, cheap & strong
EMBED_DIM = 1536


async def embed_texts(texts: List[str]) -> List[List[float]]:
    """Generate embeddings via Emergent proxy. Batches up to 100 inputs."""
    if not texts:
        return []
    async with httpx.AsyncClient(timeout=30) as hc:
        r = await hc.post(
            EMBED_PROXY,
            headers={
                "Authorization": f"Bearer {os.environ['EMERGENT_LLM_KEY']}",
                "Content-Type": "application/json",
            },
            json={"model": EMBED_MODEL, "input": texts},
        )
    r.raise_for_status()
    data = r.json()
    # OpenAI returns data sorted by `index`; safe to map directly.
    return [item["embedding"] for item in data["data"]]


async def embed_one(text: str) -> List[float]:
    vecs = await embed_texts([text])
    return vecs[0]


def cosine(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / ((na ** 0.5) * (nb ** 0.5))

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


class MemoryRef(BaseModel):
    memory_id: str
    note: str
    score: float
    tags: List[str] = Field(default_factory=list)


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
    memories_used: List[MemoryRef] = Field(default_factory=list)
    payment_status: str = "unpaid"       # unpaid | paid
    created_at: str = Field(default_factory=utcnow_iso)
    updated_at: str = Field(default_factory=utcnow_iso)


class ClientMemory(BaseModel):
    memory_id: str
    client_email: str
    note: str
    tags: List[str] = Field(default_factory=list)
    embedding: Optional[List[float]] = None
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
    # Indexes (idempotent)
    await db.jobs.create_index("owner_user_id")
    await db.jobs.create_index("source")
    await db.jobs.create_index("created_at")
    await db.client_memories.create_index("client_email")
    await db.client_memories.create_index("created_at")
    await db.user_sessions.create_index("session_token", unique=True)


@app.on_event("startup")
async def on_start():
    await ensure_seed()
    await _try_create_atlas_vector_index()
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
        {
            "_id": 0,
            "job_id": 1,
            "title": 1,
            "brief": 1,
            "status": 1,
            "source": 1,
            "client_name": 1,
            "client_email": 1,
            "budget_usd": 1,
            "assigned_agent_id": 1,
            "payment_status": 1,
            "created_at": 1,
        },
    ).sort("created_at", -1).limit(200).to_list(200)
    return jobs


@api.get("/jobs/{job_id}")
async def get_job(job_id: str, user: User = Depends(get_current_user)):
    j = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    if not j:
        raise HTTPException(404, "Job not found")
    return j


# =====================================================================
# AI EXECUTION + MEMORY (vector embeddings + cosine search)
# =====================================================================
# Atlas $vectorSearch — used automatically when the deployment supports it.
# On non-Atlas (local) MongoDB this falls back to in-Python cosine ranking.
ATLAS_VECTOR_INDEX = "client_memories_vector_idx"
_atlas_vector_available: Optional[bool] = None  # tri-state cache: None=unknown, False/True=tested


async def _try_create_atlas_vector_index() -> bool:
    """Best-effort: create an Atlas Search vector index. No-op on local Mongo."""
    try:
        await db.command({
            "createSearchIndexes": "client_memories",
            "indexes": [{
                "name": ATLAS_VECTOR_INDEX,
                "type": "vectorSearch",
                "definition": {
                    "fields": [
                        {
                            "type": "vector",
                            "path": "embedding",
                            "numDimensions": EMBED_DIM,
                            "similarity": "cosine",
                        },
                        {"type": "filter", "path": "client_email"},
                    ]
                },
            }],
        })
        log.info("Atlas vector index created/ensured")
        return True
    except Exception as e:
        log.info(f"Atlas vector index unavailable (local Mongo or older Atlas): {type(e).__name__}")
        return False


async def _atlas_vector_search(
    client_email: str, q_vec: List[float], top_k: int
) -> Optional[List[Dict[str, Any]]]:
    """Try Atlas $vectorSearch. Returns None if not supported so caller can fall back."""
    global _atlas_vector_available
    if _atlas_vector_available is False:
        return None
    try:
        pipeline = [
            {
                "$vectorSearch": {
                    "index": ATLAS_VECTOR_INDEX,
                    "path": "embedding",
                    "queryVector": q_vec,
                    "numCandidates": max(50, top_k * 10),
                    "limit": top_k,
                    "filter": {"client_email": client_email},
                }
            },
            {
                "$project": {
                    "_id": 0,
                    "embedding": 0,
                    "score": {"$meta": "vectorSearchScore"},
                    "memory_id": 1,
                    "client_email": 1,
                    "note": 1,
                    "tags": 1,
                    "created_at": 1,
                }
            },
        ]
        # Re-project because $project above is malformed (can't mix include + exclude besides _id).
        pipeline = [
            {
                "$vectorSearch": {
                    "index": ATLAS_VECTOR_INDEX,
                    "path": "embedding",
                    "queryVector": q_vec,
                    "numCandidates": max(50, top_k * 10),
                    "limit": top_k,
                    "filter": {"client_email": client_email},
                }
            },
            {"$set": {"_score": {"$meta": "vectorSearchScore"}}},
            {"$project": {"_id": 0, "embedding": 0}},
        ]
        results = await db.client_memories.aggregate(pipeline).to_list(top_k)
        # Re-project to plain dicts (defensive — _id and embedding already excluded)
        out = [
            {
                "memory_id": r.get("memory_id"),
                "client_email": r.get("client_email"),
                "note": r.get("note"),
                "tags": r.get("tags", []),
                "created_at": r.get("created_at"),
                "_score": float(r.get("_score") or 0.0),
            }
            for r in results
        ]
        _atlas_vector_available = True
        return out
    except Exception as e:
        log.info(f"$vectorSearch not available ({type(e).__name__}); using in-Python cosine")
        _atlas_vector_available = False
        return None


async def fetch_client_memories(
    client_email: Optional[str],
    query_text: Optional[str] = None,
    top_k: int = 6,
) -> List[Dict[str, Any]]:
    """
    Semantic recall of client memories.
    1. If Atlas $vectorSearch is available, use it.
    2. Otherwise compute cosine in Python over the full doc set.
    3. If no query_text or embedding fails, fall back to recency.
    Each returned doc carries a `_score` field (0..1 cosine).
    """
    if not client_email:
        return []

    if not query_text:
        docs = await db.client_memories.find(
            {"client_email": client_email}, {"_id": 0, "embedding": 0}
        ).sort("created_at", -1).to_list(top_k)
        return [{**d, "_score": 0.0} for d in docs]

    try:
        q_vec = await embed_one(query_text)
    except Exception as e:
        log.warning(f"embed query failed, falling back to recency: {e}")
        docs = await db.client_memories.find(
            {"client_email": client_email}, {"_id": 0, "embedding": 0}
        ).sort("created_at", -1).to_list(top_k)
        return [{**d, "_score": 0.0} for d in docs]

    # Try Atlas first
    atlas_hits = await _atlas_vector_search(client_email, q_vec, top_k)
    if atlas_hits is not None:
        return atlas_hits

    # Fallback: pull all and cosine-rank in memory (capped for memory safety)
    docs = await db.client_memories.find(
        {"client_email": client_email}, {"_id": 0}
    ).limit(500).to_list(500)
    if not docs:
        return []
    scored = []
    for d in docs:
        emb = d.pop("embedding", None)
        d["_score"] = cosine(q_vec, emb) if emb else 0.0
        scored.append(d)
    scored.sort(key=lambda x: x["_score"], reverse=True)
    return scored[:top_k]


def build_system_prompt(agent: Dict[str, Any], memories: List[Dict[str, Any]]) -> str:
    base = (
        f"You are {agent['name']}, an autonomous AI freelancer specialising as a "
        f"{agent['role'].replace('_', ' ')}. {agent['description']}\n\n"
        "You are completing a paid client job. Deliver a high-quality, ready-to-ship output. "
        "Be specific, actionable, and structured. Do not apologise or hedge."
    )
    if memories:
        lines = []
        for m in memories[:10]:
            score = m.get("_score")
            tag = f" (relevance {score:.2f})" if score is not None else ""
            lines.append(f"- {m['note']}{tag}")
        base += (
            "\n\n=== CLIENT MEMORY — ranked by semantic relevance ===\n"
            + "\n".join(lines)
            + "\n\nApply these preferences carefully when producing the deliverable."
        )
    return base


# ---------------------------------------------------------------------
# Auto-extract memories from the AI's final draft
# ---------------------------------------------------------------------
EXTRACT_PROMPT = (
    "You are an analyst observing an AI freelancer complete a client job. "
    "Identify 0 to 3 STABLE client preferences worth remembering for future jobs. "
    "Only extract preferences that are clearly evidenced by the brief or delivered output. "
    "Be specific and durable (style, format, tone, terminology, channel, deadlines). "
    'Reply in STRICT JSON: {"memories": [{"note": "...", "tags": ["tone"|"format"|"channel"|"other"]}]} '
    "Return an empty array if nothing is worth remembering."
)


async def auto_extract_memories(job: Dict[str, Any], draft: str) -> List[Dict[str, Any]]:
    """Mine 0-3 durable preferences from the brief + delivered draft."""
    if not job.get("client_email") or not draft:
        return []
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"extract_{job['job_id']}",
        system_message=EXTRACT_PROMPT,
    ).with_model("gemini", "gemini-3-flash-preview")
    msg = UserMessage(text=(
        f"BRIEF:\n{job.get('brief', '')}\n\n"
        f"DELIVERED DRAFT:\n{draft[:4000]}\n\n"
        "Extract 0–3 client preferences as JSON."
    ))
    try:
        raw = await chat.send_message(msg)
    except Exception as e:
        log.warning(f"auto-extract LLM failed: {e}")
        return []
    # robust json extract
    import re
    import json as _json
    txt = raw.strip()
    m = re.search(r"\{[\s\S]*\}", txt)
    if not m:
        return []
    try:
        data = _json.loads(m.group(0))
    except Exception:
        return []
    out = []
    for item in (data.get("memories") or [])[:3]:
        note = (item.get("note") or "").strip()
        if len(note) < 8 or len(note) > 400:
            continue
        tags = item.get("tags") or []
        if not isinstance(tags, list):
            tags = []
        tags = [str(t)[:24] for t in tags[:4]] + ["auto"]
        out.append({"note": note, "tags": tags})
    return out


async def store_auto_memories(
    client_email: str, extracted: List[Dict[str, Any]]
) -> List[str]:
    """Embed + persist auto-extracted memories. Returns inserted memory_ids."""
    if not extracted:
        return []
    notes = [e["note"] for e in extracted]
    try:
        vecs = await embed_texts(notes)
    except Exception as e:
        log.warning(f"embedding auto-memories failed: {e}")
        vecs = [None] * len(notes)
    ids = []
    for e, v in zip(extracted, vecs):
        mid = f"mem_{uuid.uuid4().hex[:10]}"
        await db.client_memories.insert_one({
            "memory_id": mid,
            "client_email": client_email,
            "note": e["note"],
            "tags": e["tags"],
            "embedding": v,
            "created_at": utcnow_iso(),
        })
        ids.append(mid)
    return ids


async def run_agent(
    agent: Dict[str, Any], job: Dict[str, Any]
) -> tuple[str, List[Dict[str, Any]]]:
    """Run the AI and return (output, memories_used) where memories_used is a list of refs."""
    query = f"{job.get('title', '')}\n{job.get('brief', '')}"
    memories = await fetch_client_memories(
        job.get("client_email"), query_text=query, top_k=6
    )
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
    output = await chat.send_message(user_msg)
    refs = [
        {
            "memory_id": m["memory_id"],
            "note": m["note"],
            "score": round(float(m.get("_score") or 0.0), 4),
            "tags": m.get("tags", []),
        }
        for m in memories
        if (m.get("_score") or 0.0) > 0.0
    ]
    return output, refs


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
        output, memories_used = await run_agent(agent, job)
    except Exception as e:
        log.exception("agent failed")
        await db.jobs.update_one(
            {"job_id": job_id},
            {"$set": {"status": "queued", "updated_at": utcnow_iso()}},
        )
        raise HTTPException(500, f"Agent failed: {e}")

    await db.jobs.update_one(
        {"job_id": job_id},
        {"$set": {
            "status": "drafted",
            "draft_output": output,
            "memories_used": memories_used,
            "updated_at": utcnow_iso(),
        }},
    )

    # Fire-and-forget auto-extraction (don't block the response)
    asyncio.create_task(_post_run_extract(job_id))

    updated = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
    return updated


async def _post_run_extract(job_id: str):
    """Background task: mine 0-3 durable memories from the just-drafted job."""
    try:
        j = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
        if not j or not j.get("client_email") or not j.get("draft_output"):
            return
        extracted = await auto_extract_memories(j, j["draft_output"])
        if extracted:
            ids = await store_auto_memories(j["client_email"], extracted)
            log.info(f"auto-extracted {len(ids)} memories for job {job_id} / {j['client_email']}")
    except Exception as e:
        log.warning(f"auto-extract background task failed: {e}")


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
        try:
            emb = await embed_one(body.feedback)
        except Exception as e:
            log.warning(f"embedding feedback failed, storing without vector: {e}")
            emb = None
        mem = ClientMemory(
            memory_id=f"mem_{uuid.uuid4().hex[:10]}",
            client_email=job["client_email"],
            note=body.feedback,
            tags=[job.get("source", "manual")],
            embedding=emb,
        )
        await db.client_memories.insert_one(mem.model_dump())

    return {"ok": True}


class MemoryCreate(BaseModel):
    client_email: str
    note: str
    tags: List[str] = []


@api.post("/memories")
async def create_memory(payload: MemoryCreate, user: User = Depends(get_current_user)):
    try:
        emb = await embed_one(payload.note)
    except Exception as e:
        log.warning(f"embed memory failed: {e}")
        emb = None
    mem = ClientMemory(
        memory_id=f"mem_{uuid.uuid4().hex[:10]}",
        embedding=emb,
        **payload.model_dump(),
    )
    await db.client_memories.insert_one(mem.model_dump())
    return mem.model_dump(exclude={"embedding"})


@api.get("/memories")
async def list_memories(client_email: Optional[str] = None, user: User = Depends(get_current_user)):
    q = {"client_email": client_email} if client_email else {}
    items = await db.client_memories.find(
        q, {"_id": 0, "embedding": 0}  # never ship vectors to UI
    ).sort("created_at", -1).to_list(500)
    return items


@api.get("/memories/search")
async def search_memories(
    q: str,
    client_email: Optional[str] = None,
    top_k: int = 6,
    user: User = Depends(get_current_user),
):
    """Semantic search across memories (cosine similarity over text-embedding-3-small)."""
    # Cap candidate pool to 500 to keep memory usage bounded
    docs = await db.client_memories.find(
        {"client_email": client_email} if client_email else {},
        {"_id": 0},
    ).limit(500).to_list(500)
    if not docs:
        return []
    try:
        qv = await embed_one(q)
    except Exception as e:
        raise HTTPException(500, f"embedding failed: {e}")
    scored = []
    for d in docs:
        emb = d.pop("embedding", None)
        d["score"] = round(cosine(qv, emb), 4) if emb else 0.0
        scored.append(d)
    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]


@api.delete("/memories/{memory_id}")
async def delete_memory(memory_id: str, user: User = Depends(get_current_user)):
    await db.client_memories.delete_one({"memory_id": memory_id})
    return {"ok": True}


class BackfillResp(BaseModel):
    embedded: int
    skipped: int


@api.post("/memories/backfill-embeddings", response_model=BackfillResp)
async def backfill_embeddings(user: User = Depends(get_current_user)):
    """One-shot: embed any memories that don't yet have a vector."""
    docs = await db.client_memories.find(
        {"embedding": {"$in": [None, [], False]}}, {"_id": 0}
    ).to_list(500)
    # Also include those missing the field
    missing = await db.client_memories.find(
        {"embedding": {"$exists": False}}, {"_id": 0}
    ).to_list(500)
    seen = {d["memory_id"] for d in docs}
    docs += [m for m in missing if m["memory_id"] not in seen]

    if not docs:
        return BackfillResp(embedded=0, skipped=0)

    texts = [d["note"] for d in docs]
    # batch in chunks of 50
    embedded = 0
    skipped = 0
    for i in range(0, len(texts), 50):
        batch_docs = docs[i : i + 50]
        batch_texts = texts[i : i + 50]
        try:
            vecs = await embed_texts(batch_texts)
        except Exception as e:
            log.warning(f"backfill batch {i} failed: {e}")
            skipped += len(batch_docs)
            continue
        for d, v in zip(batch_docs, vecs):
            await db.client_memories.update_one(
                {"memory_id": d["memory_id"]}, {"$set": {"embedding": v}}
            )
            embedded += 1
    return BackfillResp(embedded=embedded, skipped=skipped)


# =====================================================================
# STATS
# =====================================================================
@api.get("/stats/overview")
async def stats_overview(user: User = Depends(get_current_user)):
    # Aggregate counts and sums on the DB side (production-friendly)
    base_match = {"$or": [{"owner_user_id": user.user_id}, {"source": "portal"}]}
    pipeline = [
        {"$match": base_match},
        {
            "$group": {
                "_id": None,
                "total_jobs": {"$sum": 1},
                "in_progress": {
                    "$sum": {
                        "$cond": [
                            {"$in": ["$status", ["queued", "processing", "drafted"]]},
                            1,
                            0,
                        ]
                    }
                },
                "accepted": {
                    "$sum": {"$cond": [{"$eq": ["$status", "accepted"]}, 1, 0]}
                },
                "revenue_usd": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$payment_status", "paid"]},
                            {"$ifNull": ["$budget_usd", 0]},
                            0,
                        ]
                    }
                },
                "pending_usd": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "accepted"]},
                                    {"$ne": ["$payment_status", "paid"]},
                                ]
                            },
                            {"$ifNull": ["$budget_usd", 0]},
                            0,
                        ]
                    }
                },
            }
        },
    ]
    agg = await db.jobs.aggregate(pipeline).to_list(1)
    row = agg[0] if agg else {}
    return {
        "total_jobs": int(row.get("total_jobs", 0)),
        "in_progress": int(row.get("in_progress", 0)),
        "accepted": int(row.get("accepted", 0)),
        "revenue_usd": round(float(row.get("revenue_usd", 0)), 2),
        "pending_usd": round(float(row.get("pending_usd", 0)), 2),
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
