"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { fmtDay, fmtTime, londonDay, londonMinutes, toIso } from "@/lib/time";
import { AGENT_COLORS, hhmm, type Agent, type Me, type Viewing } from "./shared";

const START_H = 7, END_H = 20, HOUR = 88; // px per hour, so a 30 minute viewing is 44px tall
const PX_PER_MIN = HOUR / 60;

type Col = { key: string; day: string; agent?: Agent; label: string; sub?: string };
type Props = {
  me: Me; view: "day" | "week"; days: string[]; viewings: Viewing[]; agentFilter: string;
  onOpen: (v: Viewing) => void;
  onCreate: (slot: { day: string; time: string; agentId?: string }) => void;
  onMove: (v: Viewing, to: { startsAt: string; agentId: string }) => void;
  onPickDay: (day: string) => void;
};

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Side by side lanes for viewings that overlap in one column. */
function layout(list: Viewing[]) {
  const sorted = [...list].sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
  const out = new Map<string, { lane: number; lanes: number }>();
  let cluster: Viewing[] = [], laneEnds: number[] = [], clusterEnd = 0;
  const flush = () => { cluster.forEach((v) => (out.get(v.id)!.lanes = laneEnds.length)); cluster = []; laneEnds = []; };
  for (const v of sorted) {
    const s = +new Date(v.starts_at), e = +new Date(v.ends_at);
    if (cluster.length && s >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    out.set(v.id, { lane, lanes: 1 });
    cluster.push(v); clusterEnd = Math.max(clusterEnd, e);
  }
  flush();
  return out;
}

export default function Calendar({ me, view, days, viewings, agentFilter, onOpen, onCreate, onMove, onPickDay }: Props) {
  const phone = useIsPhone();
  const staff = me.user.role !== "landlord";
  const today = londonDay(new Date());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const colorOf = (id: string) => AGENT_COLORS[Math.max(0, me.agents.findIndex((a) => a.id === id)) % AGENT_COLORS.length];

  // removed agents only appear on days where they still have viewings
  const listed = me.agents.filter((a) => a.active || viewings.some((v) => v.agent_id === a.id));
  const shownAgents = me.user.role === "agent" ? listed.filter((a) => a.id === me.user.id) : listed.filter((a) => !agentFilter || a.id === agentFilter);
  const cols: Col[] = view === "day"
    ? shownAgents.map((a) => ({ key: a.id, day: days[0], agent: a, label: a.name, sub: `${hhmm(a.work_start * 60)} to ${hhmm(a.work_end * 60)}` }))
    : days.map((d) => ({ key: d, day: d, agent: shownAgents.length === 1 ? shownAgents[0] : undefined, label: fmtDay(toIso(d, "12:00")) }));
  const inCol = (v: Viewing, c: Col) => londonDay(v.starts_at) === c.day && (view === "day" ? v.agent_id === c.agent!.id : shownAgents.some((a) => a.id === v.agent_id));

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = (8 - START_H) * HOUR; }, [view]);

  // ---- drag to move (mouse only; touch users use the detail sheet) ----
  const [drag, setDrag] = useState<{ id: string; dMin: number; dCol: number } | null>(null);
  const colWidth = useRef(0);
  const canMove = (v: Viewing) => staff && v.status !== "cancelled" && +new Date(v.starts_at) > Date.now();
  function startDrag(e: React.PointerEvent, v: Viewing, colIndex: number) {
    if (e.pointerType !== "mouse" || e.button !== 0 || !canMove(v)) return;
    const x0 = e.clientX, y0 = e.clientY;
    colWidth.current = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect().width;
    let moved = false, last = { id: v.id, dMin: 0, dCol: 0 };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      const maxCol = me.user.role === "admin" || view === "week" ? cols.length - 1 : colIndex;
      const dCol = Math.max(-colIndex, Math.min(maxCol - colIndex, Math.round(dx / colWidth.current)));
      last = { id: v.id, dMin: Math.round(dy / PX_PER_MIN / 15) * 15, dCol: me.user.role === "admin" || view === "week" ? dCol : 0 };
      setDrag(last);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      setDrag(null);
      if (!moved) return onOpen(v);
      if (!last.dMin && !last.dCol) return;
      const col = cols[colIndex + last.dCol];
      const min = londonMinutes(v.starts_at) + last.dMin;
      onMove(v, { startsAt: toIso(col.day, hhmm(min)), agentId: view === "day" ? col.agent!.id : v.agent_id });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  }

  const hours = useMemo(() => Array.from({ length: END_H - START_H }, (_, i) => START_H + i), []);

  if (phone && view === "week") return <Agenda days={days} viewings={viewings.filter((v) => shownAgents.some((a) => a.id === v.agent_id))} colorOf={colorOf} onOpen={onOpen} onPickDay={onPickDay} />;
  if (!cols.length) return <p className="card p-6 text-muted">No agents to show yet.</p>;

  const minW = view === "week" ? 118 : 170;
  return (
    <div className="card overflow-hidden">
      <div ref={scroller} className="overflow-auto max-h-[calc(100svh-210px)] min-h-[420px] overscroll-contain" data-testid="calendar-grid">
        <div className="grid" style={{ gridTemplateColumns: `52px repeat(${cols.length}, minmax(${minW}px, 1fr))` }}>
          {/* header row */}
          <div className="sticky top-0 left-0 z-30 bg-card border-b border-line" />
          {cols.map((c) => (
            <div key={c.key} className="sticky top-0 z-20 bg-card border-b border-l border-line px-2 py-2 text-center">
              {view === "week"
                ? <button onClick={() => onPickDay(c.day)} className={`text-sm font-extrabold hover:text-rust ${c.day === today ? "text-rust" : ""}`} title="Open this day">{c.label}</button>
                : <div className="text-sm font-extrabold flex items-center justify-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: colorOf(c.agent!.id) }} />{c.label}</div>}
              {c.sub && <div className="text-[11px] text-muted">Works {c.sub}</div>}
            </div>
          ))}
          {/* time gutter */}
          <div className="sticky left-0 z-10 bg-card">
            {hours.map((h) => <div key={h} className="text-[11px] text-muted text-right pr-2 -translate-y-2" style={{ height: HOUR }}>{h > START_H ? hhmm(h * 60) : ""}</div>)}
          </div>
          {cols.map((c, ci) => {
            const list = viewings.filter((v) => inCol(v, c));
            const lanes = layout(list);
            const ws = c.agent?.work_start, we = c.agent?.work_end;
            return (
              <div key={c.key} className="relative border-l border-line select-none" style={{ height: (END_H - START_H) * HOUR }}
                onClick={(e) => {
                  if (!staff || e.target !== e.currentTarget) return;
                  const min = START_H * 60 + Math.floor((e.nativeEvent.offsetY / PX_PER_MIN) / 15) * 15;
                  onCreate({ day: c.day, time: hhmm(min), agentId: c.agent?.id });
                }}>
                {hours.map((h) => <div key={h} className="absolute left-0 right-0 border-t border-line/70 pointer-events-none" style={{ top: (h - START_H) * HOUR }} />)}
                {ws !== undefined && we !== undefined && <>
                  <div className="absolute inset-x-0 top-0 pointer-events-none off-hours" style={{ height: (ws - START_H) * HOUR }} />
                  <div className="absolute inset-x-0 bottom-0 pointer-events-none off-hours" style={{ top: (we - START_H) * HOUR }} />
                </>}
                {c.day === today && (() => { const m = londonMinutes(new Date(now)); return m > START_H * 60 && m < END_H * 60
                  ? <div className="absolute left-0 right-0 z-10 pointer-events-none" style={{ top: (m - START_H * 60) * PX_PER_MIN }}><div className="h-0.5 bg-rust" /><div className="absolute -left-1 -top-1 w-2.5 h-2.5 rounded-full bg-rust" /></div> : null; })()}
                {list.map((v) => {
                  const pos = lanes.get(v.id)!;
                  const d = drag?.id === v.id ? drag : null;
                  const top = (londonMinutes(v.starts_at) - START_H * 60 + (d?.dMin ?? 0)) * PX_PER_MIN;
                  const color = colorOf(v.agent_id);
                  const past = +new Date(v.ends_at) < now;
                  return (
                    <button key={v.id} data-testid="viewing" data-id={v.id}
                      onPointerDown={(e) => startDrag(e, v, ci)}
                      onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType !== "mouse" || !canMove(v)) onOpen(v); }}
                      className={`absolute rounded-lg text-left px-2 py-1 overflow-hidden border-l-4 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-rust ${d ? "z-30 shadow-xl cursor-grabbing" : canMove(v) ? "cursor-grab" : ""} ${v.status === "cancelled" ? "opacity-50 line-through" : ""} ${past ? "opacity-60" : ""}`}
                      style={{
                        top, height: 30 * PX_PER_MIN - 2,
                        left: `calc(${(pos.lane / pos.lanes) * 100}% + 2px)`, width: `calc(${100 / pos.lanes}% - 4px)`,
                        transform: d ? `translateX(${d.dCol * colWidth.current}px)` : undefined,
                        background: v.status === "confirmed" ? `${color}2e` : `${color}18`, borderColor: color,
                      }}
                      aria-label={`${fmtTime(v.starts_at)} ${v.address}, ${v.agent_name}, ${v.status}`}>
                      <div className="text-[11px] font-extrabold flex items-center gap-1 leading-tight">
                        {d ? hhmm(londonMinutes(v.starts_at) + d.dMin) : fmtTime(v.starts_at)}
                        {v.status === "confirmed" && <Icon name="check" size={12} style={{ color }} />}
                        {view === "week" && shownAgents.length > 1 && <span className="font-semibold text-muted truncate">{v.agent_name.split(" ")[0]}</span>}
                      </div>
                      <div className="text-xs leading-tight truncate">{v.address}</div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Agenda({ days, viewings, colorOf, onOpen, onPickDay }: { days: string[]; viewings: Viewing[]; colorOf: (id: string) => string; onOpen: (v: Viewing) => void; onPickDay: (d: string) => void }) {
  const today = londonDay(new Date());
  return (
    <div className="space-y-3" data-testid="agenda">
      {days.map((d) => {
        const list = viewings.filter((v) => londonDay(v.starts_at) === d);
        return (
          <section key={d} className="card p-3">
            <button onClick={() => onPickDay(d)} className={`text-sm font-extrabold mb-2 ${d === today ? "text-rust" : ""}`}>{fmtDay(toIso(d, "12:00"))}{d === today ? " (today)" : ""}</button>
            {list.length === 0 ? <p className="text-xs text-muted">No viewings</p> : (
              <div className="space-y-2">
                {list.map((v) => (
                  <button key={v.id} data-testid="viewing" onClick={() => onOpen(v)} className={`w-full text-left rounded-xl p-2.5 border-l-4 bg-white ${v.status === "cancelled" ? "opacity-50 line-through" : ""}`} style={{ borderColor: colorOf(v.agent_id) }}>
                    <div className="text-sm font-extrabold flex items-center gap-1">{fmtTime(v.starts_at)} to {fmtTime(v.ends_at)}{v.status === "confirmed" && <Icon name="check" size={14} className="text-teal" />}</div>
                    <div className="text-sm">{v.address}</div>
                    <div className="text-xs text-muted">{v.agent_name} with {v.applicant_name}</div>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
