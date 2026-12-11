"use client";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { CopyButton, ErrorText, Field, Sheet, hhmm, type Me } from "./shared";

type Member = { id: string; name: string; email: string; role: "admin" | "agent" | "landlord"; work_start: number; work_end: number; active: boolean; has_password: boolean; upcoming: number };
const ROLE_HELP = { admin: "Sees and manages everything in the agency.", agent: "Sees and books their own diary.", landlord: "Read only. Sees viewings at their own properties." } as const;
const HOURS = Array.from({ length: 25 }, (_, h) => h);

/** The one time link a person uses to set their password, with ready to send text. */
function AccessLink({ link, name, agency }: { link: string; name: string; agency: string }) {
  const full = location.origin + link;
  const mail = `mailto:?subject=${encodeURIComponent(`Your Viewly account at ${agency}`)}&body=${encodeURIComponent(
    `Hi ${name},\n\nUse this private link to set your Viewly password for ${agency}:\n${full}\n\nThe link works once, for 7 days.`)}`;
  return (
    <div className="rounded-2xl border border-line bg-white p-3">
      <p className="text-xs text-muted mb-2">Send this private link to {name}. It works once, for 7 days, and lets them choose their own password. Keep it private: whoever opens it first can set the password.</p>
      <input readOnly aria-label="Access link" className="input text-xs" value={full} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2 mt-2"><CopyButton text={full} /><a className="btn btn-ghost !py-2 text-sm" href={mail}><Icon name="mail" size={16} />Email it</a></div>
    </div>
  );
}

export function Team({ me, onChanged }: { me: Me; onChanged: () => void }) {
  const [team, setTeam] = useState<Member[] | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [link, setLink] = useState<{ link: string; name: string } | null>(null);
  const load = useCallback(() => api<Member[]>("/team").then(setTeam).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const changed = () => { load(); onChanged(); };

  const active = team?.filter((m) => m.active) ?? [];
  const removed = team?.filter((m) => !m.active) ?? [];
  return (
    <main className="max-w-[1000px] mx-auto px-4 py-6">
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="mr-auto">
          <h1 className="text-2xl">Team</h1>
          <p className="text-muted text-sm">Everyone who can sign in to {me.user.agency}.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add a person</button>
      </div>
      <ErrorText>{err}</ErrorText>
      {!team ? <p className="text-muted">Loading…</p> : (
        <>
          <ul className="grid gap-2" data-testid="team">
            {active.map((m) => <Row key={m.id} m={m} me={me} onOpen={() => setEditing(m)} />)}
          </ul>
          {removed.length > 0 && <>
            <h2 className="text-sm font-extrabold text-muted mt-6 mb-2">Access removed</h2>
            <ul className="grid gap-2 opacity-75">{removed.map((m) => <Row key={m.id} m={m} me={me} onOpen={() => setEditing(m)} />)}</ul>
          </>}
        </>
      )}
      {adding && <AddSheet me={me} onClose={() => setAdding(false)} onAdded={(l) => { setAdding(false); setLink(l); changed(); }} />}
      {editing && <EditSheet m={editing} me={me} onClose={() => setEditing(null)} onLink={(l) => { setEditing(null); setLink({ link: l, name: editing.name }); changed(); }} onSaved={() => { setEditing(null); changed(); }} />}
      {link && (
        <Sheet title="Access link ready" onClose={() => setLink(null)}>
          <AccessLink link={link.link} name={link.name} agency={me.user.agency} />
          <button className="btn btn-ghost w-full justify-center mt-4" onClick={() => setLink(null)}>Done</button>
        </Sheet>
      )}
    </main>
  );
}

function Row({ m, me, onOpen }: { m: Member; me: Me; onOpen: () => void }) {
  return (
    <li>
      <button onClick={onOpen} className="card w-full p-4 flex items-center gap-3 text-left hover:border-rust transition">
        <span className="w-10 h-10 rounded-full bg-white border border-line grid place-items-center shrink-0 font-extrabold text-rust">{m.name.trim()[0]?.toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="font-bold block truncate">{m.name}{m.id === me.user.id && <span className="text-muted font-semibold"> (you)</span>}</span>
          <span className="text-xs text-muted block truncate">{m.email}</span>
        </span>
        <span className="text-right text-xs shrink-0">
          <span className="font-extrabold capitalize block">{m.role}</span>
          {m.role === "agent" && <span className="text-muted block">{hhmm(m.work_start * 60)} to {hhmm(m.work_end * 60)}</span>}
          {!m.active ? <span className="text-[#9a2f0b] font-bold block">Access removed</span> : !m.has_password && <span className="text-[#7a5a0b] font-bold block">Has not set a password yet</span>}
        </span>
      </button>
    </li>
  );
}

function HoursFields({ start, end, setStart, setEnd }: { start: number; end: number; setStart: (n: number) => void; setEnd: (n: number) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Starts work" htmlFor="t-ws"><select id="t-ws" className="input" value={start} onChange={(e) => setStart(+e.target.value)}>{HOURS.slice(0, 24).map((h) => <option key={h} value={h}>{hhmm(h * 60)}</option>)}</select></Field>
      <Field label="Finishes work" htmlFor="t-we"><select id="t-we" className="input" value={end} onChange={(e) => setEnd(+e.target.value)}>{HOURS.slice(1).map((h) => <option key={h} value={h}>{hhmm(h * 60)}</option>)}</select></Field>
    </div>
  );
}

function AddSheet({ me, onClose, onAdded }: { me: Me; onClose: () => void; onAdded: (l: { link: string; name: string }) => void }) {
  const [role, setRole] = useState<Member["role"]>("agent");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [start, setStart] = useState(9);
  const [end, setEnd] = useState(17);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const r = await api<{ link: string }>("/team", { method: "POST", body: { name, email, role, workStart: start, workEnd: end } });
      onAdded({ link: r.link, name: name.trim() });
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Sheet title="Add a person" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <fieldset>
          <legend className="label">Role</legend>
          <div className="grid grid-cols-3 gap-2">
            {(["agent", "landlord", "admin"] as const).map((r) => (
              <label key={r} className={`rounded-xl border px-3 py-2 text-sm font-bold capitalize text-center cursor-pointer ${role === r ? "border-rust bg-white text-rust" : "border-line"}`}>
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />{r}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted mt-1">{ROLE_HELP[role]}</p>
        </fieldset>
        <Field label="Name" htmlFor="t-name"><input id="t-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
        <Field label="Email" htmlFor="t-email"><input id="t-email" type="email" className="input" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></Field>
        {role === "agent" && <HoursFields start={start} end={end} setStart={setStart} setEnd={setEnd} />}
        {role === "landlord" && me.properties.length > 0 && <p className="text-xs text-muted">After adding a landlord, choose them on a new property in Properties.</p>}
        <ErrorText>{err}</ErrorText>
        <button className="btn btn-primary w-full justify-center" disabled={busy || !name.trim() || !email.trim()}>{busy ? "Adding…" : "Add and create access link"}</button>
      </form>
    </Sheet>
  );
}

function EditSheet({ m, me, onClose, onSaved, onLink }: { m: Member; me: Me; onClose: () => void; onSaved: () => void; onLink: (link: string) => void }) {
  const [name, setName] = useState(m.name);
  const [start, setStart] = useState(m.work_start);
  const [end, setEnd] = useState(m.work_end);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const self = m.id === me.user.id;
  const run = async (fn: () => Promise<void>) => { setErr(""); setBusy(true); try { await fn(); } catch (e) { setErr((e as Error).message); setBusy(false); } };
  const save = () => run(async () => { await api(`/team/${m.id}`, { method: "PATCH", body: { name, workStart: start, workEnd: end } }); onSaved(); });
  const setActive = (active: boolean) => run(async () => { await api(`/team/${m.id}`, { method: "PATCH", body: { active } }); onSaved(); });
  const newLink = () => run(async () => onLink((await api<{ link: string }>(`/team/${m.id}/link`, { method: "POST", body: {} })).link));
  return (
    <Sheet title={m.name} onClose={onClose}>
      <p className="text-sm text-muted -mt-2 mb-4"><span className="capitalize font-bold text-ink">{m.role}</span> · {m.email}{m.role === "agent" ? ` · ${m.upcoming} upcoming ${m.upcoming === 1 ? "viewing" : "viewings"}` : ""}</p>
      {m.active ? (
        <div className="space-y-3">
          <Field label="Name" htmlFor="e-name"><input id="e-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          {m.role === "agent" && <HoursFields start={start} end={end} setStart={setStart} setEnd={setEnd} />}
          {m.role === "agent" && <p className="text-xs text-muted">New hours apply to new bookings and suggestions. Viewings already booked stay as they are.</p>}
          <ErrorText>{err}</ErrorText>
          <button className="btn btn-primary w-full justify-center" onClick={save} disabled={busy}>Save changes</button>
          {!self && <>
            <div className="border-t border-line pt-3">
              <p className="text-sm font-bold">{m.has_password ? "Forgotten password?" : "Has not set a password yet"}</p>
              <p className="text-xs text-muted mb-2">A new access link signs {m.name} out everywhere and lets them choose a new password. Older links stop working.</p>
              <button className="btn btn-ghost w-full justify-center" onClick={newLink} disabled={busy}><Icon name="link" size={16} />Create a new access link</button>
            </div>
            <div className="border-t border-line pt-3">
              {!confirmRemove
                ? <button className="btn btn-ghost w-full justify-center !text-[#9a2f0b]" onClick={() => setConfirmRemove(true)} disabled={busy}><Icon name="lock" size={16} />Remove access</button>
                : <div className="rounded-2xl bg-[#fbe6dc] p-3">
                    <p className="text-sm font-semibold text-[#7a2f0b]">{m.name} will be signed out at once and cannot sign in again until you restore access. Their past viewings stay in the calendar.</p>
                    <div className="flex gap-2 mt-2">
                      <button className="btn btn-primary !bg-[#9a2f0b] flex-1 justify-center" onClick={() => setActive(false)} disabled={busy}>Yes, remove access</button>
                      <button className="btn btn-ghost flex-1 justify-center" onClick={() => setConfirmRemove(false)}>Keep</button>
                    </div>
                  </div>}
            </div>
          </>}
          {self && <p className="text-xs text-muted">To change your password, use Account in the top bar.</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">{m.name} cannot sign in. Restoring access lets them sign in again with their old password.</p>
          <ErrorText>{err}</ErrorText>
          <button className="btn btn-primary w-full justify-center" onClick={() => setActive(true)} disabled={busy}>Restore access</button>
        </div>
      )}
    </Sheet>
  );
}
