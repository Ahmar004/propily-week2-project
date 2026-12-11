import Link from "next/link";
import type { ReactNode } from "react";

/** The warm card layout shared by sign in, sign up and set password. */
export function AuthCard({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <main className="min-h-screen grid place-items-center px-4 py-10 relative overflow-hidden">
      <div className="blob" style={{ width: 380, height: 380, background: "#b8c9a8", top: -100, left: -80 }} />
      <div className="blob" style={{ width: 320, height: 320, background: "#f0c48a", bottom: -80, right: -60, animationDelay: "-8s" }} />
      <div className="card relative w-full max-w-md p-6 sm:p-8 shadow-xl">
        <Link href="/" className="h text-lg flex items-center gap-2 w-fit"><span className="inline-grid place-items-center w-8 h-8 rounded-lg bg-rust text-white text-sm">V</span>Viewly</Link>
        <h1 className="text-3xl mt-6">{title}</h1>
        {lead && <p className="text-muted mt-1">{lead}</p>}
        {children}
      </div>
    </main>
  );
}

export const FormError = ({ children }: { children: ReactNode }) =>
  children ? <p className="text-sm font-semibold text-[#9a2f0b] bg-[#fbe6dc] rounded-xl px-3 py-2" role="alert">{children}</p> : null;
