import React, { useEffect, useState } from "react";
import AppLayout from "@/components/AppLayout";
import api from "@/lib/api";
import { Bot, Sparkles } from "lucide-react";

const AI_GRAPHIC =
  "https://static.prod-images.emergentagent.com/jobs/3b6427ee-6954-494a-a3f8-b91e0a38e100/images/94fe2d380994a367af451746d32c59964d43da4bb93343bb5f576165544a47ab.png";

export default function Agents() {
  const [agents, setAgents] = useState([]);

  useEffect(() => {
    api.get("/agents").then((r) => setAgents(r.data));
  }, []);

  return (
    <AppLayout>
      <div className="border-b border-line bg-white">
        <div className="px-10 py-6">
          <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Roster</div>
          <h1 className="font-display font-black text-3xl tracking-tighter leading-none mt-1">
            AI Workforce
          </h1>
        </div>
      </div>

      <div className="px-10 py-10 space-y-10">
        {agents.map((a, i) => (
          <div
            key={a.agent_id}
            data-testid={`agent-card-${a.role}`}
            className="grid grid-cols-1 lg:grid-cols-12 gap-0 border border-line"
          >
            <div className="lg:col-span-4 p-8 border-r border-line bg-ink text-white relative overflow-hidden">
              <div
                className="absolute inset-0 opacity-30 bg-cover bg-center"
                style={{ backgroundImage: `url(${AI_GRAPHIC})` }}
              />
              <div className="relative">
                <div className="text-[10px] uppercase tracking-[0.25em] opacity-70 mb-2">/ Agent 0{i + 1}</div>
                <div className="w-20 h-20 bg-electric grid place-items-center mb-6">
                  <Bot size={42} strokeWidth={1.25} />
                </div>
                <div className="font-display font-black text-5xl tracking-tighter leading-none">
                  {a.name}
                </div>
                <div className="text-xs uppercase tracking-[0.25em] text-electric mt-3">
                  {a.role.replace("_", " ")}
                </div>
                <div className="mt-8 font-mono text-xs opacity-70">
                  {a.model_provider}/{a.model_name}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 p-8 border-r border-line">
              <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-2">/ Bio</div>
              <p className="text-base leading-relaxed mb-6">{a.description}</p>
              <div className="text-[10px] uppercase tracking-[0.25em] text-ink2 mb-3">/ Skills</div>
              <div className="flex flex-wrap gap-2">
                {a.skills.map((s) => (
                  <span key={s} className="text-xs px-3 py-1 bg-surface2 text-ink uppercase tracking-wider font-mono">
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-3 p-8 bg-surface flex flex-col justify-between">
              <div className="space-y-6">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">Jobs completed</div>
                  <div className="font-display font-black text-4xl tracking-tighter mt-1">{a.jobs_completed}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">Revenue earned</div>
                  <div className="font-display font-black text-4xl tracking-tighter mt-1 text-signal">
                    ${(a.total_earned_usd ?? 0).toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">Base rate</div>
                  <div className="font-mono text-lg mt-1">${a.rate_usd}/job</div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-electric mt-8">
                <Sparkles size={14} /> Learns from every job
              </div>
            </div>
          </div>
        ))}
      </div>
    </AppLayout>
  );
}
