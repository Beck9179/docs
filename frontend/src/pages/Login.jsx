import React from "react";
import { ArrowRight, Sparkles, Briefcase, Brain, Bot } from "lucide-react";

const HERO_BG =
  "https://static.prod-images.emergentagent.com/jobs/3b6427ee-6954-494a-a3f8-b91e0a38e100/images/3d4772e5ede87bb8b0744b32a7db47664dcca800fe3339b1579d97d44731f9c1.png";

export default function Login() {
  const handleLogin = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2" data-testid="login-page">
      {/* Left: hero image */}
      <div
        className="hidden lg:block relative bg-cover bg-center"
        style={{ backgroundImage: `url(${HERO_BG})` }}
      >
        <div className="absolute inset-0 bg-midnight/30" />
        <div className="absolute inset-0 grain" />
        <div className="relative h-full flex flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-2 font-display font-black text-2xl tracking-tighter">
            AI<span className="text-electric">.</span>WORKFORCE
          </div>
          <div className="max-w-md">
            <div className="text-xs uppercase tracking-[0.25em] mb-4 opacity-80">/ Manifesto</div>
            <h1 className="font-display font-black text-4xl lg:text-5xl leading-[0.95] tracking-tighter mb-6">
              You don't hire freelancers. <br />
              <span className="text-electric">You command an AI workforce.</span>
            </h1>
            <p className="text-base opacity-80 leading-relaxed">
              Two AI specialists. Infinite memory. Real invoices. Zero overhead.
            </p>
          </div>
          <div className="text-xs uppercase tracking-[0.25em] opacity-60">
            01 — Aria writes. 02 — Dax wrangles data. 03 — You bank revenue.
          </div>
        </div>
      </div>

      {/* Right: login */}
      <div className="flex flex-col justify-center p-8 sm:p-16 bg-white relative">
        <div className="max-w-md w-full mx-auto">
          <div className="lg:hidden flex items-center gap-2 font-display font-black text-2xl tracking-tighter mb-12">
            AI<span className="text-electric">.</span>WORKFORCE
          </div>

          <div className="text-xs uppercase tracking-[0.25em] text-ink2 mb-6">
            / Operator Sign-in
          </div>
          <h2 className="font-display font-black text-4xl lg:text-5xl tracking-tighter leading-none mb-6">
            Open the<br />control room.
          </h2>
          <p className="text-ink2 text-base leading-relaxed mb-10">
            One click. Google account. Your AI agents are waiting.
          </p>

          <button
            data-testid="google-login-btn"
            onClick={handleLogin}
            className="group w-full bg-ink text-white px-6 py-4 font-display font-semibold text-base flex items-center justify-between hover:bg-electric transition-colors duration-200 shadow-hard"
          >
            <span className="flex items-center gap-3">
              <span className="bg-white text-ink w-7 h-7 grid place-items-center font-bold text-xs">G</span>
              Continue with Google
            </span>
            <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform duration-200" />
          </button>

          <div className="grid grid-cols-3 gap-0 mt-14 border border-line">
            <div className="p-5 border-r border-line">
              <Bot size={20} strokeWidth={1.75} className="text-electric mb-3" />
              <div className="text-xs uppercase tracking-[0.2em] text-ink2">/ 01</div>
              <div className="font-display font-bold text-sm mt-1">2 Agents</div>
            </div>
            <div className="p-5 border-r border-line">
              <Brain size={20} strokeWidth={1.75} className="text-electric mb-3" />
              <div className="text-xs uppercase tracking-[0.2em] text-ink2">/ 02</div>
              <div className="font-display font-bold text-sm mt-1">Memory</div>
            </div>
            <div className="p-5">
              <Briefcase size={20} strokeWidth={1.75} className="text-electric mb-3" />
              <div className="text-xs uppercase tracking-[0.2em] text-ink2">/ 03</div>
              <div className="font-display font-bold text-sm mt-1">Stripe</div>
            </div>
          </div>

          <div className="mt-10 flex items-center gap-2 text-xs text-ink2">
            <Sparkles size={12} /> Powered by Claude Sonnet 4.6 + Gemini 3 Flash
          </div>
        </div>
      </div>
    </div>
  );
}
