import React, { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import api from "@/lib/api";
import { CheckCircle, Loader2, AlertTriangle } from "lucide-react";

export default function PortalSuccess() {
  const [params] = useSearchParams();
  const sessionId = params.get("session_id");
  const [state, setState] = useState({ status: "checking", payment_status: "pending" });
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    if (!sessionId) {
      setState({ status: "missing", payment_status: "unknown" });
      return;
    }
    let cancelled = false;
    const poll = async (n) => {
      if (cancelled) return;
      try {
        const { data } = await api.get(`/payments/checkout/status/${sessionId}`);
        setState(data);
        setAttempts(n);
        if (data.payment_status === "paid" || data.status === "expired") return;
        if (n >= 8) return;
        setTimeout(() => poll(n + 1), 2000);
      } catch {
        if (n >= 8) {
          setState({ status: "error", payment_status: "unknown" });
          return;
        }
        setTimeout(() => poll(n + 1), 2000);
      }
    };
    poll(0);
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <div className="min-h-screen bg-white grid place-items-center px-6" data-testid="portal-success">
      <div className="max-w-lg w-full border border-ink p-10 text-center shadow-hard">
        {state.payment_status === "paid" ? (
          <>
            <CheckCircle className="mx-auto text-signal mb-6" size={48} />
            <h1 className="font-display font-black text-4xl tracking-tighter">Payment received</h1>
            <p className="text-ink2 mt-4">
              ${(state.amount_total ? state.amount_total / 100 : 0).toFixed(2)} {state.currency?.toUpperCase()} — booked.
              Your delivery is officially complete.
            </p>
          </>
        ) : state.status === "expired" || state.status === "missing" || state.status === "error" ? (
          <>
            <AlertTriangle className="mx-auto text-alert mb-6" size={48} />
            <h1 className="font-display font-black text-3xl tracking-tighter">Something went wrong</h1>
            <p className="text-ink2 mt-4">
              We couldn't confirm the payment. If you were charged, please email us.
            </p>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto text-electric animate-spin mb-6" size={48} />
            <h1 className="font-display font-black text-3xl tracking-tighter">Confirming payment…</h1>
            <p className="text-ink2 mt-4">Attempt {attempts + 1} of 9</p>
          </>
        )}
        <Link
          to="/portal"
          className="inline-block mt-8 bg-ink text-white px-6 py-3 text-sm font-semibold hover:bg-electric transition-colors"
        >
          Brief another job →
        </Link>
      </div>
    </div>
  );
}
