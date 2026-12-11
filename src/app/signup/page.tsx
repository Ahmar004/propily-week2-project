"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/icons";
import { AuthCard, FormError } from "@/components/AuthCard";

export default function Signup() {
  const [f, setF] = useState({ agency: "", name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (Object.values(f).some((v) => !v.trim())) return setErr("Please fill in every field.");
    setBusy(true); setErr("");
    try { await api("/signup", { method: "POST", body: f }); location.href = "/app"; }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <AuthCard title="Create your agency" lead="Free to start. You will be the admin, and you can add your agents and landlords next.">
      <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
        <div><label className="label" htmlFor="agency">Agency name</label><input id="agency" className="input" value={f.agency} onChange={set("agency")} maxLength={80} autoComplete="organization" /></div>
        <div><label className="label" htmlFor="name">Your name</label><input id="name" className="input" value={f.name} onChange={set("name")} maxLength={80} autoComplete="name" /></div>
        <div><label className="label" htmlFor="email">Work email</label><input id="email" type="email" className="input" value={f.email} onChange={set("email")} maxLength={120} autoComplete="username" /></div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" className="input" value={f.password} onChange={set("password")} maxLength={200} autoComplete="new-password" />
          <p className="text-xs text-muted mt-1">At least 10 characters. A short sentence is easy to remember and hard to guess.</p>
        </div>
        <FormError>{err}</FormError>
        <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? "Creating…" : <>Create agency<Icon name="arrowRight" size={16} /></>}</button>
      </form>
      <p className="text-sm text-muted mt-5">Already using Viewly? <Link href="/login" className="font-bold text-rust underline">Sign in</Link></p>
    </AuthCard>
  );
}
