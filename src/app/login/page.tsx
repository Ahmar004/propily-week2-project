"use client";
import Link from "next/link";
import { useState } from "react";

const DEMO = [
  ["Admin · Northgate", "admin@northgate.test"], ["Agent · Northgate", "agent1@northgate.test"], ["Landlord · Northgate", "landlord@northgate.test"],
  ["Admin · Riverside", "admin@riverside.test"], ["Agent · Riverside", "agent1@riverside.test"], ["Landlord · Riverside", "landlord@riverside.test"],
];

export default function Login() {
  const [email, setEmail] = useState("admin@northgate.test");
  const [password, setPassword] = useState("viewly-demo");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    if (r.ok) location.href = "/app"; else { setErr((await r.json()).error ?? "Sign in failed."); setBusy(false); }
  }
  return (
    <main className="min-h-screen grid place-items-center px-4 py-10">
      <div className="card w-full max-w-md p-7 shadow-xl">
        <Link href="/" className="h text-lg flex items-center gap-2"><span className="inline-grid place-items-center w-7 h-7 rounded-lg bg-rust text-white text-sm">V</span>Viewly</Link>
        <h1 className="text-3xl mt-5">Sign in</h1>
        <p className="text-muted mt-1">Demo password for everyone: <b>viewly-demo</b></p>
        <form onSubmit={submit} className="mt-5 space-y-3">
          <div><label className="label" htmlFor="e">Email</label><input id="e" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
          <div><label className="label" htmlFor="p">Password</label><input id="p" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></div>
          {err && <p className="text-sm font-semibold text-rust" role="alert">{err}</p>}
          <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="label mt-6">Quick demo logins</p>
        <div className="grid grid-cols-2 gap-2">
          {DEMO.map(([l, e]) => (
            <button key={e} onClick={() => setEmail(e)} className={`text-left text-sm rounded-xl px-3 py-2 border ${email === e ? "border-rust bg-white" : "border-line"}`}>{l}</button>
          ))}
        </div>
      </div>
    </main>
  );
}
