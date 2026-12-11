"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: 0.15 });
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

const FEATURES = [
  ["Zero double bookings", "The database itself refuses overlapping viewings. Twenty clicks on one slot, exactly one wins.", "#9a3d10"],
  ["Agencies fully separated", "Row Level Security in Postgres. Agency A cannot see Agency B, even by typing an ID.", "#1f6f68"],
  ["Live calendar", "Day and week views that update on every open screen, no refresh needed.", "#6b4fbb"],
  ["Smart suggestions", "Pick a property and a day. Get the best three agent and time options, travel gaps included.", "#9a3d10"],
  ["Magic links for applicants", "No passwords. A signed link that confirms, reschedules or cancels one viewing, then expires.", "#1f6f68"],
  ["Full audit log", "Every create, move and cancel is recorded by the database: who, what and when.", "#6b4fbb"],
];

export default function Landing() {
  useReveal();
  const [scroll, setScroll] = useState(0);
  const hero = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setScroll(window.scrollY)); };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const progress = typeof document !== "undefined" ? scroll / Math.max(1, document.body.scrollHeight - innerHeight) : 0;

  return (
    <div className="relative overflow-x-hidden">
      <div className="fixed top-0 left-0 h-1 bg-rust z-50 origin-left" style={{ width: "100%", transform: `scaleX(${progress})` }} />
      <div className="blob" style={{ width: 420, height: 420, background: "#b8c9a8", top: -80, left: -60 }} />
      <div className="blob" style={{ width: 380, height: 380, background: "#e2b9c9", top: "55%", left: "20%", animationDelay: "-6s" }} />
      <div className="blob" style={{ width: 340, height: 340, background: "#f0c48a", top: "20%", right: -80, animationDelay: "-12s" }} />

      <nav className={`fixed top-3 left-1/2 -translate-x-1/2 z-40 w-[min(1100px,calc(100%-24px))] card px-4 py-2.5 flex items-center justify-between transition-shadow ${scroll > 10 ? "shadow-lg" : ""}`} style={{ borderRadius: 999 }}>
        <Link href="/" className="h text-lg flex items-center gap-2"><span className="inline-grid place-items-center w-7 h-7 rounded-lg bg-rust text-white text-sm">V</span>Viewly</Link>
        <div className="hidden sm:flex gap-5 text-sm font-semibold text-muted">
          <a href="#features" className="hover:text-ink">Features</a><a href="#how" className="hover:text-ink">How it works</a><a href="#safe" className="hover:text-ink">Safety</a>
        </div>
        <Link href="/login" className="btn btn-primary !py-1.5 !px-4 text-sm">Sign in</Link>
      </nav>

      <header className="relative z-10 max-w-[1100px] mx-auto px-5 pt-32 sm:pt-40 pb-16 grid lg:grid-cols-2 gap-10 items-center">
        <div>
          <p className="eyebrow reveal">[ The viewing scheduler ]</p>
          <h1 className="reveal text-4xl sm:text-6xl leading-[1.05] mt-3" style={{ ["--d" as string]: "80ms" }}>Book property viewings without the double bookings.</h1>
          <p className="reveal mt-5 text-lg text-muted max-w-lg" style={{ ["--d" as string]: "160ms" }}>
            Phones, WhatsApp and spreadsheets send two agents to the same flat. Viewly gives every agency one live calendar, smart slots and safe applicant links.
          </p>
          <div className="reveal mt-7 flex flex-wrap gap-3" style={{ ["--d" as string]: "240ms" }}>
            <Link href="/login" className="btn btn-primary">Open the calendar <span className="inline-grid place-items-center w-6 h-6 rounded-full bg-white text-rust">→</span></Link>
            <a href="#how" className="btn btn-ghost">See how it works</a>
          </div>
        </div>
        <div ref={hero} className="reveal" style={{ ["--d" as string]: "200ms", transform: `translateY(${scroll * -0.08}px)` }}>
          <div className="card p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4"><span className="h text-sm">Tuesday · Northgate Lettings</span><span className="flex items-center gap-2 text-xs font-bold text-teal"><span className="live-dot" />LIVE</span></div>
            {[["NOAH", "10:00 · 12 Marylebone High St", "#1f6f68", 62], ["NINA", "10:45 · 4 Camden Mews", "#6b4fbb", 78], ["NOAH", "11:30 · 88 Islington Green", "#9a3d10", 54]].map(([who, what, c, w], i) => (
              <div key={i} className="py-3 border-t border-dashed border-line first:border-0">
                <div className="text-xs font-extrabold tracking-wider text-muted">{who}</div>
                <div className="mt-1.5 flex items-center gap-3">
                  <div className="h-3 rounded-full" style={{ width: `${w}%`, background: c as string, opacity: 0.25, animation: `lane 1.2s ${i * 0.2}s both cubic-bezier(.2,.7,.2,1)` }} />
                  <div className="w-9 h-9 rounded-full grid place-items-center text-white text-xs font-bold shrink-0" style={{ background: c as string, animation: `pop .6s ${0.5 + i * 0.2}s both` }}>✓</div>
                </div>
                <div className="text-sm mt-1">{what}</div>
              </div>
            ))}
            <div className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold" style={{ background: "#f8e2d6", color: "#7a2f0b", animation: "pop .6s 1.3s both" }}>Slot taken: Noah is already booked at 10:00.</div>
          </div>
        </div>
      </header>

      <section id="features" className="relative z-10 max-w-[1100px] mx-auto px-5 py-16">
        <p className="eyebrow reveal">[ What you get ]</p>
        <h2 className="reveal text-3xl sm:text-4xl mt-2 max-w-xl">Everything an agency needs to stop the chaos.</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-8">
          {FEATURES.map(([t, d, c], i) => (
            <div key={t} className="reveal card p-6 hover:-translate-y-1 transition-transform duration-300" style={{ ["--d" as string]: `${i * 70}ms` }}>
              <div className="w-10 h-10 rounded-xl mb-4 grid place-items-center text-white font-bold" style={{ background: c }}>{i + 1}</div>
              <h3 className="text-lg">{t}</h3>
              <p className="text-muted mt-1.5">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="how" className="relative z-10 max-w-[1100px] mx-auto px-5 py-16">
        <p className="eyebrow reveal">[ How it works ]</p>
        <h2 className="reveal text-3xl sm:text-4xl mt-2">Three steps, about ten seconds.</h2>
        <div className="mt-8 grid md:grid-cols-3 gap-4">
          {[["Pick a property and a day", "Viewly checks every agent's working hours and existing viewings."], ["Choose one of three suggestions", "Ranked by travel time between properties and a tidy diary."], ["The applicant gets a magic link", "They confirm, reschedule or cancel. Your calendar updates live."]].map(([t, d], i) => (
            <div key={t} className="reveal relative card p-6" style={{ ["--d" as string]: `${i * 120}ms` }}>
              <div className="h text-5xl text-rust/25">0{i + 1}</div>
              <h3 className="text-lg mt-2">{t}</h3><p className="text-muted mt-1">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="safe" className="relative z-10 max-w-[1100px] mx-auto px-5 py-16">
        <div className="reveal rounded-[28px] p-8 sm:p-12 text-white" style={{ background: "#173f3b" }}>
          <p className="eyebrow !text-[#f0c48a]">[ Built to be attacked ]</p>
          <h2 className="text-3xl sm:text-4xl mt-2 max-w-2xl">Safety lives in the database, not just the screen.</h2>
          <div className="grid sm:grid-cols-2 gap-x-8 gap-y-4 mt-8 text-[#e8efe9]">
            {[["The data peek", "Foreign IDs return nothing: Row Level Security filters every query."], ["The double click", "A Postgres exclusion constraint rejects overlapping viewings."], ["The clock change", "Times stored in UTC, shown in Europe/London. 10:00 stays 10:00."], ["The stolen link", "Signed, single-viewing, expiring tokens. Edit one byte and it fails."]].map(([t, d]) => (
              <div key={t}><div className="h text-white">{t}</div><div className="text-sm mt-1 opacity-90">{d}</div></div>
            ))}
          </div>
          <Link href="/login" className="btn mt-10 bg-[#f0c48a] text-[#3b2208] hover:bg-white">Try the demo</Link>
        </div>
      </section>

      <footer className="relative z-10 text-center text-sm text-muted py-10">Viewly · Synthetic demo data only · Built for the Propily Build Week</footer>
    </div>
  );
}
