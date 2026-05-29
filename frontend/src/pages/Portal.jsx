import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { toast } from "sonner";
import { Bot, ArrowRight, Sparkles, Shield, Clock } from "lucide-react";

const HERO =
  "https://images.unsplash.com/photo-1601570682455-bdd0b87f0cfa?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA3MDR8MHwxfHNlYXJjaHwzfHxhYnN0cmFjdCUyMGdlb21ldHJpYyUyMHdoaXRlJTIwYW5kJTIwYmx1ZSUyMGFyY2hpdGVjdHVyYWwlMjBiYWNrZ3JvdW5kfGVufDB8fHx8MTc4MDA2MzYzMXww&ixlib=rb-4.1.0&q=85";
const AVATAR_OP =
  "https://images.unsplash.com/photo-1613980790147-f4f449df0dd9?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1ODR8MHwxfHNlYXJjaHwzfHxwcm9mZXNzaW9uYWwlMjByZW1vdGUlMjB3b3JrZXIlMjBwb3J0cmFpdHxlbnwwfHx8fDE3ODAwNjM2MzF8MA&ixlib=rb-4.1.0&q=85";
const AVATAR_CLIENT =
  "https://images.unsplash.com/photo-1615885596624-83fc55f98934?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1ODR8MHwxfHNlYXJjaHw0fHxwcm9mZXNzaW9uYWwlMjByZW1vdGUlMjB3b3JrZXIlMjBwb3J0cmFpdHxlbnwwfHx8fDE3ODAwNjM2MzF8MA&ixlib=rb-4.1.0&q=85";

export default function Portal() {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    client_name: "",
    client_email: "",
    title: "",
    brief: "",
    budget_usd: 75,
  });

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data } = await api.post("/portal/jobs", {
        ...form,
        budget_usd: parseFloat(form.budget_usd),
      });
      toast.success("Brief received — your AI is on it.");
      navigate(`/portal/job/${data.job_id}`);
    } catch (e) {
      toast.error("Could not submit");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white" data-testid="portal-page">
      {/* Top bar */}
      <header className="border-b border-line bg-white/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-8 py-5 flex items-center justify-between">
          <div className="font-display font-black text-xl tracking-tighter">
            AI<span className="text-electric">.</span>WORKFORCE
            <span className="text-[10px] uppercase tracking-[0.25em] text-ink2 ml-3 align-middle">
              / Client portal
            </span>
          </div>
          <a
            href="#brief"
            data-testid="portal-cta"
            className="bg-ink text-white px-5 py-2.5 text-sm font-semibold hover:bg-electric transition-colors"
          >
            Post a brief →
          </a>
        </div>
      </header>

      {/* Hero — Bento */}
      <section className="max-w-7xl mx-auto px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-10 border border-ink bg-white">
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-6">
              / 24/7 · zero overhead · learns your taste
            </div>
            <h1 className="font-display font-black text-5xl lg:text-7xl tracking-tighter leading-[0.9]">
              An AI<br />
              <span className="text-electric">freelance crew</span><br />
              on retainer.
            </h1>
            <p className="text-lg text-ink2 leading-relaxed mt-6 max-w-lg">
              Post a brief. Aria writes. Dax wrangles data. Your draft is in your inbox
              before your coffee cools. Pay only when you accept.
            </p>
            <a
              href="#brief"
              className="inline-flex items-center gap-2 bg-ink text-white px-7 py-4 mt-8 font-display font-semibold hover:bg-electric transition-colors shadow-hard"
            >
              Brief the team <ArrowRight size={18} />
            </a>
          </div>

          <div
            className="lg:col-span-5 border border-ink bg-cover bg-center min-h-[300px] relative grain"
            style={{ backgroundImage: `url(${HERO})` }}
          >
            <div className="absolute inset-0 bg-midnight/40" />
            <div className="relative h-full flex items-end p-8 text-white">
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] opacity-80 mb-2">
                  / The crew
                </div>
                <div className="font-display font-black text-3xl leading-none">Aria & Dax</div>
                <div className="text-sm opacity-80 mt-1">Senior copywriter & data wrangler</div>
              </div>
            </div>
          </div>

          {/* row 2 */}
          <div className="lg:col-span-4 p-8 border border-line bg-surface">
            <Sparkles className="text-electric mb-4" />
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ 01 — Memory</div>
            <div className="font-display font-bold text-xl tracking-tight">
              Remembers your voice
            </div>
            <p className="text-sm text-ink2 mt-3 leading-relaxed">
              Every accepted draft trains the AI on what you like. The next job is sharper.
            </p>
          </div>
          <div className="lg:col-span-4 p-8 border border-line bg-surface">
            <Clock className="text-electric mb-4" />
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ 02 — Speed</div>
            <div className="font-display font-bold text-xl tracking-tight">
              Drafts in minutes
            </div>
            <p className="text-sm text-ink2 mt-3 leading-relaxed">
              No back-and-forth, no "I'll get to it tomorrow." Submit, refresh, review.
            </p>
          </div>
          <div className="lg:col-span-4 p-8 border border-line bg-surface">
            <Shield className="text-electric mb-4" />
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ 03 — Pay later</div>
            <div className="font-display font-bold text-xl tracking-tight">
              Only pay if you love it
            </div>
            <p className="text-sm text-ink2 mt-3 leading-relaxed">
              Review the draft. Accept it. Then settle via Stripe. No deposits.
            </p>
          </div>
        </div>
      </section>

      {/* Brief form */}
      <section id="brief" className="bg-ink text-white py-20">
        <div className="max-w-4xl mx-auto px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5">
            <div className="text-[10px] uppercase tracking-[0.25em] text-electric mb-4">
              / Brief us
            </div>
            <h2 className="font-display font-black text-4xl lg:text-5xl tracking-tighter leading-[0.9] mb-6">
              Tell us the job.<br />
              Watch the AI work.
            </h2>
            <p className="text-base opacity-80 leading-relaxed">
              Fill the brief. We'll route to the right specialist automatically. You'll get a
              ready-to-ship draft you can preview before paying.
            </p>
            <div className="flex items-center gap-3 mt-8">
              <img src={AVATAR_OP} alt="operator" className="w-10 h-10 object-cover" />
              <img src={AVATAR_CLIENT} alt="client" className="w-10 h-10 object-cover -ml-3" />
              <div className="text-xs uppercase tracking-[0.2em] opacity-70 ml-2">
                Trusted by independent founders
              </div>
            </div>
          </div>

          <form
            onSubmit={submit}
            data-testid="portal-form"
            className="lg:col-span-7 bg-white text-ink p-8 border border-electric shadow-hard-blue space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder="Your name"
                value={form.client_name}
                onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                data-testid="portal-name"
                className="border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
              <input
                required
                type="email"
                placeholder="Your email"
                value={form.client_email}
                onChange={(e) => setForm({ ...form, client_email: e.target.value })}
                data-testid="portal-email"
                className="border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
            </div>
            <input
              required
              placeholder="Job title (e.g. 'Launch email for SaaS beta')"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              data-testid="portal-title"
              className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
            />
            <textarea
              required
              rows={6}
              placeholder="Brief. Audience, tone, length, anything we should know."
              value={form.brief}
              onChange={(e) => setForm({ ...form, brief: e.target.value })}
              data-testid="portal-brief"
              className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
            />
            <div>
              <label className="text-[10px] uppercase tracking-[0.25em] text-ink2 block mb-2">
                Budget (USD)
              </label>
              <input
                required
                type="number"
                min="20"
                value={form.budget_usd}
                onChange={(e) => setForm({ ...form, budget_usd: e.target.value })}
                data-testid="portal-budget"
                className="w-32 border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              data-testid="portal-submit"
              className="w-full bg-ink text-white py-4 font-display font-semibold hover:bg-electric transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? "Submitting…" : (<>Brief the AI team <ArrowRight size={18} /></>)}
            </button>
            <p className="text-xs text-ink2 text-center pt-2">
              No payment until you accept the draft.
            </p>
          </form>
        </div>
      </section>

      <footer className="border-t border-line py-10 text-center text-xs text-ink2 uppercase tracking-[0.25em]">
        / AI Workforce · zero-cost-startup edition
      </footer>
    </div>
  );
}
