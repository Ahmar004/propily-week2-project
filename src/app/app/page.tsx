"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, fmtDay, fmtFull, fmtTime, londonDay, mondayOf, toIso } from "@/lib/time";

type Me = { user: { name: string; role: string; agency: string; id: string }; properties: { id: string; address: string }[]; agents: { id: string; name: string }[] };
type V = { id: string; property_id: string; agent_id: string; applicant_name: string; applicant_email: string; starts_at: string; ends_at: string; status: string; address: string; agent_name: string };
type S = { agentId: string; agentName: string; startsAt: string; reason: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api${path}`, { ...init, headers: { "content-type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== "/login") location.href = "/login";
  if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
  return j as T;
}
const COLORS = ["#1f6f68", "#6b4fbb", "#9a3d10", "#2f5f9a"];

export default function CalendarApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [view, setView] = useState<"day" | "week">("day");
  const [day, setDay] = useState(londonDay(new Date()));
  const [items, setItems] = useState<V[]>([]);
  const [sel, setSel] = useState<V | null>(null);
  const [tab, setTab] = useState<"calendar" | "audit">("calendar");
  const [toast, setToast] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [booking, setBooking] = useState(false);

  const days = useMemo(() => (view === "day" ? [day] : Array.from({ length: 7 }, (_, i) => addDays(mondayOf(day), i))), [view, day]);
  const flash = (msg: string, bad = false) => { setToast({ msg, bad }); setTimeout(() => setToast(null), 3500); };

  const load = useCallback(async () => {
    const from = toIso(days[0], "00:00"), to = toIso(addDays(days[days.length - 1], 1), "00:00");
    try { setItems(await api<V[]>(`/viewings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)); } catch { /* keep last data */ }
  }, [days]);

  useEffect(() => { api<Me>("/me").then(setMe).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 2500); // live updates across windows
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { if (sel) setSel(items.find((i) => i.id === sel.id) ?? null); }, [items]); // eslint-disable-line

  if (!me) return <main className="min-h-screen grid place-items-center text-muted">Loading your calendar…</main>;
  const canWrite = me.user.role !== "landlord";
  const colorOf = (agentId: string) => COLORS[Math.max(0, me.agents.findIndex((a) => a.id === agentId)) % COLORS.length];

  return (
    <div className="min-h-screen">
      <nav className="sticky top-0 z-30 bg-bg/90 backdrop-blur border-b border-line">
        <div className="max-w-[1200px] mx-auto px-4 py-3 flex items-center gap-3 flex-wrap">
          <Link href="/" className="h text-lg flex items-center gap-2"><span className="inline-grid place-items-center w-7 h-7 rounded-lg bg-rust text-white text-sm">V</span><span className="hidden sm:inline">Viewly</span></Link>
          <div className="flex bg-card border border-line rounded-full p-1 text-sm font-bold">
            {(["calendar", ...(me.user.role === "admin" ? ["audit"] : [])] as const).map((t) => (
              <button key={t} onClick={() => setTab(t as "calendar" | "audit")} className={`px-3 py-1 rounded-full capitalize ${tab === t ? "bg-rust text-white" : "text-muted"}`}>{t === "audit" ? "Audit log" : t}</button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="flex items-center gap-2 text-teal font-bold"><span className="live-dot" />Live</span>
            <span className="hidden sm:block text-right leading-tight"><b>{me.user.name}</b><br /><span className="text-muted capitalize">{me.user.role} · {me.user.agency}</span></span>
            <button className="btn btn-ghost !py-1.5 !px-3 text-sm" onClick={async () => { await api("/logout", { method: "POST" }); location.href = "/login"; }}>Sign out</button>
          </div>
        </div>
      </nav>

      {tab === "audit" ? <Audit /> : (
        <main className="max-w-[1200px] mx-auto px-4 py-5">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button className="btn btn-ghost !px-3 !py-2" aria-label="Previous" onClick={() => setDay(addDays(day, view === "day" ? -1 : -7))}>←</button>
            <button className="btn btn-ghost !px-3 !py-2 text-sm" onClick={() => setDay(londonDay(new Date()))}>Today</button>
            <button className="btn btn-ghost !px-3 !py-2" aria-label="Next" onClick={() => setDay(addDays(day, view === "day" ? 1 : 7))}>→</button>
            <h1 className="text-xl sm:text-2xl ml-1">{view === "day" ? fmtDay(toIso(day, "12:00")) : `Week of ${fmtDay(toIso(days[0], "12:00"))}`}</h1>
            <div className="flex bg-card border border-line rounded-full p-1 text-sm font-bold ml-auto">
              {(["day", "week"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`px-3 py-1 rounded-full capitalize ${view === v ? "bg-ink text-white" : "text-muted"}`}>{v}</button>)}
            </div>
            {canWrite && <button className="btn btn-primary" onClick={() => setBooking(true)}>+ Book viewing</button>}
          </div>
          {!canWrite && <p className="card px-4 py-3 mb-4 text-sm text-muted">Read-only view: you see viewings at your own properties.</p>}

          <div className={`grid gap-3 ${view === "week" ? "md:grid-cols-7" : ""}`}>
            {days.map((d) => {
              const list = items.filter((v) => londonDay(v.starts_at) === d);
              return (
                <section key={d} className="card p-3 min-h-[120px]">
                  <h2 className={`text-sm mb-2 ${d === londonDay(new Date()) ? "text-rust" : ""}`}>{fmtDay(toIso(d, "12:00"))}</h2>
                  {list.length === 0 && <p className="text-xs text-muted">No viewings</p>}
                  <div className="space-y-2">
                    {list.map((v) => (
                      <button key={v.id} onClick={() => setSel(v)} className={`w-full text-left rounded-xl p-2.5 border-l-4 bg-white hover:shadow-md transition ${v.status === "cancelled" ? "opacity-50 line-through" : ""}`} style={{ borderColor: colorOf(v.agent_id) }}>
                        <div className="text-sm font-extrabold">{fmtTime(v.starts_at)}–{fmtTime(v.ends_at)}</div>
                        <div className="text-sm">{v.address}</div>
                        <div className="text-xs text-muted">{v.agent_name} · {v.status}</div>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
          <p className="text-xs text-muted mt-3">All times shown in UK time (Europe/London).</p>
        </main>
      )}

      {booking && <BookPanel me={me} day={day} onClose={() => setBooking(false)} onDone={(link) => { setBooking(false); load(); flash("Viewing booked. Applicant link copied."); navigator.clipboard?.writeText(location.origin + link).catch(() => {}); }} onError={(m) => flash(m, true)} />}
      {sel && <Detail v={sel} canWrite={canWrite} onClose={() => setSel(null)} onChanged={(m) => { load(); flash(m); }} onError={(m) => flash(m, true)} />}
      {toast && <div role="status" className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-full px-5 py-3 font-bold shadow-xl text-white ${toast.bad ? "bg-rust" : "bg-teal"}`} style={{ animation: "pop .35s both" }}>{toast.msg}</div>}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 bg-black/30 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="card w-full sm:max-w-lg max-h-[90vh] overflow-auto p-5 rounded-b-none sm:rounded-b-[22px]" style={{ animation: "pop .3s both" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4"><h2 className="text-xl">{title}</h2><button onClick={onClose} className="btn btn-ghost !p-2 !px-3" aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

function BookPanel({ me, day, onClose, onDone, onError }: { me: Me; day: string; onClose: () => void; onDone: (link: string) => void; onError: (m: string) => void }) {
  const [propertyId, setPropertyId] = useState(me.properties[0]?.id ?? "");
  const [d, setD] = useState(day);
  const [sugs, setSugs] = useState<S[] | null>(null);
  const [pick, setPick] = useState<S | null>(null);
  const [agentId, setAgentId] = useState(me.user.role === "agent" ? me.user.id : me.agents[0]?.id ?? "");
  const [time, setTime] = useState("10:00");
  const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setSugs(null); setPick(null);
    if (propertyId) api<S[]>(`/suggest?propertyId=${propertyId}&day=${d}`).then(setSugs).catch((e) => { setSugs([]); onError(e.message); });
  }, [propertyId, d]); // eslint-disable-line
  async function book() {
    setBusy(true);
    try {
      const r = await api<{ magicLink: string }>("/viewings", { method: "POST", body: JSON.stringify({ propertyId, agentId: pick?.agentId ?? agentId, startsAt: pick?.startsAt ?? toIso(d, time), applicantName: name, applicantEmail: email }) });
      onDone(r.magicLink);
    } catch (e) { onError((e as Error).message); setBusy(false); }
  }
  return (
    <Sheet title="Book a viewing" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><label className="label">Property</label><select className="input" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>{me.properties.map((p) => <option key={p.id} value={p.id}>{p.address}</option>)}</select></div>
        <div className="col-span-2"><label className="label">Day</label><input type="date" className="input" value={d} onChange={(e) => e.target.value && setD(e.target.value)} /></div>
      </div>
      <p className="label mt-4">Best options</p>
      {sugs === null ? <p className="text-sm text-muted">Finding the best slots…</p> : sugs.length === 0 ? <p className="text-sm text-muted">No free slots that day. Try another day or pick a time manually.</p> : (
        <div className="grid gap-2">
          {sugs.map((s, i) => (
            <button key={s.agentId + s.startsAt} onClick={() => setPick(pick === s ? null : s)} className={`text-left rounded-xl p-3 border-2 transition ${pick === s ? "border-rust bg-white" : "border-line"}`}>
              <div className="flex justify-between"><b>{fmtTime(s.startsAt)} · {s.agentName}</b>{i === 0 && <span className="text-xs font-bold text-teal">BEST</span>}</div>
              <div className="text-xs text-muted">{s.reason}</div>
            </button>
          ))}
        </div>
      )}
      {!pick && (
        <div className="grid grid-cols-2 gap-3 mt-3">
          <div><label className="label">Or pick agent</label><select className="input" value={agentId} disabled={me.user.role === "agent"} onChange={(e) => setAgentId(e.target.value)}>{me.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div><label className="label">Time (UK)</label><input type="time" step={900} className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 mt-4">
        <div><label className="label">Applicant name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label">Applicant email</label><input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      </div>
      <button className="btn btn-primary w-full justify-center mt-5" disabled={busy || !name || !email} onClick={book}>{busy ? "Booking…" : "Book 30 min viewing"}</button>
    </Sheet>
  );
}

function Detail({ v, canWrite, onClose, onChanged, onError }: { v: V; canWrite: boolean; onClose: () => void; onChanged: (m: string) => void; onError: (m: string) => void }) {
  const [day, setDay] = useState(londonDay(v.starts_at));
  const [time, setTime] = useState(fmtTime(v.starts_at));
  const [link, setLink] = useState("");
  const act = async (body: object, msg: string) => {
    try { await api(`/viewings/${v.id}`, { method: "PATCH", body: JSON.stringify(body) }); onChanged(msg); } catch (e) { onError((e as Error).message); }
  };
  const active = v.status !== "cancelled";
  return (
    <Sheet title={v.address} onClose={onClose}>
      <p className="font-bold">{fmtFull(v.starts_at)}</p>
      <p className="text-muted text-sm">Agent: {v.agent_name} · Applicant: {v.applicant_name} ({v.applicant_email})</p>
      <p className="mt-2 inline-block text-xs font-extrabold uppercase tracking-wider px-2 py-1 rounded-full bg-white border border-line">{v.status}</p>
      {canWrite && active && (
        <>
          <p className="label mt-5">Move to</p>
          <div className="flex gap-2">
            <input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} />
            <input type="time" step={900} className="input" value={time} onChange={(e) => setTime(e.target.value)} />
            <button className="btn btn-primary shrink-0" onClick={() => act({ startsAt: toIso(day, time) }, "Viewing moved.")}>Move</button>
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            <button className="btn btn-ghost" onClick={async () => { try { const r = await api<{ magicLink: string }>(`/viewings/${v.id}/link`); setLink(location.origin + r.magicLink); navigator.clipboard?.writeText(location.origin + r.magicLink).catch(() => {}); } catch (e) { onError((e as Error).message); } }}>Applicant link</button>
            <button className="btn btn-ghost !text-rust" onClick={() => act({ status: "cancelled" }, "Viewing cancelled.")}>Cancel viewing</button>
          </div>
          {link && <div className="mt-3"><p className="text-xs text-muted mb-1">Copied. Send this to the applicant:</p><input readOnly className="input text-xs" value={link} onFocus={(e) => e.target.select()} /><a className="text-sm font-bold text-rust underline mt-1 inline-block" href={link} target="_blank">Open link</a></div>}
        </>
      )}
    </Sheet>
  );
}

function Audit() {
  const [rows, setRows] = useState<{ id: number; actor: string; action: string; viewing_id: string; detail: { starts_at?: string; old_starts_at?: string }; at: string }[] | null>(null);
  useEffect(() => { const l = () => api<typeof rows>("/audit").then(setRows).catch(() => setRows([])); l(); const t = setInterval(l, 4000); return () => clearInterval(t); }, []);
  return (
    <main className="max-w-[900px] mx-auto px-4 py-6">
      <h1 className="text-2xl mb-4">Audit log</h1>
      {!rows ? <p className="text-muted">Loading…</p> : (
        <div className="card divide-y divide-line">
          {rows.length === 0 && <p className="p-4 text-muted">No changes yet.</p>}
          {rows.map((r) => (
            <div key={r.id} className="p-3 text-sm flex flex-wrap gap-x-3">
              <span className="text-muted w-36 shrink-0">{fmtDay(r.at)} {fmtTime(r.at)}</span>
              <b className="capitalize">{r.action}</b>
              <span>by {r.actor}</span>
              {r.detail?.starts_at && <span className="text-muted">→ {fmtDay(r.detail.starts_at)} {fmtTime(r.detail.starts_at)}{r.action === "moved" && r.detail.old_starts_at ? ` (was ${fmtTime(r.detail.old_starts_at)})` : ""}</span>}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
