// Time rules for the whole app (server and browser).
// We store UTC in the database and always show UK time (Europe/London),
// so a viewing at 10:00 stays at 10:00 for every user, even on clock change days.
export const TZ = "Europe/London";
export const VIEW_MIN = 30;

const parts = (d: Date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );

/** UK wall clock (YYYY-MM-DD, minutes after midnight) to the real instant. */
export function londonToUtc(day: string, minutes: number): Date {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const offset = (t: number) => { const p = parts(new Date(t)); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t; };
  return new Date(guess - offset(guess - offset(guess)));
}
/** Minutes after UK midnight for an instant. */
export const londonMinutes = (d: Date | string) => { const p = parts(new Date(d)); return +p.hour * 60 + +p.minute; };
export const londonDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));
export const fmtTime = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export const fmtDay = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
export const fmtFull = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function mondayOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return addDays(day, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7));
}
/** "HH:MM" UK time on a day, as an ISO string. */
export const toIso = (day: string, hhmm: string) => { const [h, mi] = hhmm.split(":").map(Number); return londonToUtc(day, h * 60 + mi).toISOString(); };
