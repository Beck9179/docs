import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "@/lib/api";
import { toast } from "sonner";
import { Bot, Loader2, CheckCircle, ArrowLeft } from "lucide-react";

export default function PortalJobDetail() {
  const { jobId } = useParams();
  const [job, setJob] = useState(null);
  const [paying, setPaying] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const { data } = await api.get(`/portal/jobs/${jobId}`);
      setJob(data);
    } catch {
      toast.error("Job not found");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const i = setInterval(load, 8000); // soft refresh while AI works
    return () => clearInterval(i);
  }, [jobId]);

  const pay = async () => {
    setPaying(true);
    try {
      const { data } = await api.post("/payments/checkout/session", {
        job_id: jobId,
        origin_url: window.location.origin,
      });
      window.location.href = data.url;
    } catch (e) {
      toast.error(e.response?.data?.detail || "Checkout failed");
      setPaying(false);
    }
  };

  if (loading) return <div className="p-10 font-mono">Loading…</div>;
  if (!job) return <div className="p-10">Not found</div>;

  const statusCopy = {
    queued: { title: "In queue", text: "Your brief is being routed to the right specialist." },
    processing: { title: "AI is working", text: "Drafting your deliverable. This usually takes under a minute." },
    drafted: { title: "Draft ready", text: "Review below. Pay when you're happy with it." },
    accepted: { title: "Accepted", text: "Operator approved. Settle the invoice to complete." },
    paid: { title: "Paid", text: "Thanks — we've banked the revenue." },
  }[job.status] || { title: job.status, text: "" };

  return (
    <div className="min-h-screen bg-white" data-testid="portal-job-page">
      <header className="border-b border-line bg-white/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-8 py-5 flex items-center justify-between">
          <Link to="/portal" className="font-display font-black text-xl tracking-tighter">
            AI<span className="text-electric">.</span>WORKFORCE
          </Link>
          <Link to="/portal" className="text-xs uppercase tracking-[0.25em] text-ink2 hover:text-electric flex items-center gap-1">
            <ArrowLeft size={12} /> New brief
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-8 py-16 space-y-10">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Brief</div>
          <h1 className="font-display font-black text-4xl lg:text-5xl tracking-tighter leading-tight mt-2">
            {job.title}
          </h1>
          <div className="flex items-center gap-3 mt-4 text-xs">
            <span
              className={`uppercase tracking-[0.2em] px-2 py-1 ${
                job.status === "paid"
                  ? "bg-signal/15 text-signal"
                  : job.status === "drafted"
                  ? "bg-electric/10 text-electric"
                  : "bg-surface2 text-ink2"
              }`}
              data-testid="portal-status"
            >
              {statusCopy.title}
            </span>
            <span className="text-ink2">·</span>
            <span className="font-mono">${job.budget_usd}</span>
          </div>
          <p className="text-base text-ink2 mt-4 max-w-2xl">{statusCopy.text}</p>
        </div>

        {/* Brief */}
        <section className="border border-line p-8 bg-surface">
          <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-3">/ Your brief</div>
          <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans">{job.brief}</pre>
        </section>

        {/* Draft */}
        <section>
          <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-3">/ Deliverable</div>
          {job.draft_output ? (
            <div className="border border-ink p-8 bg-white" data-testid="portal-draft">
              <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans max-h-[500px] overflow-y-auto">
                {job.draft_output}
              </pre>
            </div>
          ) : (
            <div className="border border-dashed border-line p-16 text-center">
              <Loader2 className="mx-auto text-electric animate-spin mb-4" size={32} />
              <div className="font-display font-bold text-lg">AI is drafting…</div>
              <div className="text-sm text-ink2 mt-2">
                We refresh this page automatically.
              </div>
            </div>
          )}
        </section>

        {/* Pay CTA */}
        {(job.status === "drafted" || job.status === "accepted") && job.payment_status !== "paid" && (
          <section className="bg-ink text-white p-10 border border-ink">
            <div className="text-[10px] uppercase tracking-[0.25em] text-electric mb-3">/ Settle invoice</div>
            <h3 className="font-display font-black text-3xl tracking-tighter">
              Happy with the draft?
            </h3>
            <p className="text-base opacity-80 mt-2 max-w-lg">
              Pay ${job.budget_usd} and we'll release the final version.
            </p>
            <button
              onClick={pay}
              disabled={paying}
              data-testid="portal-pay-btn"
              className="mt-6 bg-electric text-white px-7 py-4 font-display font-semibold hover:bg-white hover:text-ink transition-colors disabled:opacity-50 shadow-hard"
            >
              {paying ? "Redirecting…" : `Pay $${job.budget_usd} via Stripe →`}
            </button>
          </section>
        )}

        {job.payment_status === "paid" && (
          <section className="bg-signal/10 border border-signal p-8 flex items-center gap-4">
            <CheckCircle className="text-signal" size={28} />
            <div>
              <div className="font-display font-bold text-lg">Paid — thank you</div>
              <div className="text-sm text-ink2">
                A confirmation is on the way. Aria & Dax are already prepping for next time.
              </div>
            </div>
          </section>
        )}

        <div className="text-xs text-ink2 text-center pt-8 border-t border-line">
          Bookmark this page · Job ID <span className="font-mono">{job.job_id}</span>
        </div>
      </main>
    </div>
  );
}
