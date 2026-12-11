"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "@/components/icons";
import { AuthCard, FormError } from "@/components/AuthCard";

type Info = { name: string; email: string; agency: string; has_password: boolean };

/** A person added by an admin, or one who forgot their password, sets a password here. The link works once. */
export default function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const headers = { "x-link-token": token };
  const [info, setInfo] = useState<Info | null>(null);
  const [bad, setBad] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Info>("/access", { headers }).then(setInfo).catch((e) => setBad(e.message)); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (pw !== again) return setErr("The two passwords do not match.");
    setBusy(true);
    try { await api("/access", { method: "POST", headers, body: { password: pw } }); location.href = "/app"; }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  if (bad) return (
    <AuthCard title="This link does not work">
      <p className="mt-3" data-testid="access-invalid">{bad}</p>
      <Link href="/login" className="btn btn-ghost w-full justify-center mt-6">Go to sign in</Link>
    </AuthCard>
  );
  if (!info) return <AuthCard title="One moment"><p className="text-muted mt-3">Checking your link…</p></AuthCard>;
  return (
    <AuthCard title={info.has_password ? "Choose a new password" : `Welcome, ${info.name}`} lead={<>Set your password for <b className="text-ink">{info.agency}</b>.</>}>
      <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
        <input type="email" autoComplete="username" value={info.email} readOnly hidden />
        <p className="text-sm">You will sign in as <b>{info.email}</b>.</p>
        <div>
          <label className="label" htmlFor="pw">New password</label>
          <input id="pw" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} maxLength={200} autoComplete="new-password" />
          <p className="text-xs text-muted mt-1">At least 10 characters. A short sentence is easy to remember and hard to guess.</p>
        </div>
        <div><label className="label" htmlFor="pw2">New password again</label><input id="pw2" type="password" className="input" value={again} onChange={(e) => setAgain(e.target.value)} maxLength={200} autoComplete="new-password" /></div>
        <FormError>{err}</FormError>
        <button className="btn btn-primary w-full justify-center" disabled={busy || !pw}>{busy ? "Saving…" : <>Set password and open Viewly<Icon name="arrowRight" size={16} /></>}</button>
      </form>
    </AuthCard>
  );
}
