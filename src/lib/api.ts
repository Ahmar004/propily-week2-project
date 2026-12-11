// Browser helper for calling our API with clear, human error messages.
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method: init.method ?? "GET",
      cache: "no-store",
      headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...init.headers },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No connection. Please check your internet and try again.");
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !["/login", "/applicant", "/access", "/signup"].some((p) => path.startsWith(p))) location.href = "/login?expired=1";
    throw new ApiError(r.status, data.error ?? "Something went wrong. Please try again.");
  }
  return data as T;
}
