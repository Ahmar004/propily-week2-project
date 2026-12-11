"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/icons";
import { AuthCard, FormError } from "@/components/AuthCard";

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
    <AuthCard title="Sign in" lead="Open your agency calendar.">
      {note && <p className="mt-4 text-sm font-semibold bg-white border border-line rounded-xl px-3 py-2">{note}</p>}
      <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
        <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" maxLength={120} /></div>
        <div><label className="label" htmlFor="password">Password</label><input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={200} /></div>
        <FormError>{err}</FormError>
        <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? "Signing in…" : <>Sign in<Icon name="arrowRight" size={16} /></>}</button>
      </form>
      <p className="text-sm text-muted mt-4">Forgot your password? Ask your agency admin for a new access link.</p>
      <p className="text-sm text-muted mt-1">New to Viewly? <Link href="/signup" className="font-bold text-rust underline">Create your agency</Link></p>
      <details className="mt-6 rounded-2xl border border-line bg-white/60 p-3" open>
        <summary className="label !mb-0 cursor-pointer">Try the demo</summary>
        <p className="text-xs text-muted my-2">Two separate sample agencies, shared by everyone trying Viewly. Every demo password is <b>viewly-demo</b>.</p>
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
      </details>
    </AuthCard>
  );
}
