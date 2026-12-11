"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/* ---------- motion engine ----------
   One passive scroll listener + rAF. Every [data-p] element gets --p (0..1):
   data-p="pin"  -> progress while a tall section's sticky stage is pinned
   data-p="view" -> progress from entering the viewport bottom to leaving the top
   Components that need discrete states listen to the "p" event on their node. */
function useScrollEngine() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-p]"));
    const tracks = Array.from(document.querySelectorAll<HTMLElement>("[data-track]"));
    const size = () => tracks.forEach((t) => {
      const row = t.querySelector<HTMLElement>(".hscroll-row");
      if (!row) return;
      const travel = Math.max(0, row.scrollWidth - innerWidth);
      t.style.setProperty("--travel", `${travel}px`);
      t.style.height = innerWidth >= 768 && !matchMedia("(prefers-reduced-motion: reduce)").matches ? `calc(100svh + ${travel}px + 25svh)` : "";
    });
    let raf = 0;
    const tick = () => {
      raf = 0;
      const vh = innerHeight;
      for (const el of els) {
        const r = el.getBoundingClientRect();
        const raw = el.dataset.p === "pin" ? -r.top / Math.max(1, r.height - vh) : (vh - r.top) / (r.height + vh);
        const p = Math.min(1, Math.max(0, raw));
        el.style.setProperty("--p", p.toFixed(4));
        el.dispatchEvent(new CustomEvent("p", { detail: p }));
      }
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    const onResize = () => { size(); on(); };
    size(); tick();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", onResize);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", onResize); cancelAnimationFrame(raf); };
  }, []);
}

function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15, rootMargin: "0px 0px -8% 0px" });
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function useProgress<T extends HTMLElement>(map: (p: number) => number) {
  const ref = useRef<T>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = (e: Event) => setV(map((e as CustomEvent<number>).detail));
    el.addEventListener("p", h);
    return () => el.removeEventListener("p", h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [ref, v] as const;
}

function CountUp({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now(), dur = 1400;
      const step = (t: number) => { const k = Math.min(1, (t - t0) / dur); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return <span ref={ref}>{n}{suffix}</span>;
}

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as CSSProperties;
const Tag = ({ children, className = "" }: { children: ReactNode; className?: string }) => <span className={`eyebrow ${className}`}>{children}</span>;

/* ---------- sections ---------- */
function Hero() {
  const [cycle, setCycle] = useState(0);
  useEffect(() => { const t = setInterval(() => setCycle((c) => c + 1), 4500); return () => clearInterval(t); }, []);
  const card = useRef<HTMLDivElement>(null);
  const tilt = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !card.current) return;
    const r = card.current.getBoundingClientRect();
    card.current.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 8}deg`);
    card.current.style.setProperty("--rx", `${((e.clientY - r.top) / r.height - 0.5) * -8}deg`);
  };
  const reset = () => { card.current?.style.setProperty("--rx", "0deg"); card.current?.style.setProperty("--ry", "0deg"); };
  const words = "Book property viewings without the double bookings.".split(" ");
  const lanes: [string, string, string, number][] = [["NOAH", "10:00 · 12 Marylebone High St", "#1f6f68", 62], ["NINA", "10:45 · 4 Camden Mews", "#6b4fbb", 78], ["NOAH", "11:30 · 88 Islington Green", "#9a3d10", 54]];
  return (
    <header className="relative z-10 max-w-[1100px] mx-auto px-5 pt-32 sm:pt-40 pb-20 grid lg:grid-cols-[1.1fr_1fr] gap-12 items-center">
      <div>
        <div className="reveal"><Tag>The viewing scheduler</Tag></div>
        <h1 className="text-[2.6rem] sm:text-6xl leading-[1.04] mt-4" aria-label={words.join(" ")}>
          {words.map((w, i) => <span key={i} aria-hidden className="word mr-[.25em]" style={{ ["--i" as string]: i } as CSSProperties}>{w}</span>)}
        </h1>
        <p className="reveal mt-6 text-lg text-muted max-w-lg" style={d(450)}>
          Phones, WhatsApp and spreadsheets send two agents to the same flat. Viewly gives every agency one live calendar, smart slots and safe applicant links.
        </p>
        <div className="reveal mt-8 flex flex-wrap gap-3" style={d(550)}>
          <Link href="/login" className="btn btn-primary">Open the calendar <span className="arrow inline-grid place-items-center w-6 h-6 rounded-full bg-white text-rust">→</span></Link>
          <a href="#how" className="btn btn-ghost">See how it works</a>
        </div>
      </div>
      <div className="reveal" style={d(300)} onPointerMove={tilt} onPointerLeave={reset}>
        <div ref={card} className="tilt card p-6 shadow-xl relative">
          <div className="flex items-center justify-between mb-4"><span className="h text-sm">Tuesday · Northgate Lettings</span><span className="flex items-center gap-2 text-xs font-bold text-teal"><span className="live-dot" />LIVE</span></div>
          {lanes.map(([who, what, c, w], i) => (
            <div key={i} className="py-3 border-t border-dashed border-line first:border-0">
              <div className="text-xs font-extrabold tracking-wider text-muted">{who}</div>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-3 rounded-full" style={{ width: `${w}%`, background: c, opacity: 0.25, transformOrigin: "left", animation: `grow-x 1.1s ${0.4 + i * 0.18}s both cubic-bezier(.22,1,.36,1)` }} />
                <div className="w-9 h-9 rounded-full grid place-items-center text-white text-xs font-bold shrink-0" style={{ background: c, animation: `pop .6s ${0.9 + i * 0.18}s both` }}>✓</div>
              </div>
              <div className="text-sm mt-1">{what}</div>
            </div>
          ))}
          <div key={cycle} className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-2" style={{ background: cycle % 2 ? "#dcebe7" : "#f8e2d6", color: cycle % 2 ? "#1f5a54" : "#7a2f0b", animation: "blink-in 4.5s both" }}>
            {cycle % 2 ? "✓ Applicant confirmed 10:45 by magic link" : "✕ Slot taken: Noah is already booked at 10:00"}
          </div>
          <div className="float absolute -top-5 -right-3 card px-3 py-2 text-xs font-bold shadow-lg hidden sm:block" style={{ borderRadius: 14 }}>12 min travel gap ✓</div>
        </div>
      </div>
    </header>
  );
}

function Band() {
  const words = ["VIEWINGS", "NO CLASHES", "LIVE", "SAFE LINKS", "AUDITED"];
  const row = (cls: string) => (
    <div className={`band-row ${cls}`}>{[...words, ...words, ...words].map((w, i) => <span key={i} className="flex items-center gap-10"><span className="band-word">{w}</span><span className="band-dot" /></span>)}</div>
  );
  return <section data-p="view" aria-hidden className="band relative z-10 py-6 space-y-2">{row("band-l")}{row("band-r")}</section>;
}

const FEATURES: { t: string; d: string; c: string; art: ReactNode }[] = [
  { t: "Zero double bookings", d: "The database itself refuses overlapping viewings. Twenty clicks on one slot, exactly one wins.", c: "#9a3d10",
    art: <div className="space-y-2"><div className="rounded-lg bg-teal/80 text-white text-xs font-bold px-3 py-2 w-3/4">10:00 Noah · booked</div><div className="rounded-lg border-2 border-dashed border-rust text-rust text-xs font-bold px-3 py-2 w-3/4 ml-6 flex justify-between">10:00 Noah <span>✕ refused</span></div><div className="rounded-lg border-2 border-dashed border-rust/50 text-rust/60 text-xs font-bold px-3 py-2 w-3/4 ml-3">10:00 Noah ✕</div></div> },
  { t: "Agencies fully separated", d: "Postgres Row Level Security on every table. Agency A cannot see Agency B, even by typing an ID.", c: "#1f6f68",
    art: <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center"><div className="space-y-1.5">{[1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-teal/30" />)}<div className="text-[10px] font-bold text-teal">NORTHGATE</div></div><div className="w-9 h-9 rounded-full bg-ink text-white grid place-items-center">🔒</div><div className="space-y-1.5">{[1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-[#6b4fbb]/30" />)}<div className="text-[10px] font-bold text-[#6b4fbb]">RIVERSIDE</div></div></div> },
  { t: "Live on every screen", d: "Open the calendar in two windows. A change in one shows in the other without a refresh.", c: "#6b4fbb",
    art: <div className="grid grid-cols-2 gap-3">{[0, 1].map((i) => <div key={i} className="rounded-lg bg-white border border-line p-2"><div className="flex gap-1 mb-2">{[0, 1, 2].map((k) => <span key={k} className="w-1.5 h-1.5 rounded-full bg-line" />)}</div><div className="h-6 rounded bg-[#6b4fbb]/70 live-sync" style={{ animation: `pulse-ring 1.6s ${i * 0.3}s infinite` }} /><div className="h-2 rounded bg-line mt-2 w-2/3" /></div>)}</div> },
  { t: "Smart suggestions", d: "Pick a property and a day. Get the best three agent and time options, travel gaps included.", c: "#9a3d10",
    art: <div className="space-y-2">{[["10:45 · Nina", "BEST"], ["11:30 · Noah", ""], ["14:00 · Nina", ""]].map(([a, b], i) => <div key={a} className={`rounded-lg px-3 py-2 text-xs font-bold flex justify-between ${i === 0 ? "bg-white border-2 border-rust" : "bg-white/70 border border-line"}`}>{a}<span className="text-teal">{b}</span></div>)}</div> },
  { t: "Magic links", d: "No passwords. A signed link that confirms, reschedules or cancels one viewing, then expires.", c: "#1f6f68",
    art: <div className="flex flex-col items-center gap-2"><div className="rounded-full bg-white border border-line px-4 py-2 text-xs font-bold">viewly.app/v/eyJ2aWQ…</div><div className="flex gap-2"><span className="rounded-full bg-teal text-white text-xs font-bold px-3 py-1">Confirm</span><span className="rounded-full bg-white border border-line text-xs font-bold px-3 py-1">Move</span><span className="rounded-full bg-white border border-line text-rust text-xs font-bold px-3 py-1">Cancel</span></div></div> },
  { t: "Full audit log", d: "Every create, move and cancel is written by the database itself: who, what and when.", c: "#6b4fbb",
    art: <div className="space-y-1.5 text-[11px] font-semibold">{["09:02 created by Nadia", "09:14 moved 10:00 → 10:45", "09:20 confirmed by applicant"].map((l) => <div key={l} className="rounded bg-white border border-line px-2 py-1.5">{l}</div>)}</div> },
  { t: "Made for the phone", d: "Agents check their diary between viewings. Big targets, bottom sheets, clear messages.", c: "#9a3d10",
    art: <div className="mx-auto w-24 h-36 rounded-[18px] border-[3px] border-ink bg-white p-2 space-y-1.5"><div className="h-2 w-8 rounded bg-line mx-auto" /><div className="h-6 rounded bg-teal/70" /><div className="h-6 rounded bg-[#6b4fbb]/60" /><div className="h-6 rounded bg-rust/60" /></div> },
];

function FeatureTrack() {
  return (
    <section id="features" data-p="pin" data-track className="hscroll relative z-10">
      <div className="hscroll-stage">
        <div className="max-w-[1100px] w-full mx-auto px-5 mb-8 flex flex-wrap items-end justify-between gap-4">
          <div><Tag>{FEATURES.length} features</Tag><h2 className="text-3xl sm:text-5xl mt-3 max-w-xl">Everything an agency needs to stop the chaos.</h2></div>
          <p className="text-muted text-sm hidden md:block">Keep scrolling →</p>
        </div>
        <ul className="hscroll-row">
          {FEATURES.map((f, i) => (
            <li key={f.t} className="hcard card p-6 shadow-sm">
              <div className="art rounded-2xl p-5 mb-5 min-h-[170px] grid items-center" style={{ background: `${f.c}14` }}>{f.art}</div>
              <div className="flex items-center gap-3"><span className="h text-sm w-8 h-8 rounded-full grid place-items-center text-white shrink-0" style={{ background: f.c }}>{String(i + 1).padStart(2, "0")}</span><h3 className="text-xl">{f.t}</h3></div>
              <p className="text-muted mt-2">{f.d}</p>
            </li>
          ))}
        </ul>
        <div className="hprogress"><span /></div>
      </div>
    </section>
  );
}

const STEPS = [
  ["Pick a property and a day", "Viewly reads every agent's working hours and existing viewings for that day."],
  ["Choose one of three suggestions", "Ranked by travel time between properties and how tidy each diary stays."],
  ["The applicant gets a magic link", "They confirm, reschedule or cancel. Every open calendar updates live."],
];

function Steps() {
  const [ref, step] = useProgress<HTMLElement>((p) => Math.min(2, Math.floor(p * 3)));
  return (
    <section id="how" ref={ref} data-p="pin" className="steps relative z-10">
      <div className="steps-stage">
        <div className="max-w-[1100px] w-full mx-auto px-5 grid md:grid-cols-2 gap-10 items-center">
          <div>
            <Tag>How it works</Tag>
            <h2 className="text-3xl sm:text-5xl mt-3">Three steps, about ten seconds.</h2>
            <ol className="relative mt-8 pl-6 space-y-6">
              <div className="step-bar"><span /></div>
              {STEPS.map(([t, dd], i) => (
                <li key={t} className={`step-item ${step >= i ? "on" : ""}`}>
                  <div className="h text-rust text-sm">0{i + 1}</div>
                  <h3 className="text-xl">{t}</h3>
                  <p className="text-muted">{dd}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="relative h-[340px] sm:h-[380px]">
            <div className={`scene ${step === 0 ? "on" : ""}`}>
              <div className="card p-6 shadow-xl h-full">
                <div className="label">Property</div>
                <div className="pop input font-semibold">12 Marylebone High St</div>
                <div className="label mt-4">Day</div>
                <div className="grid grid-cols-7 gap-1.5">{"MTWTFSS".split("").map((x, i) => <div key={i} className="pop text-center rounded-lg py-2 text-sm font-bold" style={{ ["--i" as string]: i, background: i === 1 ? "var(--rust)" : "#fff", color: i === 1 ? "#fff" : undefined, border: "1px solid var(--line)" } as CSSProperties}>{x}</div>)}</div>
                <div className="pop mt-5 text-sm text-muted flex items-center gap-2" style={{ ["--i" as string]: 3 } as CSSProperties}><span className="live-dot" />Checking 4 agents, 9:00 to 17:00…</div>
              </div>
            </div>
            <div className={`scene ${step === 1 ? "on" : ""}`}>
              <div className="card p-6 shadow-xl h-full space-y-3">
                <div className="label">Best options for Tue</div>
                {[["10:45 · Nina Agent", "Free day so far", true], ["11:30 · Noah Agent", "10 min travel from previous viewing", false], ["14:00 · Nina Agent", "Free afternoon", false]].map(([a, b, best], i) => (
                  <div key={a as string} className="pop rounded-xl p-3 border-2 bg-white" style={{ ["--i" as string]: i, borderColor: best ? "var(--rust)" : "var(--line)" } as CSSProperties}>
                    <div className="flex justify-between"><b>{a}</b>{best && <span className="text-xs font-bold text-teal">BEST</span>}</div><div className="text-xs text-muted">{b}</div>
                  </div>
                ))}
                <div className="pop btn btn-primary w-full justify-center" style={{ ["--i" as string]: 3 } as CSSProperties}>Book 30 min viewing</div>
              </div>
            </div>
            <div className={`scene ${step === 2 ? "on" : ""}`}>
              <div className="h-full grid place-items-center">
                <div className="pop w-[230px] rounded-[34px] border-[6px] border-ink bg-card p-4 shadow-2xl">
                  <div className="h-1.5 w-14 rounded bg-ink/20 mx-auto mb-4" />
                  <div className="text-[10px] font-extrabold tracking-wider text-rust">YOUR VIEWING</div>
                  <div className="h text-lg leading-tight mt-1">12 Marylebone High St</div>
                  <div className="text-xs mt-1 font-bold">Tue 10:45 (UK time)</div>
                  <div className="pop mt-4 rounded-full bg-teal text-white text-center text-sm font-bold py-2" style={{ ["--i" as string]: 1 } as CSSProperties}>✓ Confirmed</div>
                  <div className="pop mt-2 rounded-full border border-line text-center text-sm font-bold py-2" style={{ ["--i" as string]: 2 } as CSSProperties}>Reschedule</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const PINS = [{ x: 70, y: 210, t: "10:00", a: "Marylebone" }, { x: 330, y: 70, t: "10:45", a: "Camden" }, { x: 610, y: 180, t: "11:30", a: "Islington" }];
function RouteSection() {
  const path = useRef<SVGPathElement>(null);
  const [ref, reached] = useProgress<HTMLElement>((p) => (p < 0.2 ? 0 : p < 0.3 ? 1 : p < 0.4 ? 2 : 3));
  useEffect(() => { const l = path.current?.getTotalLength() ?? 1000; path.current?.style.setProperty("--len", String(Math.ceil(l))); }, []);
  return (
    <section ref={ref} data-p="view" className="relative z-10 max-w-[1100px] mx-auto px-5 py-24 grid md:grid-cols-[1fr_1.4fr] gap-10 items-center">
      <div>
        <div className="reveal"><Tag>Travel-aware</Tag></div>
        <h2 className="reveal text-3xl sm:text-5xl mt-3" style={d(80)}>A diary that knows London has traffic.</h2>
        <p className="reveal text-muted mt-4 max-w-md" style={d(160)}>Every suggestion leaves room to get from one property to the next, based on how far apart they are. No more sprinting across town between back-to-back viewings.</p>
      </div>
      <div className="reveal card p-4 sm:p-6" style={d(120)}>
        <svg viewBox="0 0 680 280" className="w-full h-auto" role="img" aria-label="An agent's route between three viewings with travel gaps">
          <defs><pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#eadcbc" strokeWidth="1" /></pattern></defs>
          <rect width="680" height="280" rx="16" fill="url(#grid)" />
          <path ref={path} className="route-path" d="M70 210 C 150 210, 200 70, 330 70 S 520 190, 610 180" fill="none" stroke="#9a3d10" strokeWidth="4" strokeLinecap="round" strokeDasharray="1000" />
          {PINS.map((p, i) => (
            <g key={p.a} className={`pin ${reached > i ? "on" : ""}`}>
              <circle cx={p.x} cy={p.y} r="16" fill={["#1f6f68", "#6b4fbb", "#9a3d10"][i]} />
              <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">{i + 1}</text>
              <text x={p.x} y={p.y + (i === 1 ? -26 : 38)} textAnchor="middle" fontSize="14" fontWeight="800" fill="#1f2328">{p.t} · {p.a}</text>
            </g>
          ))}
        </svg>
        <div className="flex flex-wrap gap-2 mt-3 text-xs font-bold">
          <span className={`chip-on rounded-full bg-white border border-line px-3 py-1.5 ${reached >= 2 ? "on" : ""}`}>15 min gap ✓</span>
          <span className={`chip-on rounded-full bg-white border border-line px-3 py-1.5 ${reached >= 3 ? "on" : ""}`}>15 min gap ✓</span>
          <span className={`chip-on rounded-full bg-teal text-white px-3 py-1.5 ${reached >= 3 ? "on" : ""}`}>Route fits the day</span>
        </div>
      </div>
    </section>
  );
}

function Safety() {
  return (
    <section id="safe" className="relative z-10 max-w-[1100px] mx-auto px-5 py-16">
      <div data-p="view" className="zoom-in p-8 sm:p-12 text-white" style={{ background: "#173f3b" }}>
        <Tag className="!bg-white/10 !border-white/20 !text-[#f0c48a]">Built to be attacked</Tag>
        <h2 className="text-3xl sm:text-5xl mt-4 max-w-2xl">Safety lives in the database, not just the screen.</h2>
        <div className="grid grid-cols-3 gap-4 mt-10 border-y border-white/15 py-8">
          <div><div className="h text-4xl sm:text-6xl text-[#f0c48a]"><CountUp to={20} /></div><div className="text-sm opacity-80 mt-1">simultaneous bookings tested on one slot</div></div>
          <div><div className="h text-4xl sm:text-6xl text-[#f0c48a]"><CountUp to={1} /></div><div className="text-sm opacity-80 mt-1">wins. The other 19 are refused</div></div>
          <div><div className="h text-4xl sm:text-6xl text-[#f0c48a]"><CountUp to={0} /></div><div className="text-sm opacity-80 mt-1">rows visible across agencies</div></div>
        </div>
        <div className="grid sm:grid-cols-2 gap-x-10 gap-y-6 mt-8 text-[#e8efe9]">
          {[["The data peek", "Foreign IDs return nothing: Row Level Security filters every query."], ["The double click", "A Postgres exclusion constraint rejects overlapping viewings."], ["The clock change", "Times stored in UTC, shown in Europe/London. 10:00 stays 10:00."], ["The stolen link", "Signed, single-viewing, expiring tokens. Edit one byte and it fails."]].map(([t, dd], i) => (
            <div key={t} className="reveal flex gap-3" style={d(i * 90)}><span className="mt-1 w-6 h-6 rounded-full bg-[#f0c48a] text-[#3b2208] grid place-items-center text-xs font-extrabold shrink-0">✓</span><div><div className="h text-white">{t}</div><div className="text-sm mt-1 opacity-90">{dd}</div></div></div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section data-p="view" className="relative z-10 py-28 text-center overflow-hidden px-5">
      <h2 className="zoom-out text-5xl sm:text-8xl leading-none">Book it once.</h2>
      <p className="reveal text-muted text-lg mt-6">One calendar per agency. One winner per slot. Zero awkward doorstep meetings.</p>
      <div className="reveal mt-8" style={d(120)}><Link href="/login" className="btn btn-primary text-lg !px-6 !py-3">Try the demo <span className="arrow">→</span></Link></div>
    </section>
  );
}

export default function Landing() {
  useScrollEngine();
  useReveal();
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState("");
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const on = () => { if (raf) return; raf = requestAnimationFrame(() => {
      raf = 0; setScrolled(scrollY > 10);
      bar.current?.style.setProperty("transform", `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`);
    }); };
    addEventListener("scroll", on, { passive: true });
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: "-45% 0px -50% 0px" });
    ["features", "how", "safe"].forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => { removeEventListener("scroll", on); io.disconnect(); };
  }, []);

  return (
    <div className="relative">
      <div ref={bar} className="fixed top-0 left-0 right-0 h-1 bg-rust z-50 origin-left" style={{ transform: "scaleX(0)" }} />
      <div className="blob" style={{ width: 420, height: 420, background: "#b8c9a8", top: -80, left: -60 }} />
      <div className="blob" style={{ width: 380, height: 380, background: "#e2b9c9", top: "55%", left: "20%", animationDelay: "-6s" }} />
      <div className="blob" style={{ width: 340, height: 340, background: "#f0c48a", top: "20%", right: -80, animationDelay: "-12s" }} />

      <nav className={`fixed left-1/2 -translate-x-1/2 z-40 card flex items-center justify-between transition-all duration-300 ${scrolled ? "top-2 w-[min(980px,calc(100%-24px))] px-3 py-2 shadow-lg" : "top-4 w-[min(1100px,calc(100%-24px))] px-4 py-2.5"}`} style={{ borderRadius: 999 }}>
        <Link href="/" className="h text-lg flex items-center gap-2"><span className="inline-grid place-items-center w-7 h-7 rounded-lg bg-rust text-white text-sm">V</span>Viewly</Link>
        <div className="hidden sm:flex gap-6 text-sm font-semibold text-muted">
          {[["features", "Features"], ["how", "How it works"], ["safe", "Safety"]].map(([id, l]) => <a key={id} href={`#${id}`} className={`nav-link hover:text-ink ${active === id ? "active" : ""}`}>{l}</a>)}
        </div>
        <Link href="/login" className="btn btn-primary !py-1.5 !px-4 text-sm">Sign in</Link>
      </nav>

      <Hero />
      <Band />
      <FeatureTrack />
      <Steps />
      <RouteSection />
      <Safety />
      <Closing />
      <footer className="relative z-10 border-t border-line">
        <div className="max-w-[1100px] mx-auto px-5 py-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted">
          <span>© Viewly</span><span>Synthetic demo data only</span><Link href="/login" className="hover:text-ink">Sign in</Link><a href="https://github.com/Ahmar004/propily-week2-project" className="hover:text-ink">GitHub</a>
        </div>
      </footer>
    </div>
  );
}
