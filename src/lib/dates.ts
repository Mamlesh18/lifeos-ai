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
