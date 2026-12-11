"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { fmtFull, fmtTime, londonDay, londonMinutes, toIso, addDays } from "@/lib/time";
import { ErrorText, Field, LinkActions, Sheet, StatusPill, hhmm, timeOptions, type Me, type Viewing } from "./shared";

type Suggestion = { agentId: string; agentName: string; startsAt: string; reason: string };
export type Prefill = { day: string; time?: string; agentId?: string; propertyId?: string };

export function BookSheet({ me, prefill, onClose, onBooked }: { me: Me; prefill: Prefill; onClose: () => void; onBooked: () => void }) {
  const isAgent = me.user.role === "agent";
  const today = londonDay(new Date());
  const [propertyId, setPropertyId] = useState(prefill.propertyId ?? me.properties[0]?.id ?? "");
  const [day, setDay] = useState(prefill.day < today ? today : prefill.day);
  const [mode, setMode] = useState<"suggest" | "manual">(prefill.time ? "manual" : "suggest");
  const [sugs, setSugs] = useState<Suggestion[] | null>(null);
  const [sugErr, setSugErr] = useState("");
  const [pick, setPick] = useState<Suggestion | null>(null);
  const [agentId, setAgentId] = useState(isAgent ? me.user.id : prefill.agentId ?? me.agents.find((a) => a.active)?.id ?? "");
  const agent = me.agents.find((a) => a.id === agentId);
  const times = agent ? timeOptions(agent.work_start, agent.work_end) : [];
  const [time, setTime] = useState(prefill.time ?? "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ link: string; startsAt: string; address: string } | null>(null);

  useEffect(() => { if (times.length && !times.includes(time)) setTime(times[0]); }, [agentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (mode !== "suggest" || !propertyId) return;
    let live = true;
    setSugs(null); setPick(null); setSugErr("");
    api<Suggestion[]>(`/suggest?propertyId=${propertyId}&day=${day}`)
      .then((s) => { if (live) { setSugs(s); setPick(s[0] ?? null); } })
      .catch((e) => live && (setSugs([]), setSugErr(e.message)));
    return () => { live = false; };
  }, [propertyId, day, mode]);

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const startsAt = mode === "suggest" ? pick?.startsAt : toIso(day, time);
    const chosenAgent = mode === "suggest" ? pick?.agentId : agentId;
    if (!startsAt || !chosenAgent) return setErr("Please choose one of the suggested times, or pick a time yourself.");
    setBusy(true);
    try {
      const r = await api<{ link: string }>("/viewings", { method: "POST", body: { propertyId, agentId: chosenAgent, startsAt, applicantName: name, applicantEmail: email } });
      setDone({ link: r.link, startsAt, address: me.properties.find((p) => p.id === propertyId)?.address ?? "" });
      onBooked();
    } catch (e) {
      setErr((e as Error).message);
      if (mode === "suggest") api<Suggestion[]>(`/suggest?propertyId=${propertyId}&day=${day}`).then((s) => { setSugs(s); setPick(s[0] ?? null); }).catch(() => {});
    } finally { setBusy(false); }
  }

  if (done) return (
    <Sheet title="Viewing booked" onClose={onClose}>
      <div className="flex items-center gap-3 rounded-2xl bg-[#dcebe7] text-[#1f4f4a] p-3 mb-4">
        <span className="w-9 h-9 rounded-full bg-teal text-white grid place-items-center shrink-0"><Icon name="check" /></span>
        <div><b>{done.address}</b><div className="text-sm">{fmtFull(done.startsAt)} (UK time), with {name}</div></div>
      </div>
      <LinkActions link={done.link} applicant={name} address={done.address} when={fmtFull(done.startsAt)} />
      <button className="btn btn-ghost w-full justify-center mt-4" onClick={onClose}>Done</button>
    </Sheet>
  );

  if (!me.properties.length || !me.agents.some((a) => a.active)) return (
    <Sheet title="Book a viewing" onClose={onClose}>
      <p className="text-sm">Before you can book, your agency needs {!me.properties.length ? "at least one property" : ""}{!me.properties.length && !me.agents.some((a) => a.active) ? " and " : ""}{!me.agents.some((a) => a.active) ? "at least one agent" : ""}.</p>
      <p className="text-sm text-muted mt-1">{me.user.role === "admin" ? "Add them in Properties and Team." : "Please ask your agency admin to add them."}</p>
      <button className="btn btn-ghost w-full justify-center mt-4" onClick={onClose}>OK</button>
    </Sheet>
  );

  return (
    <Sheet title="Book a viewing" onClose={onClose}>
      <form onSubmit={book} className="space-y-4" noValidate>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Property" htmlFor="b-prop">
            <select id="b-prop" className="input" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
              {me.properties.map((p) => <option key={p.id} value={p.id}>{p.address}</option>)}
            </select>
          </Field>
          <Field label="Day" htmlFor="b-day">
            <input id="b-day" type="date" className="input" min={today} max={addDays(today, 365)} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </Field>
        </div>

        <div className="flex bg-white border border-line rounded-full p-1 text-sm font-bold w-fit" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "suggest"} onClick={() => setMode("suggest")} className={`px-3 py-1.5 rounded-full ${mode === "suggest" ? "bg-ink text-white" : "text-muted"}`}>Best times</button>
          <button type="button" role="tab" aria-selected={mode === "manual"} onClick={() => setMode("manual")} className={`px-3 py-1.5 rounded-full ${mode === "manual" ? "bg-ink text-white" : "text-muted"}`}>Pick a time myself</button>
        </div>

        {mode === "suggest" ? (
          <div aria-live="polite">
            {sugs === null ? <p className="text-sm text-muted flex items-center gap-2"><span className="live-dot" />Finding the best times…</p>
              : sugErr ? <ErrorText>{sugErr}</ErrorText>
              : sugs.length === 0 ? <p className="text-sm text-muted bg-white border border-line rounded-xl p-3">No free times that day once working hours and travel are allowed for. Try another day, or pick a time yourself.</p>
              : (
                <div className="grid gap-2" data-testid="suggestions">
                  <p className="text-xs text-muted">Ranked by travel time between viewings and how full each diary is. All times are UK time.</p>
                  {sugs.map((s, i) => (
                    <button type="button" key={s.agentId + s.startsAt} onClick={() => setPick(s)} aria-pressed={pick === s}
                      className={`text-left rounded-xl p-3 border-2 transition ${pick === s ? "border-rust bg-white shadow-sm" : "border-line bg-white/60 hover:bg-white"}`}>
                      <div className="flex justify-between gap-2"><b>{fmtTime(s.startsAt)} with {s.agentName}</b>{i === 0 && <span className="text-[11px] font-extrabold text-teal">BEST</span>}</div>
                      <div className="text-xs text-muted flex items-center gap-1"><Icon name="route" size={13} />{s.reason}</div>
                    </button>
                  ))}
                </div>
              )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Agent" htmlFor="b-agent">
              <select id="b-agent" className="input" value={agentId} disabled={isAgent} onChange={(e) => setAgentId(e.target.value)}>
                {me.agents.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Start time (UK)" htmlFor="b-time" hint={agent ? `Works ${hhmm(agent.work_start * 60)} to ${hhmm(agent.work_end * 60)}` : undefined}>
              <select id="b-time" className="input" value={time} onChange={(e) => setTime(e.target.value)}>
                {times.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Applicant name" htmlFor="b-name"><input id="b-name" className="input" maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Applicant email" htmlFor="b-email"><input id="b-email" type="email" className="input" maxLength={120} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        </div>
        <ErrorText>{err}</ErrorText>
        <button className="btn btn-primary w-full justify-center" disabled={busy || !name.trim() || !email.trim()}>{busy ? "Booking…" : "Book 30 minute viewing"}</button>
      </form>
    </Sheet>
  );
}

export function DetailSheet({ me, v, onClose, onChanged }: { me: Me; v: Viewing; onClose: () => void; onChanged: (msg: string) => void }) {
  const staff = me.user.role !== "landlord";
  const past = +new Date(v.starts_at) <= Date.now();
  const editable = staff && !past && v.status !== "cancelled";
  const [day, setDay] = useState(londonDay(v.starts_at));
  const [agentId, setAgentId] = useState(v.agent_id);
  const agent = me.agents.find((a) => a.id === agentId);
  const times = agent ? timeOptions(agent.work_start, agent.work_end) : [];
  const [time, setTime] = useState(hhmm(londonMinutes(v.starts_at)));
  const [link, setLink] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const today = londonDay(new Date());

  const run = async (fn: () => Promise<unknown>, msg?: string) => {
    setErr(""); setBusy(true);
    try { await fn(); if (msg) onChanged(msg); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Sheet title={v.address} onClose={onClose}>
      <div className="space-y-1">
        <p className="font-bold flex items-center gap-2"><Icon name="clock" size={16} />{fmtFull(v.starts_at)} to {fmtTime(v.ends_at)} <span className="text-muted font-normal">UK time</span></p>
        <p className="text-sm flex items-center gap-2"><Icon name="user" size={16} />Agent: {v.agent_name}</p>
        <p className="text-sm flex items-center gap-2 break-all"><Icon name="mail" size={16} />Applicant: {v.applicant_name}, {v.applicant_email}</p>
        <div className="pt-2"><StatusPill status={v.status} /></div>
      </div>

      {!staff && <p className="mt-4 text-sm text-muted bg-white border border-line rounded-xl p-3">You can see viewings at your properties. To change one, please contact the agency.</p>}
      {staff && past && <p className="mt-4 text-sm text-muted bg-white border border-line rounded-xl p-3">This viewing has started or finished, so it can no longer be changed.</p>}

      {editable && (
        <div className="mt-5 space-y-5">
          <section>
            <h3 className="text-base mb-2">Move</h3>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Day" htmlFor="m-day"><input id="m-day" type="date" className="input" min={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></Field>
              <Field label="Start time (UK)" htmlFor="m-time">
                <select id="m-time" className="input" value={time} onChange={(e) => setTime(e.target.value)}>
                  {!times.includes(time) && <option>{time}</option>}
                  {times.map((t) => <option key={t}>{t}</option>)}
                </select>
              </Field>
              {me.user.role === "admin" && (
                <div className="col-span-2"><Field label="Agent" htmlFor="m-agent">
                  <select id="m-agent" className="input" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                    {me.agents.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name} (works {hhmm(a.work_start * 60)} to {hhmm(a.work_end * 60)})</option>)}
                  </select>
                </Field></div>
              )}
            </div>
            <button className="btn btn-primary mt-3" disabled={busy} onClick={() => run(() => api(`/viewings/${v.id}`, { method: "PATCH", body: { startsAt: toIso(day, time), agentId } }), "Viewing moved.")}>Save new time</button>
          </section>

          <section>
            <h3 className="text-base mb-2">Applicant link</h3>
            {link ? <LinkActions link={link} applicant={v.applicant_name} address={v.address} when={fmtFull(v.starts_at)}
              onNewLink={() => run(async () => setLink((await api<{ link: string }>(`/viewings/${v.id}/link`, { method: "POST", body: {} })).link))} />
              : <button className="btn btn-ghost" disabled={busy} onClick={() => run(async () => setLink((await api<{ link: string }>(`/viewings/${v.id}/link`)).link))}><Icon name="link" size={16} />Show applicant link</button>}
          </section>

          <section>
            {!confirmCancel ? (
              <button className="btn btn-ghost !text-[#9a2f0b]" onClick={() => setConfirmCancel(true)}><Icon name="x" size={16} />Cancel viewing</button>
            ) : (
              <div className="rounded-2xl border border-[#e9b9a3] bg-[#fbe6dc] p-3">
                <p className="text-sm font-semibold">Cancel this viewing? The time becomes free again and the applicant link will show it as cancelled.</p>
                <div className="flex gap-2 mt-2">
                  <button className="btn btn-primary !py-2" disabled={busy} onClick={() => run(() => api(`/viewings/${v.id}`, { method: "PATCH", body: { status: "cancelled" } }), "Viewing cancelled.")}>Yes, cancel it</button>
                  <button className="btn btn-ghost !py-2" onClick={() => setConfirmCancel(false)}>Keep it</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
      <div className="mt-4"><ErrorText>{err}</ErrorText></div>
    </Sheet>
  );
}
