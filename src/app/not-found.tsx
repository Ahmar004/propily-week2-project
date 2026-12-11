import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen grid place-items-center px-4 text-center">
      <div className="card p-8 max-w-sm">
        <h1 className="text-3xl">Page not found</h1>
        <p className="text-muted mt-2">This page does not exist or has moved.</p>
        <div className="flex gap-2 justify-center mt-6">
          <Link href="/" className="btn btn-ghost">Home</Link>
          <Link href="/app" className="btn btn-primary">Open calendar</Link>
        </div>
      </div>
    </main>
  );
}
