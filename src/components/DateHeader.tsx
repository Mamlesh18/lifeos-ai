"use client";

import { addDays, fmtDate, fmtDay, isDateKey } from "@/lib/dates";
import Icon from "./Icon";

/** Page header for day-based pages: title, ‹ date › switcher, save state and extra actions. */
export default function DateHeader({
  eyebrow,
  date,
  today,
  onGo,
  saving,
  children,
}: {
  eyebrow?: string;
  date: string;
  today: string;
  onGo: (date: string) => void;
  saving: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{fmtDay(date, today)}</h1>
        <div className="mt-0.5 flex items-center gap-2 text-sm text-muted">
          <span>{fmtDate(date, true)}</span>
          <span className="text-faint">·</span>
          <span className={`inline-flex items-center gap-1 ${saving ? "text-warn" : "text-faint"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${saving ? "bg-warn" : "bg-accent"}`} />
            {saving ? "Saving" : "Saved"}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <div className="flex items-center rounded-lg border border-line bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <button className="flex h-9 w-9 items-center justify-center rounded-l-lg text-muted hover:bg-hover hover:text-ink" onClick={() => onGo(addDays(date, -1))} aria-label="Previous day">
            <Icon name="chevronLeft" size={16} />
          </button>
          <label className="relative flex h-9 cursor-pointer items-center gap-1.5 border-x border-line px-3 text-sm font-medium hover:bg-hover">
            <Icon name="calendar" size={15} className="text-muted" />
            {date === today ? "Today" : fmtDate(date)}
            <input
              type="date"
              value={date}
              onChange={(e) => isDateKey(e.target.value) && onGo(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label="Pick a date"
            />
          </label>
          <button className="flex h-9 w-9 items-center justify-center rounded-r-lg text-muted hover:bg-hover hover:text-ink" onClick={() => onGo(addDays(date, 1))} aria-label="Next day">
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
        {date !== today && (
          <button className="btn h-9" onClick={() => onGo(today)}>Today</button>
        )}
      </div>
    </header>
  );
}

export function ErrorBanner({ error, onClose }: { error: string; onClose: () => void }) {
  if (!error) return null;
  return (
    <div className="mb-3 flex justify-between gap-3 rounded-lg border border-danger/20 bg-danger-soft px-4 py-2.5 text-sm text-danger">
      <span>{error}</span>
      <button onClick={onClose} aria-label="Dismiss">
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
