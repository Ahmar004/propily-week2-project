"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/icons";

export type User = { id: string; name: string; email: string; role: "admin" | "agent" | "landlord"; agency: string };
export type Agent = { id: string; name: string; work_start: number; work_end: number; active: boolean };
export type Property = { id: string; address: string; postcode: string; landlord_id: string | null; landlord_name: string | null };
export type Me = { user: User; agents: Agent[]; properties: Property[]; landlords: { id: string; name: string }[] };
export type Viewing = {
  id: string; property_id: string; agent_id: string; applicant_name: string; applicant_email: string;
  starts_at: string; ends_at: string; status: "booked" | "confirmed" | "cancelled"; address: string; postcode: string; agent_name: string;
};

export const AGENT_COLORS = ["#1f6f68", "#6b4fbb", "#b0521c", "#2f5f9a", "#7a6a1f", "#9a2f5a"];
export const pad = (n: number) => String(n).padStart(2, "0");
export const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
/** Every 15 minute start time that fits a 30 minute viewing inside the hours. */
export const timeOptions = (start: number, end: number) => {
  const out: string[] = [];
  for (let m = start * 60; m + 30 <= end * 60; m += 15) out.push(hhmm(m));
  return out;
};
export const STATUS_LABEL = { booked: "Booked", confirmed: "Confirmed by applicant", cancelled: "Cancelled" } as const;

export function StatusPill({ status }: { status: Viewing["status"] }) {
  const style = status === "confirmed" ? "bg-teal text-white" : status === "cancelled" ? "bg-[#f3dcd0] text-[#7a2f0b]" : "bg-white text-ink border border-line";
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-extrabold rounded-full px-2.5 py-1 ${style}`}>
      {status === "confirmed" && <Icon name="check" size={13} />}{status === "cancelled" && <Icon name="x" size={13} />}{STATUS_LABEL[status]}
    </span>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. Escape and the backdrop close it. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("input, select, button:not([data-close])")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", key); document.body.style.overflow = ""; prev?.focus(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center justify-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title}
        className={`card w-full ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"} max-h-[92svh] overflow-y-auto p-5 sm:p-6 rounded-b-none sm:rounded-b-[22px] shadow-2xl`}
        style={{ animation: "sheet-in .28s cubic-bezier(.22,1,.36,1) both" }}>
        <div className="flex justify-between items-start gap-4 mb-4">
          <h2 className="text-xl leading-tight">{title}</h2>
          <button data-close onClick={onClose} className="btn btn-ghost !p-2 shrink-0" aria-label="Close"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: string }) => (
  <div>
    <label className="label" htmlFor={htmlFor}>{label}</label>
    {children}
    {hint && <p className="text-xs text-muted mt-1">{hint}</p>}
  </div>
);

export const ErrorText = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="text-sm font-semibold text-[#9a2f0b] bg-[#fbe6dc] rounded-xl px-3 py-2">{children}</p> : null;

/** Copy, email and replace buttons for an applicant link. */
export function LinkActions({ link, applicant, address, when, onNewLink }: { link: string; applicant: string; address: string; when: string; onNewLink?: () => void }) {
  const full = typeof location !== "undefined" ? location.origin + link : link;
  const mail = `mailto:?subject=${encodeURIComponent(`Your viewing at ${address}`)}&body=${encodeURIComponent(
    `Hi ${applicant},\n\nYour viewing at ${address} is booked for ${when} (UK time).\n\nUse this private link to confirm, change or cancel it:\n${full}\n\nThe link works for 7 days.`)}`;
  return (
    <div className="rounded-2xl border border-line bg-white p-3">
      <p className="text-xs text-muted mb-2">Send this private link to the applicant. It lets them confirm, change or cancel this viewing only.</p>
      <input readOnly aria-label="Applicant link" className="input text-xs" value={full} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2 mt-2">
        <CopyButton text={full} />
        <a className="btn btn-ghost !py-2 text-sm" href={mail}><Icon name="mail" size={16} />Email it</a>
        {onNewLink && <button className="btn btn-ghost !py-2 text-sm" onClick={onNewLink} title="The old link stops working"><Icon name="refresh" size={16} />Make a new link</button>}
      </div>
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button ref={ref} className="btn btn-primary !py-2 text-sm" onClick={async () => {
      await navigator.clipboard?.writeText(text).catch(() => {});
      if (ref.current) { ref.current.dataset.done = "1"; setTimeout(() => ref.current && delete ref.current.dataset.done, 1600); }
    }}>
      <Icon name="copy" size={16} /><span className="[[data-done]_&]:hidden">Copy link</span><span className="hidden [[data-done]_&]:inline">Copied</span>
    </button>
  );
}
