"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/icons";
import { addDays, fmtFull, londonDay, londonMinutes, toIso } from "@/lib/time";

type V = { address: string; postcode: string; agent: string; starts_at: string; status: "booked" | "confirmed" | "cancelled"; applicant_name: string };
const TIMES = Array.from({ length: 41 }, (_, i) => 8 * 60 + i * 15).map((m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);

/** The applicant's page. The link itself is the only key: no account, no password. */
export default function Applicant({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const headers = { "x-link-token": token };
  const [v, setV] = useState<V | null>(null);
  const [bad, setBad] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [mode, setMode] = useState<"" | "move" | "cancel">("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("10:00");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const j = await api<V>("/applicant", { headers });
      setV(j); setDay(londonDay(j.starts_at));
      const m = londonMinutes(j.starts_at);
      setTime(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    } catch (e) { setBad((e as Error).message); }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function act(action: string, extra: object, done: string) {
    setBusy(true); setMsg(null);
    try { await api("/applicant", { method: "POST", headers, body: { action, ...extra } }); setMsg({ text: done, ok: true }); setMode(""); await load(); }
    catch (e) { setMsg({ text: (e as Error).message, ok: false }); }
    finally { setBusy(false); }
  }

  const past = v && +new Date(v.starts_at) <= Date.now();
  const today = londonDay(new Date());
  return (
    <main className="min-h-screen grid place-items-center px-4 py-10 relative overflow-hidden">
      <div className="blob" style={{ width: 360, height: 360, background: "#b8c9a8", top: -100, right: -80 }} />
      <div className="card relative w-full max-w-md p-6 sm:p-7 shadow-xl">
        <div className="flex items-center gap-2 text-sm font-bold text-muted"><span className="inline-grid place-items-center w-7 h-7 rounded-lg bg-rust text-white text-xs">V</span>Your viewing</div>
        {bad ? (
          <div className="mt-4" data-testid="link-invalid">
            <h1 className="text-2xl">This link does not work</h1>
            <p className="text-muted mt-2">{bad}</p>
          </div>
        ) : !v ? <p className="text-muted mt-4">Loading your viewing…</p> : (
          <>
            <h1 className="text-2xl mt-4 leading-tight">{v.address}</h1>
            <p className="text-sm text-muted">{v.postcode}</p>
            <div className="mt-4 rounded-2xl bg-white border border-line p-4 space-y-1">
              <p className="font-bold flex items-center gap-2"><Icon name="clock" size={16} />{fmtFull(v.starts_at)}</p>
              <p className="text-sm text-muted pl-6">UK time, 30 minutes</p>
              <p className="text-sm flex items-center gap-2"><Icon name="user" size={16} />Hi {v.applicant_name}, {v.agent} will show you around.</p>
            </div>
            <p className="mt-3" data-testid="status">
              {v.status === "confirmed" && <span className="inline-flex items-center gap-1 font-bold text-teal"><Icon name="check" size={16} />You have confirmed this viewing</span>}
              {v.status === "booked" && <span className="font-bold">Please confirm you can come</span>}
              {v.status === "cancelled" && <span className="inline-flex items-center gap-1 font-bold text-[#9a2f0b]"><Icon name="x" size={16} />This viewing is cancelled</span>}
            </p>

            {v.status !== "cancelled" && !past && (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {v.status !== "confirmed" && <button className="btn btn-primary" disabled={busy} onClick={() => act("confirm", {}, "Thank you. Your viewing is confirmed.")}><Icon name="check" size={16} />Confirm</button>}
                  <button className="btn btn-ghost" onClick={() => setMode(mode === "move" ? "" : "move")}>Change time</button>
                  <button className="btn btn-ghost !text-[#9a2f0b]" onClick={() => setMode(mode === "cancel" ? "" : "cancel")}>Cancel</button>
                </div>
                {mode === "move" && (
                  <div className="rounded-2xl border border-line bg-white p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="label" htmlFor="a-day">Day</label><input id="a-day" type="date" className="input" min={today} max={addDays(today, 365)} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
                      <div><label className="label" htmlFor="a-time">Time (UK)</label><select id="a-time" className="input" value={time} onChange={(e) => setTime(e.target.value)}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></div>
                    </div>
                    <button className="btn btn-primary mt-3" disabled={busy} onClick={() => act("reschedule", { startsAt: toIso(day, time) }, "Done. Your viewing has a new time.")}>Save new time</button>
                  </div>
                )}
                {mode === "cancel" && (
                  <div className="rounded-2xl border border-[#e9b9a3] bg-[#fbe6dc] p-3">
                    <p className="text-sm font-semibold">Cancel this viewing? You cannot undo this, but you can ask the agency for a new one.</p>
                    <button className="btn btn-primary mt-2" disabled={busy} onClick={() => act("cancel", {}, "Your viewing is cancelled. Thank you for letting us know.")}>Yes, cancel it</button>
                  </div>
                )}
              </div>
            )}
            {past && v.status !== "cancelled" && <p className="mt-4 text-sm text-muted">This viewing time has passed.</p>}
            {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-4 text-sm font-semibold rounded-xl px-3 py-2 ${msg.ok ? "bg-[#dcebe7] text-[#1f4f4a]" : "bg-[#fbe6dc] text-[#9a2f0b]"}`}>{msg.text}</p>}
            <p className="mt-6 text-xs text-muted">This private link only works for this viewing and stops working after 7 days. Please do not share it.</p>
          </>
        )}
      </div>
    </main>
  );
}
