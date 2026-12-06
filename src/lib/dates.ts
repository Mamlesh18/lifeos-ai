// Calendar-day helpers in local time. Keys are "YYYY-MM-DD".

export function toKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fromKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export const todayKey = () => toKey(new Date());

export function isDateKey(s: string | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(fromKey(s).getTime());
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Today", "Yesterday", or "Fri, Dec 5" (with year if not this year). */
export function fmtDay(key: string, today = todayKey()) {
  if (key === today) return "Today";
  if (key === addDays(today, -1)) return "Yesterday";
  if (key === addDays(today, 1)) return "Tomorrow";
  return fmtDate(key, key.slice(0, 4) !== today.slice(0, 4));
}

export function fmtDate(key: string, withYear = false) {
  const d = fromKey(key);
  return `${DOW[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}${withYear ? `, ${d.getFullYear()}` : ""}`;
}

export function shortDate(key: string) {
  const d = fromKey(key);
  return `${MON[d.getMonth()]} ${d.getDate()}`;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", or "never". */
export function timeAgo(iso: string | null) {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** The 7 day keys (Monday → Sunday) of the week containing `key`. */
export function weekKeys(key: string) {
  const dow = (fromKey(key).getDay() + 6) % 7; // Mon = 0
  const start = addDays(key, -dow);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** "Dec 1 – 7" or "Nov 30 – Dec 6" for a week's first key. */
export function fmtWeek(start: string) {
  const end = addDays(start, 6);
  const a = fromKey(start);
  const b = fromKey(end);
  return a.getMonth() === b.getMonth() ? `${MON[a.getMonth()]} ${a.getDate()} – ${b.getDate()}` : `${shortDate(start)} – ${shortDate(end)}`;
}

/** Short weekday name, e.g. "Mon". */
export const dow = (key: string) => DOW[fromKey(key).getDay()];
