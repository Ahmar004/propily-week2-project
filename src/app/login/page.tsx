"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/icons";

const DEMO: [string, string][] = [
  ["Admin", "admin@northgate.test"], ["Agent", "agent1@northgate.test"], ["Landlord", "landlord1@northgate.test"],
  ["Admin", "admin@riverside.test"], ["Agent", "agent1@riverside.test"], ["Landlord", "landlord1@riverside.test"],
];

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (new URLSearchParams(location.search).has("expired")) setNote("Your session ended. Please sign in again."); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return setErr("Please enter your email and password.");
    setBusy(true); setErr("");
    try { await api("/login", { method: "POST", body: { email, password } }); location.href = "/app"; }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  const pickDemo = (e: string) => { setEmail(e); setPassword("viewly-demo"); setErr(""); };

  return (
    <main className="min-h-screen grid place-items-center px-4 py-10 relative overflow-hidden">
      <div className="blob" style={{ width: 380, height: 380, background: "#b8c9a8", top: -100, left: -80 }} />
      <div className="blob" style={{ width: 320, height: 320, background: "#f0c48a", bottom: -80, right: -60, animationDelay: "-8s" }} />
      <div className="card relative w-full max-w-md p-6 sm:p-8 shadow-xl">
        <Link href="/" className="h text-lg flex items-center gap-2 w-fit"><span className="inline-grid place-items-center w-8 h-8 rounded-lg bg-rust text-white text-sm">V</span>Viewly</Link>
        <h1 className="text-3xl mt-6">Sign in</h1>
        <p className="text-muted mt-1">Open your agency calendar.</p>
        {note && <p className="mt-4 text-sm font-semibold bg-white border border-line rounded-xl px-3 py-2">{note}</p>}
        <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" maxLength={120} /></div>
          <div><label className="label" htmlFor="password">Password</label><input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={200} /></div>
          {err && <p className="text-sm font-semibold text-[#9a2f0b] bg-[#fbe6dc] rounded-xl px-3 py-2" role="alert">{err}</p>}
          <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? "Signing in…" : <>Sign in<Icon name="arrowRight" size={16} /></>}</button>
        </form>
        <div className="mt-7">
          <p className="label">Try a demo account</p>
          <p className="text-xs text-muted mb-2">Two separate agencies. Every demo password is <b>viewly-demo</b>.</p>
          {["Northgate Lettings", "Riverside Homes"].map((agency, gi) => (
            <div key={agency} className="mb-2">
              <div className="text-xs font-bold text-muted mb-1">{agency}</div>
              <div className="grid grid-cols-3 gap-2">
                {DEMO.slice(gi * 3, gi * 3 + 3).map(([role, e]) => (
                  <button key={e} type="button" onClick={() => pickDemo(e)} className={`text-sm font-semibold rounded-xl px-2 py-2 border transition ${email === e ? "border-rust bg-white text-rust" : "border-line hover:bg-white"}`}>{role}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
