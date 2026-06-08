import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import AppLayout from "@/components/AppLayout";
import api from "@/lib/api";
import { toast } from "sonner";
import { ArrowLeft, Bot, Play, Check, DollarSign, Brain, Loader2, Sparkles } from "lucide-react";

export default function JobDetail() {
  const { jobId } = useParams();
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [agent, setAgent] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/jobs/${jobId}`);
      setJob(data);
      if (data.assigned_agent_id) {
        const a = await api.get(`/agents/${data.assigned_agent_id}`);
        setAgent(a.data);
      } else {
        setAgent(null);
      }
    } catch {
      toast.error("Job not found");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect

  const runAgent = async () => { // eslint-disable-line react-hooks/set-state-in-effect
    setProcessing(true);
    toast.info("AI agent is working…");
    try {
      const { data } = await api.post(`/jobs/${jobId}/process`);
      setJob(data);
      if (data.assigned_agent_id) {
        const a = await api.get(`/agents/${data.assigned_agent_id}`);
        setAgent(a.data);
      }
      toast.success("Draft ready");
    } catch (e) {
      toast.error(e.response?.data?.detail || "Agent run failed");
    } finally {
      setProcessing(false);
    }
  };

  const accept = async () => {
    setAccepting(true);
    try {
      await api.post(`/jobs/${jobId}/accept`, { feedback });
      toast.success("Accepted — agent has learned from this job");
      setFeedback("");
      load();
    } catch (e) {
      toast.error("Failed to accept");
    } finally {
      setAccepting(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="p-10 font-mono text-sm text-ink2 animate-pulse-dot">Loading job…</div>
      </AppLayout>
    );
  }
  if (!job) return <AppLayout><div className="p-10">Not found.</div></AppLayout>;

  return (
    <AppLayout>
      <div className="border-b border-line bg-white sticky top-0 z-10">
        <div className="px-10 py-6">
          <Link
            to="/jobs"
            className="text-xs uppercase tracking-[0.25em] text-ink2 hover:text-electric flex items-center gap-1 mb-3"
            data-testid="back-to-jobs"
          >
            <ArrowLeft size={12} /> Back to inbox
          </Link>
          <div className="flex items-start justify-between gap-6">
            <div className="flex-1 min-w-0">
              <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Job · {job.source}</div>
              <h1 className="font-display font-black text-3xl lg:text-4xl tracking-tighter leading-tight mt-1">
                {job.title}
              </h1>
              <div className="flex items-center gap-3 mt-3 text-xs">
                <span
                  className={`uppercase tracking-[0.2em] px-2 py-1 ${
                    job.status === "paid"
                      ? "bg-signal/15 text-signal"
                      : job.status === "drafted"
                      ? "bg-electric/10 text-electric"
                      : job.status === "accepted"
                      ? "bg-ink text-white"
                      : "bg-surface2 text-ink2"
                  }`}
                >
                  {job.status}
                </span>
                <span className="text-ink2">·</span>
                <span className="font-mono">${job.budget_usd}</span>
                {job.client_name && (
                  <>
                    <span className="text-ink2">·</span>
                    <span className="text-ink2">Client: {job.client_name}</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              {job.status !== "drafted" && job.status !== "accepted" && job.status !== "paid" && (
                <button
                  onClick={runAgent}
                  disabled={processing}
                  data-testid="run-agent-btn"
                  className="bg-electric text-white px-6 py-3 text-sm font-semibold flex items-center gap-2 hover:bg-electricDark transition-colors disabled:opacity-50 shadow-hard"
                >
                  {processing ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                  {processing ? "Working…" : "Run AI Agent"}
                </button>
              )}
              {(job.status === "drafted" || job.status === "accepted") && (
                <button
                  onClick={runAgent}
                  disabled={processing}
                  data-testid="rerun-agent-btn"
                  className="border-2 border-ink text-ink px-6 py-3 text-sm font-semibold hover:bg-ink hover:text-white transition-colors disabled:opacity-50"
                >
                  {processing ? "Re-running…" : "Re-run agent"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="px-10 py-10 grid grid-cols-1 lg:grid-cols-3 gap-0 border-l border-t border-line max-w-[1400px]">
        {/* Brief */}
        <section className="lg:col-span-2 p-8 border-r border-b border-line">
          <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ Client brief</div>
          <h3 className="font-display font-bold text-xl tracking-tight mb-4">What&apos;s being delivered</h3>
          <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans text-ink">
            {job.brief}
          </pre>
          {job.source_url && (
            <a
              href={job.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-block mt-4 text-xs uppercase tracking-[0.2em] text-electric hover:underline"
            >
              View source ↗
            </a>
          )}
        </section>

        {/* Agent */}
        <aside className="p-8 border-b border-line bg-surface">
          <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ Assigned</div>
          {agent ? (
            <>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-12 h-12 bg-ink text-white grid place-items-center">
                  <Bot size={22} strokeWidth={1.5} />
                </div>
                <div>
                  <div className="font-display font-black text-xl tracking-tighter">{agent.name}</div>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-electric">
                    {agent.role.replace("_", " ")}
                  </div>
                </div>
              </div>
              <p className="text-xs text-ink2 leading-relaxed mb-4">{agent.description}</p>
              <div className="text-[10px] uppercase tracking-[0.2em] text-ink2 mb-1">Model</div>
              <div className="text-xs font-mono mb-4">{agent.model_provider}/{agent.model_name}</div>
            </>
          ) : (
            <div className="text-sm text-ink2">
              No agent assigned yet. Run the AI to auto-route this job to the best specialist.
            </div>
          )}
        </aside>

        {/* Draft */}
        <section className="lg:col-span-3 p-8 border-r border-b border-line">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ AI Deliverable</div>
              <h3 className="font-display font-bold text-xl tracking-tight mt-1">Draft output</h3>
            </div>
          </div>
          {job.draft_output ? (
            <div className="bg-surface border border-line p-6">
              <pre
                data-testid="job-draft"
                className="whitespace-pre-wrap text-sm leading-relaxed font-sans text-ink max-h-[600px] overflow-y-auto"
              >
                {job.draft_output}
              </pre>
            </div>
          ) : (
            <div className="border border-dashed border-line p-12 text-center">
              <Bot size={32} className="mx-auto text-ink2 mb-3" strokeWidth={1.5} />
              <div className="font-display font-semibold mb-1">No draft yet</div>
              <div className="text-sm text-ink2">
                Run the AI agent to generate the deliverable.
              </div>
            </div>
          )}
        </section>

        {/* Memories used in this run */}
        {Array.isArray(job.memories_used) && job.memories_used.length > 0 && (
          <section
            className="lg:col-span-3 p-8 border-r border-b border-line"
            data-testid="memories-used-panel"
          >
            <div className="flex items-center gap-2 mb-2">
              <Sparkles size={14} className="text-electric" />
              <div className="text-[10px] uppercase tracking-[0.25em] text-electric">
                / Memory recall · top {job.memories_used.length} pulled into this run
              </div>
            </div>
            <h3 className="font-display font-bold text-xl tracking-tight mb-4">
              Why the AI wrote it this way
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-0 border-l border-t border-line">
              {job.memories_used.map((m) => (
                <div
                  key={m.memory_id}
                  data-testid={`memory-used-${m.memory_id}`}
                  className="p-5 border-r border-b border-line bg-white"
                >
                  <div className="flex items-baseline justify-between mb-2">
                    <div
                      className={`font-mono text-2xl font-bold ${
                        m.score > 0.4 ? "text-electric" : m.score > 0.2 ? "text-ink" : "text-ink2"
                      }`}
                    >
                      {(m.score ?? 0).toFixed(2)}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.2em] text-ink2">cosine</div>
                  </div>
                  <p className="text-sm leading-relaxed">{m.note}</p>
                  <div className="flex flex-wrap gap-1 mt-3">
                    {(m.tags || []).map((t) => (
                      <span
                        key={t}
                        className="text-[10px] px-2 py-0.5 bg-surface2 text-ink2 uppercase tracking-wider"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Accept + Memory */}
        {job.status === "drafted" && (
          <section className="lg:col-span-3 p-8 border-r border-b border-line bg-surface">
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ Approve & Teach</div>
            <h3 className="font-display font-bold text-xl tracking-tight mb-4 flex items-center gap-2">
              <Brain size={18} /> Accept this delivery & teach the agent
            </h3>
            <p className="text-sm text-ink2 mb-4">
              Add a note about what worked (or didn&apos;t). The agent stores this in client memory
              and uses it on future jobs for {job.client_name || "this client"}.
            </p>
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              data-testid="job-feedback"
              rows={3}
              placeholder="E.g. Client prefers concise, no fluff. Loves bullet points and Oxford commas."
              className="w-full border border-line bg-white px-4 py-3 text-sm focus:border-electric focus:outline-none mb-4"
            />
            <button
              onClick={accept}
              disabled={accepting}
              data-testid="accept-job-btn"
              className="bg-signal text-ink px-6 py-3 text-sm font-bold flex items-center gap-2 hover:bg-ink hover:text-signal transition-colors disabled:opacity-50"
            >
              <Check size={16} /> {accepting ? "Saving…" : "Accept & Bank It"}
            </button>
          </section>
        )}

        {/* Paid badge */}
        {job.payment_status === "paid" && (
          <section className="lg:col-span-3 p-8 border-r border-b border-line bg-signal/10">
            <div className="flex items-center gap-3">
              <DollarSign className="text-signal" size={24} />
              <div>
                <div className="font-display font-bold text-lg">Client paid ${job.budget_usd}</div>
                <div className="text-sm text-ink2">Revenue booked. Agent stats updated.</div>
              </div>
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  );
}
