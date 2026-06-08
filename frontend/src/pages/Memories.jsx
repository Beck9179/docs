import React, { useEffect, useState } from "react";
import AppLayout from "@/components/AppLayout";
import api from "@/lib/api";
import { toast } from "sonner";
import { Brain, Plus, Trash2, X, Sparkles, Search } from "lucide-react";

export default function Memories() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ client_email: "", note: "", tags: "" });
  const [semanticQuery, setSemanticQuery] = useState("");
  const [semanticResults, setSemanticResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const load = async () => {
    const { data } = await api.get("/memories");
    setItems(data);
  };
  useEffect(() => {
    load();
  }, []);

  const runSemantic = async (e) => {
    e?.preventDefault?.();
    if (!semanticQuery.trim()) return;
    setSearching(true);
    try {
      const { data } = await api.get("/memories/search", {
        params: { q: semanticQuery, top_k: 8 },
      });
      setSemanticResults(data);
    } catch {
      toast.error("Search failed");
    } finally {
      setSearching(false);
    }
  };

  const clearSemantic = () => {
    setSemanticResults(null);
    setSemanticQuery("");
  };

  const create = async (e) => {
    e.preventDefault();
    try {
      await api.post("/memories", {
        client_email: form.client_email,
        note: form.note,
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      toast.success("Memory saved");
      setShowNew(false);
      setForm({ client_email: "", note: "", tags: "" });
      load();
    } catch {
      toast.error("Failed to save");
    }
  };

  const del = async (id) => {
    await api.delete(`/memories/${id}`);
    load();
  };

  const filtered = items.filter(
    (m) =>
      !filter ||
      m.client_email.toLowerCase().includes(filter.toLowerCase()) ||
      m.note.toLowerCase().includes(filter.toLowerCase())
  );

  // group by client
  const byClient = filtered.reduce((acc, m) => {
    acc[m.client_email] = acc[m.client_email] || [];
    acc[m.client_email].push(m);
    return acc;
  }, {});

  return (
    <AppLayout>
      <div className="border-b border-line bg-white">
        <div className="px-10 py-6 flex items-end justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Semantic recall</div>
            <h1 className="font-display font-black text-3xl tracking-tighter leading-none mt-1">
              Client Memory
            </h1>
            <p className="text-sm text-ink2 mt-2 max-w-xl">
              Every accepted job teaches the agents. Notes are embedded into vectors
              (OpenAI <span className="font-mono">text-embedding-3-small</span>) and
              retrieved by cosine similarity — so the AI always pulls the most
              <em> semantically relevant</em> context, not just the latest.
            </p>
          </div>
          <button
            onClick={() => setShowNew(true)}
            data-testid="new-memory-btn"
            className="bg-ink text-white px-5 py-3 text-sm font-semibold flex items-center gap-2 hover:bg-electric transition-colors shadow-hard"
          >
            <Plus size={16} /> Add Memory
          </button>
        </div>
        <div className="px-10 pb-4 space-y-3">
          <input
            placeholder="Filter (exact match in client or content)…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            data-testid="memory-search"
            className="w-full max-w-md border border-line px-4 py-2 text-sm focus:border-electric focus:outline-none"
          />
          <form onSubmit={runSemantic} className="flex items-center gap-2 max-w-2xl">
            <div className="flex-1 relative">
              <Sparkles
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-electric"
              />
              <input
                placeholder="Semantic search — try 'how should the email feel?'"
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                data-testid="memory-semantic-input"
                className="w-full border border-electric pl-9 pr-4 py-2 text-sm focus:outline-none bg-electric/5"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              data-testid="memory-semantic-search-btn"
              className="bg-electric text-white px-4 py-2 text-xs font-bold uppercase tracking-wider hover:bg-electricDark transition-colors disabled:opacity-50 flex items-center gap-1"
            >
              <Search size={14} />
              {searching ? "Searching…" : "Recall"}
            </button>
            {semanticResults !== null && (
              <button
                type="button"
                onClick={clearSemantic}
                data-testid="memory-semantic-clear"
                className="text-xs uppercase tracking-[0.2em] text-ink2 hover:text-ink"
              >
                Clear
              </button>
            )}
          </form>
        </div>
      </div>

      <div className="px-10 py-10">
        {semanticResults !== null ? (
          <div data-testid="semantic-results">
            <div className="text-[10px] uppercase tracking-[0.25em] text-electric mb-3 flex items-center gap-2">
              <Sparkles size={12} /> Semantic recall · top {semanticResults.length} by cosine similarity
            </div>
            {semanticResults.length === 0 ? (
              <div className="border border-dashed border-line p-8 text-center text-ink2">
                No memories yet. Add some first.
              </div>
            ) : (
              <div className="border-l border-t border-line">
                {semanticResults.map((m) => (
                  <div
                    key={m.memory_id}
                    data-testid={`semantic-hit-${m.memory_id}`}
                    className="grid grid-cols-12 gap-4 p-5 border-r border-b border-line bg-white"
                  >
                    <div className="col-span-2 self-start">
                      <div
                        className={`font-mono text-2xl font-bold ${
                          m.score > 0.4
                            ? "text-electric"
                            : m.score > 0.2
                            ? "text-ink"
                            : "text-ink2"
                        }`}
                      >
                        {(m.score ?? 0).toFixed(2)}
                      </div>
                      <div className="text-[10px] uppercase tracking-[0.2em] text-ink2">
                        cosine
                      </div>
                    </div>
                    <div className="col-span-7">
                      <div className="text-sm leading-relaxed">{m.note}</div>
                      <div className="flex gap-2 mt-2">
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
                    <div className="col-span-3 text-xs font-mono text-ink2 self-center">
                      {m.client_email}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : Object.keys(byClient).length === 0 ? (
          <div className="border border-dashed border-line p-12 text-center" data-testid="memories-empty">
            <Brain size={32} className="mx-auto text-ink2 mb-4" strokeWidth={1.5} />
            <div className="font-display font-bold text-lg">No memories yet</div>
            <div className="text-sm text-ink2">
              Accept a job with feedback, or add a note manually.
            </div>
          </div>
        ) : (
          <div className="space-y-10">
            {Object.entries(byClient).map(([email, list]) => (
              <div key={email} data-testid={`memory-group-${email}`}>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 bg-ink text-white grid place-items-center font-display font-bold">
                    {email[0].toUpperCase()}
                  </div>
                  <div>
                    <div className="font-display font-bold text-lg tracking-tight">{email}</div>
                    <div className="text-xs text-ink2 uppercase tracking-[0.2em]">
                      {list.length} memories
                    </div>
                  </div>
                </div>
                <div className="border-l border-t border-line">
                  {list.map((m) => (
                    <div
                      key={m.memory_id}
                      className="grid grid-cols-12 gap-4 p-5 border-r border-b border-line bg-white"
                    >
                      <div className="col-span-9">
                        <div className="text-sm leading-relaxed">{m.note}</div>
                        <div className="flex gap-2 mt-2">
                          {(m.tags || []).map((t) => (
                            <span key={t} className="text-[10px] px-2 py-0.5 bg-surface2 text-ink2 uppercase tracking-wider">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="col-span-2 self-center text-xs font-mono text-ink2">
                        {new Date(m.created_at).toLocaleDateString()}
                      </div>
                      <div className="col-span-1 self-center text-right">
                        <button
                          onClick={() => del(m.memory_id)}
                          className="text-ink2 hover:text-alert"
                          data-testid={`delete-memory-${m.memory_id}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showNew && (
        <div className="fixed inset-0 bg-ink/50 z-50 grid place-items-center p-4" onClick={() => setShowNew(false)}>
          <form
            onSubmit={create}
            onClick={(e) => e.stopPropagation()}
            data-testid="new-memory-form"
            className="bg-white border border-ink w-full max-w-lg p-8 shadow-hard"
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-ink2">/ Teach the AI</div>
                <h3 className="font-display font-black text-2xl tracking-tighter mt-1">Add memory</h3>
              </div>
              <button type="button" onClick={() => setShowNew(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                type="email"
                placeholder="Client email"
                value={form.client_email}
                onChange={(e) => setForm({ ...form, client_email: e.target.value })}
                data-testid="memory-email"
                className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
              <textarea
                required
                rows={4}
                placeholder="What did you learn? e.g. 'Likes short emails, no exclamation marks, signs off with -J'"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                data-testid="memory-note"
                className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
              <input
                placeholder="Tags (comma-separated)"
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
                className="w-full border border-line px-4 py-3 text-sm focus:border-electric focus:outline-none"
              />
            </div>
            <button
              type="submit"
              data-testid="memory-submit"
              className="mt-6 w-full bg-ink text-white py-3 text-sm font-semibold hover:bg-electric transition-colors"
            >
              Save Memory
            </button>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
