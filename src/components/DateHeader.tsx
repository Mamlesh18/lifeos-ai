"use client";

import { addDays, fmtDate, fmtDay, isDateKey } from "@/lib/dates";

/** ‹ Today › header with a date picker, a save indicator and extra links on the right. */
export default function DateHeader({
  date,
  today,
  onGo,
  saving,
  children,
}: {
  date: string;
  today: string;
  onGo: (date: string) => void;
  saving: boolean;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <button className="btn text-lg leading-none" onClick={() => onGo(addDays(date, -1))} aria-label="Previous day">‹</button>
        <div className="flex-1 text-center">
          <h1 className="text-xl font-semibold">{fmtDay(date, today)}</h1>
          {date !== today && <div className="text-xs text-muted">{fmtDate(date, true)}</div>}
        </div>
        <button className="btn text-lg leading-none" onClick={() => onGo(addDays(date, 1))} aria-label="Next day">›</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-sm">
        <input
          type="date"
          value={date}
          onChange={(e) => isDateKey(e.target.value) && onGo(e.target.value)}
          className="rounded-md border border-line bg-card px-2 py-1 text-sm"
          aria-label="Pick a date"
        />
        <div className="flex items-center gap-3">
          {date !== today && <button className="font-medium text-accent hover:underline" onClick={() => onGo(today)}>Today</button>}
          <span className="text-faint">{saving ? "Saving…" : "Saved"}</span>
          {children}
        </div>
      </div>
    </>
  );
}

export function ErrorBanner({ error, onClose }: { error: string; onClose: () => void }) {
  if (!error) return null;
  return (
    <div className="mt-3 flex justify-between gap-3 rounded-xl bg-[#fbeae6] px-4 py-2 text-sm text-danger">
      <span>{error}</span>
      <button onClick={onClose} aria-label="Dismiss">✕</button>
    </div>
  );
}
