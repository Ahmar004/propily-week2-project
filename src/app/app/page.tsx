"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { api } from "@/lib/api";
import { addDays, fmtDay, londonDay, mondayOf, toIso } from "@/lib/time";
import Calendar from "./Calendar";
import { BookSheet, DetailSheet, type Prefill } from "./Sheets";
import { Audit, Properties } from "./Panels";
import { Team } from "./Team";
import { ErrorText, Field, Sheet, type Me, type Viewing } from "./shared";

type Tab = "calendar" | "properties" | "team" | "audit";
const POLL_MS = 3000;

export default function AppPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [tab, setTab] = useState<Tab>("calendar");
  const [view, setView] = useState<"day" | "week">("day");
  const [day, setDay] = useState(() => londonDay(new Date()));
  const [agentFilter, setAgentFilter] = useState("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [offline, setOffline] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [booking, setBooking] = useState<Prefill | null>(null);
  const [account, setAccount] = useState(false);
  const [toast, setToast] = useState<{ msg: string; bad?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastJson = useRef("");

  const days = useMemo(() => (view === "day" ? [day] : Array.from({ length: 7 }, (_, i) => addDays(mondayOf(day), i))), [view, day]);
  const flash = (msg: string, bad = false) => { clearTimeout(toastTimer.current); setToast({ msg, bad }); toastTimer.current = setTimeout(() => setToast(null), 4000); };

  const loadMe = useCallback(() => api<Me>("/me").then(setMe).catch((e) => setLoadErr(e.message)), []);
  useEffect(() => {
    loadMe();
    const q = new URLSearchParams(location.search).get("day"); // open a given day, for example /app?day=2027-03-28
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q) && !isNaN(Date.parse(q))) setDay(q);
  }, [loadMe]);

  // live updates: ask the server for changes every few seconds, and at once when the tab comes back into view
  const load = useCallback(async () => {
    const from = toIso(days[0], "00:00"), to = toIso(addDays(days[days.length - 1], 1), "00:00");
    try {
      const list = await api<Viewing[]>(`/viewings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      const text = JSON.stringify(list);
      if (text !== lastJson.current) { lastJson.current = text; setViewings(list); }
      setOffline(false);
    } catch { setOffline(true); }
  }, [days]);
  useEffect(() => {
    lastJson.current = "";
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    addEventListener("online", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); removeEventListener("online", vis); };
  }, [load]);

  if (loadErr) return <main className="min-h-screen grid place-items-center p-6 text-center"><div className="card p-6 max-w-sm"><p className="font-bold">We could not load your calendar.</p><p className="text-muted text-sm mt-1">{loadErr}</p><button className="btn btn-primary mt-4" onClick={() => { setLoadErr(""); loadMe(); }}>Try again</button></div></main>;
  if (!me) return <main className="min-h-screen grid place-items-center text-muted"><span className="flex items-center gap-2"><span className="live-dot" />Loading your calendar…</span></main>;

  const staff = me.user.role !== "landlord";
  const shown = viewings.filter((v) => showCancelled || v.status !== "cancelled");
  const open = viewings.find((v) => v.id === openId) ?? null;
  const tabs: [Tab, string, IconName][] = [["calendar", "Calendar", "calendar"], ["properties", me.user.role === "landlord" ? "My properties" : "Properties", "building"], ...(me.user.role === "admin" ? [["team", "Team", "user"], ["audit", "Audit log", "history"]] as [Tab, string, IconName][] : [])];
  const setupLeft = me.user.role === "admin" && (!me.properties.length || !me.agents.some((a) => a.active));
  const title = view === "day" ? fmtDay(toIso(day, "12:00")) + (day === londonDay(new Date()) ? ", today" : "") : `Week of ${fmtDay(toIso(days[0], "12:00"))}`;

  async function move(v: Viewing, to: { startsAt: string; agentId: string }) {
    setViewings((list) => list.map((x) => (x.id === v.id ? { ...x, starts_at: to.startsAt, ends_at: new Date(+new Date(to.startsAt) + 30 * 60000).toISOString(), agent_id: to.agentId } : x)));
    try { await api(`/viewings/${v.id}`, { method: "PATCH", body: to }); flash("Viewing moved."); }
    catch (e) { flash((e as Error).message, true); }
    lastJson.current = ""; load();
  }

  return (
    <div className="min-h-screen pb-20 sm:pb-6">
      <header className="sticky top-0 z-40 bg-bg/90 backdrop-blur border-b border-line">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-4 py-2.5 flex items-center gap-3">
          <Link href="/" className="h text-lg flex items-center gap-2 shrink-0" aria-label="Viewly home"><span className="inline-grid place-items-center w-8 h-8 rounded-lg bg-rust text-white text-sm">V</span><span className="hidden md:inline">Viewly</span></Link>
          <nav className="hidden sm:flex bg-card border border-line rounded-full p-1 text-sm font-bold" aria-label="Sections">
            {tabs.map(([t, label, icon]) => (
              <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined} className={`px-3 py-1.5 rounded-full flex items-center gap-1.5 ${tab === t ? "bg-rust text-white" : "text-muted hover:text-ink"}`}><Icon name={icon} size={15} />{label}</button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm min-w-0">
            <span className={`flex items-center gap-2 font-bold shrink-0 ${offline ? "text-[#9a2f0b]" : "text-teal"}`} role="status">
              {offline ? <><Icon name="refresh" size={14} />Reconnecting</> : <><span className="live-dot" />Live</>}
            </span>
            <button onClick={() => setAccount(true)} className="text-right leading-tight min-w-0 rounded-xl px-2 py-1 hover:bg-card" aria-label="Account">
              <b className="hidden sm:block truncate">{me.user.name}</b><span className="hidden sm:block text-muted capitalize text-xs">{me.user.role} · {me.user.agency}</span>
              <span className="sm:hidden inline-grid place-items-center w-8 h-8 rounded-full bg-card border border-line"><Icon name="user" size={16} /></span>
            </button>
            <button className="btn btn-ghost !py-1.5 !px-3 text-sm shrink-0" onClick={async () => { await api("/logout", { method: "POST", body: {} }).catch(() => {}); location.href = "/login"; }}><Icon name="logout" size={15} /><span className="hidden sm:inline">Sign out</span></button>
          </div>
        </div>
      </header>

      {offline && <div className="bg-[#fbe6dc] text-[#7a2f0b] text-sm text-center py-2 px-4">Connection lost. Your calendar will update again as soon as we are back online.</div>}

      {tab === "calendar" && (
        <main className="max-w-[1400px] mx-auto px-3 sm:px-4 py-4">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="flex items-center gap-1">
              <button className="btn btn-ghost !p-2" aria-label={view === "day" ? "Previous day" : "Previous week"} onClick={() => setDay(addDays(day, view === "day" ? -1 : -7))}><Icon name="arrowLeft" /></button>
              <button className="btn btn-ghost !py-2 !px-3 text-sm" onClick={() => setDay(londonDay(new Date()))}>Today</button>
              <button className="btn btn-ghost !p-2" aria-label={view === "day" ? "Next day" : "Next week"} onClick={() => setDay(addDays(day, view === "day" ? 1 : 7))}><Icon name="arrowRight" /></button>
            </div>
            <h1 className="text-lg sm:text-2xl mx-1" data-testid="cal-title">{title}</h1>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {me.user.role === "admin" && (
                <select aria-label="Show agent" className="input !w-auto !py-2 text-sm" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
                  <option value="">All agents</option>
                  {me.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              )}
              <label className="text-sm flex items-center gap-1.5 font-semibold text-muted cursor-pointer"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="accent-[#9a3d10]" />Show cancelled</label>
              <div className="flex bg-card border border-line rounded-full p-1 text-sm font-bold" role="tablist" aria-label="Calendar view">
                {(["day", "week"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`px-3 py-1 rounded-full capitalize ${view === v ? "bg-ink text-white" : "text-muted"}`}>{v}</button>)}
              </div>
              {staff && <button className="btn btn-primary !py-2 hidden sm:inline-flex" onClick={() => setBooking({ day })}><Icon name="plus" size={16} />Book viewing</button>}
            </div>
          </div>
          {setupLeft && (
            <section className="card p-4 sm:p-5 mb-3" aria-label="Get started">
              <h2 className="text-lg">Welcome to Viewly. Three steps to your first booking:</h2>
              <ol className="mt-3 grid sm:grid-cols-3 gap-2 text-sm">
                {([["Add a property", me.properties.length > 0, "properties"], ["Add an agent and their working hours", me.agents.some((a) => a.active), "team"], ["Book a viewing", false, null]] as [string, boolean, Tab | null][]).map(([label, done, go], i) => (
                  <li key={label}>
                    <button disabled={!go || done} onClick={() => go && setTab(go)} className={`w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-2 font-bold ${done ? "border-teal text-teal bg-[#dcebe7]" : "border-line bg-white enabled:hover:border-rust"}`}>
                      <span className={`w-6 h-6 rounded-full grid place-items-center text-xs shrink-0 ${done ? "bg-teal text-white" : "bg-card border border-line"}`}>{done ? <Icon name="check" size={13} /> : i + 1}</span>{label}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {!staff && <p className="card px-4 py-3 mb-3 text-sm text-muted flex items-center gap-2"><Icon name="lock" size={16} />Read only. You see viewings at your own properties.</p>}
          {staff && !setupLeft && <p className="text-xs text-muted mb-2 hidden sm:block">Click an empty time to book it. Drag a viewing to move it. All times are UK time.</p>}
          <Calendar me={me} view={view} days={days} viewings={shown} agentFilter={agentFilter}
            onOpen={(v) => setOpenId(v.id)} onCreate={(s) => setBooking(s)} onMove={move} onPickDay={(d) => { setDay(d); setView("day"); }} />
        </main>
      )}
      {tab === "properties" && <Properties me={me} onAdded={loadMe} onBook={(propertyId) => { setTab("calendar"); setBooking({ day, propertyId }); }} />}
      {tab === "team" && me.user.role === "admin" && <Team me={me} onChanged={loadMe} />}
      {tab === "audit" && me.user.role === "admin" && <Audit />}
      {account && <AccountSheet me={me} onClose={() => setAccount(false)} onDone={() => { setAccount(false); flash("Password changed. Other devices are signed out."); }} />}

      {/* phone: bottom navigation and a floating book button */}
      {staff && tab === "calendar" && <button className="sm:hidden fixed right-4 bottom-20 z-40 btn btn-primary !p-4 shadow-xl" aria-label="Book viewing" onClick={() => setBooking({ day })}><Icon name="plus" size={22} /></button>}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-card border-t border-line grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }} aria-label="Sections">
        {tabs.map(([t, label, icon]) => (
          <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined} className={`py-2.5 flex flex-col items-center gap-0.5 text-[11px] font-bold ${tab === t ? "text-rust" : "text-muted"}`}><Icon name={icon} size={20} />{label}</button>
        ))}
      </nav>

      {booking && <BookSheet me={me} prefill={booking} onClose={() => setBooking(null)} onBooked={() => { lastJson.current = ""; load(); }} />}
      {open && <DetailSheet me={me} v={open} onClose={() => setOpenId(null)} onChanged={(m) => { setOpenId(null); flash(m); lastJson.current = ""; load(); }} />}
      {toast && <div role="status" className={`fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-[60] rounded-full px-5 py-3 font-bold shadow-xl text-white flex items-center gap-2 max-w-[92vw] ${toast.bad ? "bg-[#9a2f0b]" : "bg-teal"}`} style={{ animation: "pop .3s both" }}><Icon name={toast.bad ? "x" : "check"} size={16} />{toast.msg}</div>}
    </div>
  );
}

/** Your account: who you are, and a password change that signs out every other device. */
function AccountSheet({ me, onClose, onDone }: { me: Me; onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (next !== again) return setErr("The two new passwords do not match.");
    setBusy(true);
    try { await api("/password", { method: "POST", body: { current, next } }); onDone(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Sheet title="Account" onClose={onClose}>
      <p className="text-sm"><b>{me.user.name}</b> · {me.user.email}</p>
      <p className="text-sm text-muted"><span className="capitalize">{me.user.role}</span> at {me.user.agency}</p>
      <form onSubmit={submit} className="space-y-3 mt-5 border-t border-line pt-4" noValidate>
        <h3 className="font-extrabold">Change password</h3>
        <input type="email" autoComplete="username" value={me.user.email} readOnly hidden />
        <Field label="Current password" htmlFor="a-cur"><input id="a-cur" type="password" className="input" autoComplete="current-password" maxLength={200} value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password" htmlFor="a-new" hint="At least 10 characters. A short sentence is easy to remember and hard to guess."><input id="a-new" type="password" className="input" autoComplete="new-password" maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="New password again" htmlFor="a-again"><input id="a-again" type="password" className="input" autoComplete="new-password" maxLength={200} value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
        <ErrorText>{err}</ErrorText>
        <button className="btn btn-primary w-full justify-center" disabled={busy || !current || !next}>{busy ? "Saving…" : "Change password"}</button>
        <p className="text-xs text-muted">This signs you out on every other device.</p>
      </form>
    </Sheet>
  );
}
