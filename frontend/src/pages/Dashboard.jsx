import React, { useEffect, useState } from "react";
import AppLayout from "@/components/AppLayout";
import api from "@/lib/api";
import { Link } from "react-router-dom";
import { Bot, Brain, Inbox, DollarSign, ArrowUpRight, Activity, Zap } from "lucide-react";

const Stat = ({ label, value, sub, accent, testid }) => (
  <div
    data-testid={testid}
    className="p-6 border-r border-b border-line bg-white"
  >
    <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-3">/ {label}</div>
    <div className={`font-display font-black text-4xl tracking-tighter leading-none ${accent || ""}`}>
      {value}
    </div>
    {sub && <div className="text-xs text-ink2 mt-2">{sub}</div>}
  </div>
);

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [agents, setAgents] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [s, a, j] = await Promise.all([
          api.get("/stats/overview"),
          api.get("/agents"),
          api.get("/jobs"),
        ]);
        setStats(s.data);
        setAgents(a.data);
        setJobs(j.data.slice(0, 6));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <AppLayout>
      <div className="border-b border-line bg-white sticky top-0 z-10 backdrop-blur-xl bg-white/90">
        <div className="px-10 py-6 flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Control Room</div>
            <h1 className="font-display font-black text-3xl tracking-tighter leading-none mt-1">
              Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="w-2 h-2 bg-signal rounded-full animate-pulse-dot inline-block" />
            <span className="font-mono uppercase tracking-wider text-ink2">Workforce online</span>
          </div>
        </div>

        {/* Ticker */}
        <div className="ticker border-t border-line bg-ink text-white">
          <div className="ticker-track py-2 text-xs uppercase tracking-[0.25em] font-mono">
            {Array.from({ length: 2 }).map((_, i) => (
              <span key={i} className="flex gap-12">
                <span>// AI WORKFORCE LIVE</span>
                <span>// AGENTS ACTIVE: {agents.length}</span>
                <span>// REVENUE: ${stats?.revenue_usd ?? 0}</span>
                <span>// PENDING: ${stats?.pending_usd ?? 0}</span>
                <span>// MEMORIES: {stats?.memory_count ?? 0}</span>
                <span>// AUTONOMOUS MODE</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="px-10 py-10 space-y-12">
        {/* Stats grid (Control Room Grid) */}
        <div className="border-l border-t border-line grid grid-cols-2 md:grid-cols-4">
          <Stat
            label="Total Jobs"
            value={loading ? "—" : stats?.total_jobs ?? 0}
            sub="lifetime queue"
            testid="stat-total-jobs"
          />
          <Stat
            label="In Progress"
            value={loading ? "—" : stats?.in_progress ?? 0}
            sub="queued + drafting"
            accent="text-electric"
            testid="stat-in-progress"
          />
          <Stat
            label="Revenue"
            value={loading ? "—" : `$${stats?.revenue_usd ?? 0}`}
            sub="paid invoices"
            accent="text-signal"
            testid="stat-revenue"
          />
          <Stat
            label="Pending"
            value={loading ? "—" : `$${stats?.pending_usd ?? 0}`}
            sub="awaiting client payment"
            testid="stat-pending"
          />
        </div>

        {/* Agents */}
        <section>
          <div className="flex items-end justify-between mb-6">
            <div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-1">/ Workforce</div>
              <h2 className="font-display font-bold text-2xl tracking-tighter">Your AI agents</h2>
            </div>
            <Link
              to="/agents"
              data-testid="dashboard-view-agents"
              className="text-xs uppercase tracking-[0.25em] flex items-center gap-1 hover:text-electric transition-colors"
            >
              Full roster <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-0 border border-line">
            {agents.map((a, i) => (
              <Link
                key={a.agent_id}
                to="/agents"
                data-testid={`dashboard-agent-${a.role}`}
                className={`p-8 bento-card hover:bg-surface2 ${i === 0 ? "md:border-r" : ""} border-line`}
              >
                <div className="flex items-start justify-between mb-6">
                  <div className="w-14 h-14 bg-ink text-white grid place-items-center">
                    <Bot size={26} strokeWidth={1.5} />
                  </div>
                  <span className="text-[10px] uppercase tracking-[0.25em] font-mono text-ink2">
                    / 0{i + 1}
                  </span>
                </div>
                <div className="font-display font-black text-3xl tracking-tighter">{a.name}</div>
                <div className="text-xs uppercase tracking-[0.2em] text-electric mt-1 mb-4">
                  {a.role.replace("_", " ")}
                </div>
                <p className="text-sm text-ink2 leading-relaxed mb-6">{a.description}</p>
                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-line">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.2em] text-ink2">Jobs done</div>
                    <div className="font-display font-bold text-xl">{a.jobs_completed ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.2em] text-ink2">Earned</div>
                    <div className="font-display font-bold text-xl">${(a.total_earned_usd ?? 0).toFixed(0)}</div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Recent jobs */}
        <section>
          <div className="flex items-end justify-between mb-6">
            <div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-1">/ Live Queue</div>
              <h2 className="font-display font-bold text-2xl tracking-tighter">Recent jobs</h2>
            </div>
            <Link
              to="/jobs"
              data-testid="dashboard-view-jobs"
              className="text-xs uppercase tracking-[0.25em] flex items-center gap-1 hover:text-electric transition-colors"
            >
              Full inbox <ArrowUpRight size={14} />
            </Link>
          </div>

          {jobs.length === 0 ? (
            <div className="border border-dashed border-line p-12 text-center" data-testid="dashboard-empty-jobs">
              <Inbox size={32} className="mx-auto text-ink2 mb-4" strokeWidth={1.5} />
              <div className="font-display font-bold text-lg">No jobs yet</div>
              <div className="text-sm text-ink2 mb-6">Browse the live feed or post your own.</div>
              <Link
                to="/jobs"
                className="inline-block bg-ink text-white px-6 py-3 text-sm font-semibold hover:bg-electric transition-colors"
              >
                Open Job Inbox →
              </Link>
            </div>
          ) : (
            <div className="border border-line">
              {jobs.map((j, i) => (
                <Link
                  key={j.job_id}
                  to={`/jobs/${j.job_id}`}
                  data-testid={`dashboard-job-${j.job_id}`}
                  className={`grid grid-cols-12 gap-4 p-5 hover:bg-surface2 transition-colors ${
                    i !== jobs.length - 1 ? "border-b border-line" : ""
                  }`}
                >
                  <div className="col-span-1 text-xs font-mono text-ink2">/{String(i + 1).padStart(2, "0")}</div>
                  <div className="col-span-6">
                    <div className="font-display font-semibold tracking-tight">{j.title}</div>
                    <div className="text-xs text-ink2 mt-1 truncate">{j.brief.slice(0, 80)}…</div>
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
                  <div className="col-span-1 self-center text-right font-mono text-sm">
                    ${j.budget_usd}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
