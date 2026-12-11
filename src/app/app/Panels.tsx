"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { fmtDay, fmtTime } from "@/lib/time";
import { ErrorText, Field, type Me } from "./shared";

export function Properties({ me, onAdded, onBook }: { me: Me; onAdded: () => void; onBook: (propertyId: string) => void }) {
  const admin = me.user.role === "admin";
  const [address, setAddress] = useState("");
  const [postcode, setPostcode] = useState("");
  const [landlordId, setLandlordId] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setOk(""); setBusy(true);
    try {
      await api("/properties", { method: "POST", body: { address, postcode, landlordId } });
      setOk(`${address} was added.`); setAddress(""); setPostcode(""); onAdded();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <main className="max-w-[1000px] mx-auto px-4 py-6 grid gap-6 md:grid-cols-[1.4fr_1fr] items-start">
      <section>
        <h1 className="text-2xl mb-1">{me.user.role === "landlord" ? "Your properties" : "Properties"}</h1>
        <p className="text-muted text-sm mb-4">{me.properties.length} {me.properties.length === 1 ? "property" : "properties"}</p>
        <div className="grid gap-2">
          {me.properties.map((p) => (
            <div key={p.id} className="card p-4 flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-white border border-line grid place-items-center shrink-0 text-rust"><Icon name="building" /></span>
              <div className="min-w-0 flex-1">
                <div className="font-bold truncate">{p.address}</div>
                <div className="text-xs text-muted">{p.postcode}{p.landlord_name ? ` · Landlord: ${p.landlord_name}` : ""}</div>
              </div>
              {me.user.role !== "landlord" && <button className="btn btn-ghost !py-1.5 !px-3 text-sm shrink-0" onClick={() => onBook(p.id)}>Book</button>}
            </div>
          ))}
        </div>
      </section>
      {admin && (
        <form onSubmit={add} className="card p-5 space-y-3 md:sticky md:top-20" noValidate>
          <h2 className="text-lg">Add a property</h2>
          <p className="text-xs text-muted">We look up the postcode to place the property on the map, so travel times between viewings are right.</p>
          <Field label="Address" htmlFor="p-addr"><input id="p-addr" className="input" maxLength={120} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="10 Example Road" /></Field>
          <Field label="Postcode" htmlFor="p-pc"><input id="p-pc" className="input uppercase" maxLength={10} value={postcode} onChange={(e) => setPostcode(e.target.value)} placeholder="N1 9GU" /></Field>
          <Field label="Landlord" htmlFor="p-ll">
            <select id="p-ll" className="input" value={landlordId} onChange={(e) => setLandlordId(e.target.value)}>
              <option value="">No landlord account</option>
              {me.landlords.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
          <ErrorText>{err}</ErrorText>
          {ok && <p role="status" className="text-sm font-semibold text-teal">{ok}</p>}
          <button className="btn btn-primary w-full justify-center" disabled={busy || address.trim().length < 3 || !postcode.trim()}><Icon name="plus" size={16} />{busy ? "Checking postcode…" : "Add property"}</button>
        </form>
      )}
    </main>
  );
}

type AuditRow = { id: string; actor: string; action: string; at: string; applicant_name: string | null; address: string | null; agent_name: string | null; old_agent_name: string | null;
  detail: { starts_at?: string; old_starts_at?: string; name?: string; role?: string; work_start?: number; work_end?: number } | null };
const TEAM_ACTIONS = ["agency created", "member added", "joined", "access removed", "access restored", "new access link", "details changed"];
const ACTION_STYLE: Record<string, string> = { created: "bg-teal text-white", moved: "bg-[#6b4fbb] text-white", cancelled: "bg-[#f3dcd0] text-[#7a2f0b]", confirmed: "bg-[#dcebe7] text-[#1f4f4a]", "new link": "bg-white border border-line", "access removed": "bg-[#f3dcd0] text-[#7a2f0b]", joined: "bg-[#dcebe7] text-[#1f4f4a]", "agency created": "bg-teal text-white" };
const when = (iso?: string) => (iso ? `${fmtDay(iso)} ${fmtTime(iso)}` : "");

export function Audit() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const load = () => api<AuditRow[]>("/audit").then((r) => { if (live) { setRows(r); setErr(""); } }).catch((e) => live && setErr(e.message));
    load();
    const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, []);
  return (
    <main className="max-w-[1000px] mx-auto px-4 py-6">
      <h1 className="text-2xl">Audit log</h1>
      <p className="text-muted text-sm mb-4">Every booking, move, confirmation and cancellation in your agency, and every change to the team. The database writes these entries itself and nobody can edit them.</p>
      <ErrorText>{err}</ErrorText>
      {!rows ? <p className="text-muted">Loading…</p> : rows.length === 0 ? <p className="card p-4 text-muted">No changes yet.</p> : (
        <ol className="card divide-y divide-line" data-testid="audit">
          {rows.map((r) => (
            <li key={r.id} className="p-3 sm:p-4 grid sm:grid-cols-[150px_1fr] gap-1 sm:gap-4 text-sm">
              <time className="text-muted" dateTime={r.at}>{when(r.at)}</time>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[11px] font-extrabold uppercase tracking-wide rounded-full px-2 py-0.5 ${ACTION_STYLE[r.action] ?? "bg-white border border-line"}`}>{r.action}</span>
                  <span>by <b>{r.actor}</b></span>
                </div>
                {TEAM_ACTIONS.includes(r.action) ? (
                  <div className="mt-1">{r.detail?.name} <span className="text-muted">(<span className="capitalize">{r.detail?.role}</span>{r.detail?.role === "agent" && r.detail.work_start !== undefined ? `, works ${String(r.detail.work_start).padStart(2, "0")}:00 to ${String(r.detail.work_end).padStart(2, "0")}:00` : ""})</span></div>
                ) : <>
                <div className="mt-1">{r.address ?? "Unknown property"}{r.applicant_name ? `, applicant ${r.applicant_name}` : ""}</div>
                <div className="text-muted text-xs mt-0.5">
                  {r.action === "moved"
                    ? `From ${when(r.detail?.old_starts_at)}${r.old_agent_name && r.old_agent_name !== r.agent_name ? ` (${r.old_agent_name})` : ""} to ${when(r.detail?.starts_at)}${r.agent_name ? ` (${r.agent_name})` : ""}`
                    : `${when(r.detail?.starts_at)}${r.agent_name ? ` with ${r.agent_name}` : ""}`}
                </div>
                </>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
