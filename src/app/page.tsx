"use client";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";

/* ---------- motion engine ----------
   One passive scroll listener plus requestAnimationFrame. Every [data-p] element gets --p (0 to 1):
   data-p="pin"  : progress while a tall section's sticky stage is pinned
   data-p="view" : progress from entering the bottom of the screen to leaving the top
   Components that need steps listen to the "p" event on their own element. */
function useScrollEngine() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-p]"));
    const tracks = Array.from(document.querySelectorAll<HTMLElement>("[data-track]"));
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = () => tracks.forEach((t) => {
      const row = t.querySelector<HTMLElement>(".hscroll-row");
      if (!row) return;
      const travel = Math.max(0, row.scrollWidth - innerWidth);
      t.style.setProperty("--travel", `${travel}px`);
      t.style.height = reduced ? "" : `calc(100svh + ${travel}px + 20svh)`;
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

function CountUp({ to }: { to: number }) {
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
  return <span ref={ref}>{n}</span>;
}

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as CSSProperties;
const iv = (i: number) => ({ ["--i" as string]: i }) as CSSProperties;
const Tag = ({ children, className = "" }: { children: ReactNode; className?: string }) => <span className={`eyebrow ${className}`}>{children}</span>;
const Tick = ({ size = 14 }: { size?: number }) => <Icon name="check" size={size} strokeWidth={3} />;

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
  const lanes: [string, string, string, number][] = [["NOAH", "10:00 · 12 Marylebone High Street", "#1f6f68", 62], ["NINA", "10:45 · 4 Camden Mews", "#6b4fbb", 78], ["NOAH", "11:30 · 88 Upper Street", "#9a3d10", 54]];
  return (
    <header className="relative z-10 max-w-[1100px] mx-auto px-5 pt-28 sm:pt-40 pb-16 sm:pb-20 grid lg:grid-cols-[1.1fr_1fr] gap-10 sm:gap-12 items-center">
      <div>
        <div className="reveal"><Tag>For letting agencies</Tag></div>
        <h1 className="text-[2.4rem] sm:text-6xl leading-[1.04] mt-4">
          {words.map((w, i) => <Fragment key={i}><span className="word" style={iv(i)}>{w}</span>{i < words.length - 1 ? " " : ""}</Fragment>)}
        </h1>
        <p className="reveal mt-6 text-lg text-muted max-w-lg" style={d(450)}>
          Phone calls, WhatsApp and spreadsheets send two agents to the same flat. Viewly gives your agency one live calendar, the best times to book, and a simple link for applicants.
        </p>
        <div className="reveal mt-8 flex flex-wrap gap-3" style={d(550)}>
          <Link href="/signup" className="btn btn-primary">Create your agency <span className="arrow inline-grid place-items-center w-6 h-6 rounded-full bg-white text-rust"><Icon name="arrowRight" size={14} strokeWidth={3} /></span></Link>
          <Link href="/login" className="btn btn-ghost">Try the demo</Link>
        </div>
      </div>
      <div className="reveal" style={d(300)} onPointerMove={tilt} onPointerLeave={reset}>
        <div ref={card} className="tilt card p-5 sm:p-6 shadow-xl relative">
          <div className="flex items-center justify-between mb-4"><span className="h text-sm">Tuesday · Northgate Lettings</span><span className="flex items-center gap-2 text-xs font-bold text-teal"><span className="live-dot" />LIVE</span></div>
          {lanes.map(([who, what, c, w], i) => (
            <div key={i} className="py-3 border-t border-dashed border-line first:border-0">
              <div className="text-xs font-extrabold tracking-wider text-muted">{who}</div>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-3 rounded-full" style={{ width: `${w}%`, background: c, opacity: 0.25, transformOrigin: "left", animation: `grow-x 1.1s ${0.4 + i * 0.18}s both cubic-bezier(.22,1,.36,1)` }} />
                <div className="w-9 h-9 rounded-full grid place-items-center text-white shrink-0" style={{ background: c, animation: `pop .6s ${0.9 + i * 0.18}s both` }}><Tick size={16} /></div>
              </div>
              <div className="text-sm mt-1">{what}</div>
            </div>
          ))}
          <div key={cycle} className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-2" style={{ background: cycle % 2 ? "#dcebe7" : "#f8e2d6", color: cycle % 2 ? "#1f5a54" : "#7a2f0b", animation: "blink-in 4.5s both" }}>
            <Icon name={cycle % 2 ? "check" : "x"} size={16} strokeWidth={3} />
            {cycle % 2 ? "Applicant confirmed 10:45 from their link" : "Not booked: Noah already has a viewing at 10:00"}
          </div>
          <div className="float absolute -top-5 -right-3 card px-3 py-2 text-xs font-bold shadow-lg hidden sm:flex items-center gap-1.5" style={{ borderRadius: 14 }}><Icon name="route" size={14} />15 min to travel</div>
        </div>
      </div>
    </header>
  );
}

function Band() {
  const words = ["VIEWINGS", "NO CLASHES", "LIVE", "SAFE LINKS", "FULL HISTORY"];
  const row = (cls: string) => (
    <div className={`band-row ${cls}`}>{[...words, ...words, ...words].map((w, i) => <span key={i} className="flex items-center gap-10"><span className="band-word">{w}</span><span className="band-dot" /></span>)}</div>
  );
  return <section data-p="view" aria-hidden className="band relative z-10 py-6 space-y-2">{row("band-l")}{row("band-r")}</section>;
}

const FEATURES: { t: string; d: string; c: string; art: ReactNode }[] = [
  { t: "No double bookings", d: "If two people book the same agent at the same time, only the first goes through. The other gets a clear message.", c: "#9a3d10",
    art: <div className="space-y-2"><div className="rounded-lg bg-teal/80 text-white text-xs font-bold px-3 py-2 w-3/4 flex items-center gap-1.5"><Tick />10:00 Noah · booked</div><div className="rounded-lg border-2 border-dashed border-rust text-rust text-xs font-bold px-3 py-2 w-3/4 ml-6 flex justify-between items-center">10:00 Noah <span className="flex items-center gap-1"><Icon name="x" size={13} strokeWidth={3} />not booked</span></div><div className="rounded-lg border-2 border-dashed border-rust/50 text-rust/60 text-xs font-bold px-3 py-2 w-3/4 ml-3 flex items-center gap-1">10:00 Noah <Icon name="x" size={13} strokeWidth={3} /></div></div> },
  { t: "Your agency only", d: "Each agency sees only its own viewings, properties and people. The database checks this on every request.", c: "#1f6f68",
    art: <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center"><div className="space-y-1.5">{[1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-teal/30" />)}<div className="text-[10px] font-bold text-teal">NORTHGATE</div></div><div className="w-10 h-10 rounded-full bg-ink text-white grid place-items-center"><Icon name="lock" size={18} /></div><div className="space-y-1.5">{[1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-[#6b4fbb]/30" />)}<div className="text-[10px] font-bold text-[#6b4fbb]">RIVERSIDE</div></div></div> },
  { t: "Live on every screen", d: "Book on your laptop and it shows on your colleague's phone a few seconds later. No refresh needed.", c: "#6b4fbb",
    art: <div className="grid grid-cols-2 gap-3">{[0, 1].map((i) => <div key={i} className="rounded-lg bg-white border border-line p-2"><div className="flex gap-1 mb-2">{[0, 1, 2].map((k) => <span key={k} className="w-1.5 h-1.5 rounded-full bg-line" />)}</div><div className="h-6 rounded bg-[#6b4fbb]/70" style={{ animation: `pulse-ring 1.6s ${i * 0.3}s infinite` }} /><div className="h-2 rounded bg-line mt-2 w-2/3" /></div>)}</div> },
  { t: "Best times, suggested", d: "Pick a property and a day. Viewly suggests the three best agent and time options, with time to travel between viewings.", c: "#9a3d10",
    art: <div className="space-y-2">{[["10:45 · Nina", "BEST"], ["11:30 · Noah", ""], ["14:00 · Nina", ""]].map(([a, b], i) => <div key={a} className={`rounded-lg px-3 py-2 text-xs font-bold flex justify-between ${i === 0 ? "bg-white border-2 border-rust" : "bg-white/70 border border-line"}`}>{a}<span className="text-teal">{b}</span></div>)}</div> },
  { t: "One link for the applicant", d: "No account and no password. The applicant confirms, changes or cancels with one private link.", c: "#1f6f68",
    art: <div className="flex flex-col items-center gap-2"><div className="rounded-full bg-white border border-line px-4 py-2 text-xs font-bold flex items-center gap-1.5"><Icon name="link" size={14} />viewly.app/v/eyJ2aWQ…</div><div className="flex gap-2"><span className="rounded-full bg-teal text-white text-xs font-bold px-3 py-1">Confirm</span><span className="rounded-full bg-white border border-line text-xs font-bold px-3 py-1">Change</span><span className="rounded-full bg-white border border-line text-rust text-xs font-bold px-3 py-1">Cancel</span></div></div> },
  { t: "A full history", d: "See who booked, moved or cancelled each viewing, and when. Nobody can edit the history.", c: "#6b4fbb",
    art: <div className="space-y-1.5 text-[11px] font-semibold">{["09:02 booked by Nadia", "09:14 moved from 10:00 to 10:45", "09:20 confirmed by the applicant"].map((l) => <div key={l} className="rounded bg-white border border-line px-2 py-1.5">{l}</div>)}</div> },
  { t: "Works on your phone", d: "Check your diary between viewings. Big buttons and clear messages on small screens.", c: "#9a3d10",
    art: <div className="mx-auto w-24 h-36 rounded-[18px] border-[3px] border-ink bg-white p-2 space-y-1.5"><div className="h-2 w-8 rounded bg-line mx-auto" /><div className="h-6 rounded bg-teal/70" /><div className="h-6 rounded bg-[#6b4fbb]/60" /><div className="h-6 rounded bg-rust/60" /></div> },
];

function FeatureTrack() {
  return (
    <section id="features" data-p="pin" data-track className="hscroll relative z-10">
      <div className="hscroll-stage">
        <div className="max-w-[1100px] w-full mx-auto px-5 mb-6 sm:mb-8 flex flex-wrap items-end justify-between gap-4">
          <div><Tag>What you get</Tag><h2 className="text-3xl sm:text-5xl mt-3 max-w-xl">Everything your agency needs to book viewings calmly.</h2></div>
          <p className="text-muted text-sm hidden md:flex items-center gap-1">Keep scrolling <Icon name="arrowRight" size={14} /></p>
        </div>
        <ul className="hscroll-row">
          {FEATURES.map((f, i) => (
            <li key={f.t} className="hcard card p-5 sm:p-6 shadow-sm">
              <div className="art rounded-2xl p-5 mb-5 min-h-[150px] sm:min-h-[170px] grid items-center" style={{ background: `${f.c}14` }}>{f.art}</div>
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
  ["Pick a property and a day", "Viewly checks every agent's working hours and the viewings they already have."],
  ["Choose one of three suggestions", "They are ranked by travel time between properties and how busy each agent is."],
  ["Send the applicant their link", "They confirm, change or cancel. Every open calendar updates within seconds."],
];

function Steps() {
  const [ref, step] = useProgress<HTMLElement>((p) => Math.min(2, Math.floor(p * 3)));
  return (
    <section id="how" ref={ref} data-p="pin" className="steps relative z-10">
      <div className="steps-stage">
        <div className="max-w-[1100px] w-full mx-auto px-5 grid md:grid-cols-2 gap-6 md:gap-10 items-center">
          <div>
            <Tag>How it works</Tag>
            <h2 className="text-3xl sm:text-5xl mt-3">Three steps, about ten seconds.</h2>
            <ol className="relative mt-6 sm:mt-8 pl-6 space-y-4 sm:space-y-6">
              <div className="step-bar"><span /></div>
              {STEPS.map(([t, dd], i) => (
                <li key={t} className={`step-item ${step >= i ? "on" : ""}`}>
                  <div className="h text-rust text-sm">0{i + 1}</div>
                  <h3 className="text-lg sm:text-xl">{t}</h3>
                  <p className={`text-muted text-sm sm:text-base ${step === i ? "" : "hidden sm:block"}`}>{dd}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="relative h-[290px] sm:h-[380px]">
            <div className={`scene ${step === 0 ? "on" : ""}`}>
              <div className="card p-5 sm:p-6 shadow-xl h-full">
                <div className="label">Property</div>
                <div className="pop input font-semibold">12 Marylebone High Street</div>
                <div className="label mt-4">Day</div>
                <div className="grid grid-cols-7 gap-1.5">{["M", "T", "W", "T", "F", "S", "S"].map((x, i) => <div key={i} className="pop text-center rounded-lg py-2 text-sm font-bold" style={{ ...iv(i), background: i === 1 ? "var(--rust)" : "#fff", color: i === 1 ? "#fff" : undefined, border: "1px solid var(--line)" }}>{x}</div>)}</div>
                <div className="pop mt-5 text-sm text-muted flex items-center gap-2" style={iv(3)}><span className="live-dot" />Checking 2 agents, 09:00 to 18:00</div>
              </div>
            </div>
            <div className={`scene ${step === 1 ? "on" : ""}`}>
              <div className="card p-5 sm:p-6 shadow-xl h-full space-y-2.5 sm:space-y-3">
                <div className="label">Best times on Tuesday</div>
                {([["10:45 with Nina Clarke", "No viewings before this one", true], ["11:30 with Noah Bennett", "15 min travel from the previous viewing", false], ["14:00 with Nina Clarke", "Free afternoon", false]] as const).map(([a, b, best], i) => (
                  <div key={a} className="pop rounded-xl p-2.5 sm:p-3 border-2 bg-white" style={{ ...iv(i), borderColor: best ? "var(--rust)" : "var(--line)" }}>
                    <div className="flex justify-between"><b className="text-sm sm:text-base">{a}</b>{best && <span className="text-xs font-bold text-teal">BEST</span>}</div><div className="text-xs text-muted">{b}</div>
                  </div>
                ))}
                <div className="pop btn btn-primary w-full justify-center" style={iv(3)}>Book 30 minute viewing</div>
              </div>
            </div>
            <div className={`scene ${step === 2 ? "on" : ""}`}>
              <div className="h-full grid place-items-center">
                <div className="pop w-[220px] sm:w-[230px] rounded-[34px] border-[6px] border-ink bg-card p-4 shadow-2xl">
                  <div className="h-1.5 w-14 rounded bg-ink/20 mx-auto mb-4" />
                  <div className="text-[10px] font-extrabold tracking-wider text-rust">YOUR VIEWING</div>
                  <div className="h text-lg leading-tight mt-1">12 Marylebone High Street</div>
                  <div className="text-xs mt-1 font-bold">Tuesday 10:45 (UK time)</div>
                  <div className="pop mt-4 rounded-full bg-teal text-white text-sm font-bold py-2 flex items-center justify-center gap-1.5" style={iv(1)}><Tick />Confirmed</div>
                  <div className="pop mt-2 rounded-full border border-line text-center text-sm font-bold py-2" style={iv(2)}>Change time</div>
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
    <section ref={ref} data-p="view" className="relative z-10 max-w-[1100px] mx-auto px-5 py-20 sm:py-24 grid md:grid-cols-[1fr_1.4fr] gap-8 sm:gap-10 items-center">
      <div>
        <div className="reveal"><Tag>Travel time included</Tag></div>
        <h2 className="reveal text-3xl sm:text-5xl mt-3" style={d(80)}>A diary that knows London has traffic.</h2>
        <p className="reveal text-muted mt-4 max-w-md" style={d(160)}>Every suggestion leaves time to get from one property to the next, based on how far apart they are. No more rushing across town between viewings.</p>
      </div>
      <div className="reveal card p-4 sm:p-6" style={d(120)}>
        <svg viewBox="0 0 680 280" className="w-full h-auto" role="img" aria-label="An agent's route between three viewings, with time to travel between them">
          <defs><pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#eadcbc" strokeWidth="1" /></pattern></defs>
          <rect width="680" height="280" rx="16" fill="url(#grid)" />
          <path ref={path} className="route-path" d="M70 210 C 150 210, 200 70, 330 70 S 520 190, 610 180" fill="none" stroke="#9a3d10" strokeWidth="4" strokeLinecap="round" strokeDasharray="1000" />
          {PINS.map((p, i) => (
            <g key={p.a} className={`pin ${reached > i ? "on" : ""}`}>
              <circle cx={p.x} cy={p.y} r="16" fill={["#1f6f68", "#6b4fbb", "#9a3d10"][i]} />
              <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">{i + 1}</text>
              <text x={p.x} y={p.y + (i === 1 ? -26 : 38)} textAnchor="middle" fontSize="15" fontWeight="800" fill="#1f2328">{p.t} · {p.a}</text>
            </g>
          ))}
        </svg>
        <div className="flex flex-wrap gap-2 mt-3 text-xs font-bold">
          <span className={`chip-on rounded-full bg-white border border-line px-3 py-1.5 flex items-center gap-1 ${reached >= 2 ? "on" : ""}`}><Tick size={12} />15 min to travel</span>
          <span className={`chip-on rounded-full bg-white border border-line px-3 py-1.5 flex items-center gap-1 ${reached >= 3 ? "on" : ""}`}><Tick size={12} />15 min to travel</span>
          <span className={`chip-on rounded-full bg-teal text-white px-3 py-1.5 ${reached >= 3 ? "on" : ""}`}>The day fits</span>
        </div>
      </div>
    </section>
  );
}

const SAFE: [IconName, string, string][] = [
  ["lock", "Other agencies cannot see your data", "Not your viewings, not your properties, not your team. Not even by guessing a link."],
  ["calendar", "One slot, one booking", "If two people press Book at the same moment, only one booking is made."],
  ["clock", "Times stay right when the clocks change", "A 10:00 viewing is at 10:00 UK time for everyone, every day of the year."],
  ["link", "Applicant links open one viewing only", "They stop working after 7 days, or as soon as you send a new one."],
  ["user", "Everyone sees only what they need", "Agents see their own diary. Landlords can look but cannot change anything."],
  ["history", "Every change is recorded", "Who booked, moved or cancelled, and when. Nobody can edit the record."],
];

function Safety() {
  return (
    <section id="safe" className="relative z-10 max-w-[1100px] mx-auto px-4 sm:px-5 py-14 sm:py-16">
      <div data-p="view" className="zoom-in p-6 sm:p-12 text-white" style={{ background: "#173f3b" }}>
        <Tag className="!bg-white/10 !border-white/20 !text-[#f0c48a]">Safety</Tag>
        <h2 className="text-3xl sm:text-5xl mt-4 max-w-2xl">Your dashboard is safe.</h2>
        <p className="mt-3 text-[#cfdcd6] max-w-xl">We check these rules in the database itself, so a mistake on one screen can never break them.</p>
        <div className="grid grid-cols-3 gap-3 sm:gap-4 mt-8 sm:mt-10 border-y border-white/15 py-6 sm:py-8">
          <div><div className="h text-4xl sm:text-6xl text-[#f0c48a]"><CountUp to={20} /></div><div className="text-xs sm:text-sm opacity-80 mt-1">people press Book on the same slot at once</div></div>
          <div><div className="h text-4xl sm:text-6xl text-[#f0c48a]"><CountUp to={1} /></div><div className="text-xs sm:text-sm opacity-80 mt-1">booking is made. Tested on every change</div></div>
          <div><div className="h text-4xl sm:text-6xl text-[#f0c48a]"><CountUp to={0} /></div><div className="text-xs sm:text-sm opacity-80 mt-1">records shared between agencies</div></div>
        </div>
        <div className="grid sm:grid-cols-2 gap-x-10 gap-y-5 mt-8 text-[#e8efe9]">
          {SAFE.map(([icon, t, dd], i) => (
            <div key={t} className="reveal flex gap-3" style={d(i * 80)}>
              <span className="mt-0.5 w-8 h-8 rounded-full bg-[#f0c48a] text-[#3b2208] grid place-items-center shrink-0"><Icon name={icon} size={16} /></span>
              <div><div className="h text-white">{t}</div><div className="text-sm mt-1 opacity-90">{dd}</div></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section data-p="view" className="relative z-10 py-24 sm:py-28 text-center overflow-hidden px-5">
      <h2 className="zoom-out text-5xl sm:text-8xl leading-none">Book it once.</h2>
      <p className="reveal text-muted text-lg mt-6 max-w-xl mx-auto">One calendar for your agency. One booking per slot. No more two agents at the same door.</p>
      <div className="reveal mt-8 flex flex-wrap justify-center gap-3" style={d(120)}><Link href="/signup" className="btn btn-primary text-lg !px-6 !py-3">Create your agency <span className="arrow"><Icon name="arrowRight" size={18} /></span></Link><Link href="/login" className="btn btn-ghost text-lg !px-6 !py-3">Try the demo</Link></div>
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
          <span>Viewly</span><span>Demo agencies use sample data only</span><Link href="/login" className="hover:text-ink">Sign in</Link><a href="https://github.com/Ahmar004/propily-week2-project" className="hover:text-ink">GitHub</a>
        </div>
      </footer>
    </div>
  );
}
