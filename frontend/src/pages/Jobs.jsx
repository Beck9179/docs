import React, { useEffect, useState } from "react";
import AppLayout from "@/components/AppLayout";
import api from "@/lib/api";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Plus, RefreshCw, Inbox, ExternalLink, X } from "lucide-react";

export default function Jobs() {
  const [tab, setTab] = useState("inbox"); // inbox | feed
  const [jobs, setJobs] = useState([]);
  const [feed, setFeed] = useState([]);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({
    title: "",
    brief: "",
    client_name: "",
    client_email: "",
    budget_usd: 50,
  });

  const loadJobs = async () => {
    const { data } = await api.get("/jobs");
    setJobs(data);
  };

  const loadFeed = async () => {
    setLoadingFeed(true);
    try {
      const { data } = await api.get("/feed/remotive", { params: { limit: 15 } });
      setFeed(data.jobs || []);
    } finally {
      setLoadingFeed(false);
    }
  };

  useEffect(() => {
    loadJobs();
    loadFeed();
  }, []);

  const importFromFeed = async (item) => {
    try {
      await api.post("/jobs", {
        title: item.title,
        brief: `${item.description_snippet}\n\nCompany: ${item.company}\nCategory: ${item.category}\nTags: ${(item.tags || []).join(", ")}\nSource URL: ${item.url}`,
        source: "remotive",
        source_url: item.url,
        client_name: item.company,
        budget_usd: 75,
      });
      toast.success("Imported to your queue");
      loadJobs();
    } catch (e) {
      toast.error("Import failed");
    }
  };

  const createJob = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post("/jobs", { ...form, source: "manual", budget_usd: parseFloat(form.budget_usd) });
      toast.success("Job created");
      setShowNew(false);
      setForm({ title: "", brief: "", client_name: "", client_email: "", budget_usd: 50 });
      loadJobs();
    } catch (e) {
      toast.error("Could not create job");
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppLayout>
      <div className="border-b border-line bg-white sticky top-0 z-10">
        <div className="px-10 py-6 flex items-end justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Workflow</div>
            <h1 className="font-display font-black text-3xl tracking-tighter leading-none mt-1">
              Job Inbox
            </h1>
          </div>
          <button
            onClick={() => setShowNew(true)}
            data-testid="new-job-btn"
            className="bg-ink text-white px-5 py-3 text-sm font-semibold flex items-center gap-2 hover:bg-electric transition-colors shadow-hard"
          >
            <Plus size={16} /> New Job
          </button>
        </div>

        <div className="px-10 flex gap-0 border-t border-line">
          {[
            { id: "inbox", label: `My Inbox (${jobs.length})` },
            { id: "feed", label: `Live Feed · Remotive` },
          ].map((t) => (
            <button
              key={t.id}
              data-testid={`tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`px-6 py-4 text-sm font-display font-semibold tracking-tight border-r border-line transition-colors ${
                tab === t.id ? "bg-ink text-white" : "hover:bg-surface2"
              }`}
            >
              {t.label}
            </button>
          ))}
          {tab === "feed" && (
            <button
              onClick={loadFeed}
              data-testid="refresh-feed-btn"
              className="ml-auto px-4 text-xs uppercase tracking-[0.2em] text-ink2 hover:text-electric flex items-center gap-1"
            >
              <RefreshCw size={12} className={loadingFeed ? "animate-spin" : ""} /> Refresh
            </button>
          )}
        </div>
      </div>

      <div className="px-10 py-10">
        {tab === "inbox" && (
          <>
            {jobs.length === 0 ? (
              <div className="border border-dashed border-line p-16 text-center" data-testid="jobs-empty">
                <Inbox className="mx-auto text-ink2 mb-4" size={36} strokeWidth={1.5} />
                <div className="font-display font-bold text-xl mb-2">Your inbox is empty</div>
                <div className="text-sm text-ink2 mb-6">
                  Import a job from the Live Feed or post one manually.
                </div>
                <button
                  onClick={() => setTab("feed")}
                  className="bg-ink text-white px-6 py-3 text-sm font-semibold hover:bg-electric transition-colors"
                >
                  Browse Live Feed →
                </button>
              </div>
            ) : (
              <div className="border border-line">
                <div className="grid grid-cols-12 gap-4 p-4 text-[10px] uppercase tracking-[0.25em] text-ink2 border-b border-line bg-surface">
                  <div className="col-span-1">#</div>
                  <div className="col-span-5">Title</div>
                  <div className="col-span-2">Source</div>
                  <div className="col-span-2">Status</div>
                  <div className="col-span-1">Budget</div>
                  <div className="col-span-1 text-right">Open</div>
                </div>
                {jobs.map((j, i) => (
                  <Link
                    key={j.job_id}
                    to={`/jobs/${j.job_id}`}
                    data-testid={`job-row-${j.job_id}`}
                    className="grid grid-cols-12 gap-4 p-4 hover:bg-surface2 border-b border-line last:border-b-0 transition-colors"
                  >
                    <div className="col-span-1 text-xs font-mono text-ink2">/{String(i + 1).padStart(2, "0")}</div>
                    <div className="col-span-5">
                      <div className="font-display font-semibold tracking-tight">{j.title}</div>
                      <div className="text-xs text-ink2 mt-1 line-clamp-1">
                        {j.client_name ? `${j.client_name} · ` : ""}
                        {j.brief.slice(0, 80)}…
                      </div>
                    </div>
                    <div className="col-span-2 text-xs uppercase tracking-[0.2em] text-ink2 self-center">
                      {j.source}
                    </div>
                    <div className="col-span-2 self-center">
                      <span
                        className={`text-[10px] uppercase tracking-[0.2em] px-2 py-1 ${
                          j.status === "paid"
                            ? "bg-signal/15 text-signal"
                            : j.status === "drafted"
                            ? "bg-electric/10 text-electric"
                            : j.status === "accepted"
                            ? "bg-ink text-white"
                            : "bg-surface2 text-ink2"
                        }`}
                      >
                        {j.status}
                      </span>
                    </div>
                    <div className="col-span-1 self-center font-mono text-sm">${j.budget_usd}</div>
                    <div className="col-span-1 text-right self-center text-electric">→</div>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}

        {tab === "feed" && (
          <div className="space-y-3">
            <p className="text-sm text-ink2 mb-4">
              Real remote jobs from <span className="text-ink font-semibold">Remotive.io</span>. Import any that fit your agents — Aria handles writing, Dax handles data.
            </p>
            {loadingFeed ? (
              <div className="font-mono text-sm text-ink2 animate-pulse-dot">Loading feed…</div>
            ) : feed.length === 0 ? (
              <div className="border border-dashed border-line p-8 text-center text-ink2">
                Feed is empty. Try refresh.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-0 border-l border-t border-line">
                {feed.map((item, i) => (
                  <div
                    key={item.external_id || i}
                    data-testid={`feed-item-${i}`}
                    className="p-6 border-r border-b border-line bg-white flex flex-col"
                  >
                    <div className="text-[10px] uppercase tracking-[0.25em] text-electric mb-2">
                      {item.category || "Remote"}
                    </div>
                    <div className="font-display font-bold tracking-tight leading-tight mb-2 line-clamp-2">
                      {item.title}
                    </div>
                    <div className="text-xs text-ink2 mb-3">{item.company}</div>
                    <div className="text-xs text-ink2 leading-relaxed line-clamp-3 flex-1">
                      {item.description_snippet}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-1 mb-4">
                      {(item.tags || []).slice(0, 3).map((t) => (
                        <span key={t} className="text-[10px] px-2 py-0.5 bg-surface2 text-ink2 uppercase tracking-wider">
                          {t}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => importFromFeed(item)}
                        data-testid={`feed-import-${i}`}
                        className="flex-1 bg-ink text-white py-2 text-xs font-semibold uppercase tracking-wider hover:bg-electric transition-colors"
                      >
                        Assign to AI
                      </button>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 border border-line text-ink hover:bg-surface2 transition-colors"
                      >
                        <ExternalLink size={14} />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* New Job dialog */}
      {showNew && (
        <div className="fixed inset-0 bg-ink/50 z-50 grid place-items-center p-4" onClick={() => setShowNew(false)}>
          <form
            onSubmit={createJob}
            onClick={(e) => e.stopPropagation()}
            data-testid="new-job-form"
            className="bg-white border border-ink w-full max-w-xl p-8 shadow-hard"
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Post manually</div>
                <h3 className="font-display font-black text-2xl tracking-tighter mt-1">New job</h3>
              </div>
              <button type="button" onClick={() => setShowNew(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="space-y-4">
              <input
                required
                data-testid="new-job-title"
                placeholder="Job title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
              <textarea
                required
                data-testid="new-job-brief"
                placeholder="Brief — what should the AI deliver?"
                rows={5}
                value={form.brief}
                onChange={(e) => setForm({ ...form, brief: e.target.value })}
                className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  data-testid="new-job-client-name"
                  placeholder="Client name (optional)"
                  value={form.client_name}
                  onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                  className="border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
                />
                <input
                  type="email"
                  data-testid="new-job-client-email"
                  placeholder="Client email (optional)"
                  value={form.client_email}
                  onChange={(e) => setForm({ ...form, client_email: e.target.value })}
                  className="border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-[0.25em] text-ink2 block mb-2">
                  Budget (USD)
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  data-testid="new-job-budget"
                  value={form.budget_usd}
                  onChange={(e) => setForm({ ...form, budget_usd: e.target.value })}
                  className="w-32 border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                type="submit"
                disabled={creating}
                data-testid="new-job-submit"
                className="flex-1 bg-ink text-white py-3 text-sm font-semibold hover:bg-electric transition-colors disabled:opacity-50"
              >
                {creating ? "Creating…" : "Create Job"}
              </button>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="px-6 border border-ink text-ink text-sm font-semibold hover:bg-surface2 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
