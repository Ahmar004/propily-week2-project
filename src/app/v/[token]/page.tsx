"use client";
import { use, useCallback, useEffect, useState } from "react";
import { fmtFull, fmtTime, londonDay, toIso } from "@/lib/time";

type V = { address: string; agent: string; starts_at: string; status: string; applicant_name: string };

export default function Applicant({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [v, setV] = useState<V | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [day, setDay] = useState(""); const [time, setTime] = useState("");
  const load = useCallback(async () => {
    const r = await fetch(`/api/applicant?token=${encodeURIComponent(token)}`);
    const j = await r.json();
    if (!r.ok) setErr(j.error); else { setV(j); setDay(londonDay(j.starts_at)); setTime(fmtTime(j.starts_at)); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  async function act(action: string, extra: object = {}) {
    setMsg("");
    const r = await fetch("/api/applicant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, action, ...extra }) });
    const j = await r.json();
    if (!r.ok) setMsg(j.error); else { setMsg(action === "cancel" ? "Your viewing is cancelled." : action === "confirm" ? "Thanks, your viewing is confirmed." : "Your viewing has been moved."); load(); }
  }
  return (
    <main className="min-h-screen grid place-items-center px-4 py-10">
      <div className="card w-full max-w-md p-7 shadow-xl">
        <p className="eyebrow">[ Your viewing ]</p>
        {err ? <><h1 className="text-2xl mt-2">Link not valid</h1><p className="text-muted mt-2">{err}</p></> : !v ? <p className="text-muted mt-3">Loading…</p> : (
          <>
            <h1 className="text-2xl mt-2">{v.address}</h1>
            <p className="mt-2 font-bold">{fmtFull(v.starts_at)} <span className="text-muted font-normal">(UK time)</span></p>
            <p className="text-muted">Hi {v.applicant_name}, your agent is {v.agent}.</p>
            <p className="mt-3 inline-block text-xs font-extrabold uppercase tracking-wider px-2 py-1 rounded-full bg-white border border-line">{v.status}</p>
            {v.status !== "cancelled" && (
              <>
                <div className="flex gap-2 mt-5">
                  {v.status !== "confirmed" && <button className="btn btn-primary" onClick={() => act("confirm")}>Confirm</button>}
                  <button className="btn btn-ghost !text-rust" onClick={() => act("cancel")}>Cancel</button>
                </div>
                <p className="label mt-5">Reschedule</p>
                <div className="flex gap-2">
                  <input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} />
                  <input type="time" step={900} className="input" value={time} onChange={(e) => setTime(e.target.value)} />
                  <button className="btn btn-ghost shrink-0" onClick={() => act("reschedule", { startsAt: toIso(day, time) })}>Move</button>
                </div>
              </>
            )}
            {msg && <p role="status" className="mt-4 font-semibold text-teal">{msg}</p>}
          </>
        )}
      </div>
    </main>
  );
}
