"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import * as N from "@/lib/notes";
import WeekChart from "../_components/WeekChart";
import { useNotes, useToday } from "../_lib/useNotes";

function Table({
  headers,
  rows,
  onClick,
  highlight,
}: {
  headers: string[];
  rows: { key: string | number; cells: (string | number)[] }[];
  onClick?: (key: string | number) => void;
  highlight?: string | number;
}) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            {headers.map((h, i) => (
              <th key={h} className={`px-3 py-2 font-semibold ${i ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.key}
              onClick={() => onClick?.(r.key)}
              className={`border-t border-line ${onClick ? "cursor-pointer hover:bg-hover" : ""} ${r.key === highlight ? "font-semibold" : ""}`}
            >
              {r.cells.map((c, i) => (
                <td key={i} className={`px-3 py-2 ${i ? "text-right tabular-nums" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={headers.length} className="px-3 py-3 text-faint">No weeks with tasks yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function InsightsPage() {
  const router = useRouter();
  const { weeks, error } = useNotes();
  const { today, thisWeek } = useToday();
  const [picked, setPicked] = useState<number | null>(null);

  if (!weeks) return <p className="text-muted">{error || "Loading…"}</p>;

  const years = N.yearsWithData(weeks, today.getFullYear());
  const year = picked !== null && years.includes(picked) ? picked : years[0];
  const yWeeks = N.weeksOfYear(year);
  const stats = yWeeks.map((w) => N.weekStats(weeks, w, thisWeek));
  const tot = N.yearTotals(weeks, year, thisWeek);
  const pctOf = (n: number) => (tot.total ? `${Math.round((100 * n) / tot.total)}%` : "–");
  const openWeek = (w: string) => router.push(`/notes?week=${w}`);

  const tiles = [
    { label: "Tasks", value: tot.total, sub: `in ${tot.weeks} weeks`, color: null },
    ...N.OUTCOMES.slice(0, 3).map((o) => ({ label: o.label, value: tot[o.key], sub: pctOf(tot[o.key]), color: o.color })),
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/notes" className="text-sm text-accent hover:underline">‹ Back to week</Link>
      <div className="mt-2 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Insights</h1>
        <label className="flex items-center gap-2 text-sm text-muted">
          Year
          <select value={year} onChange={(e) => setPicked(Number(e.target.value))} className="input w-auto py-1">
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-1 text-sm text-muted">
        {yWeeks.length} weeks in {year} · {tot.weeks} with tasks
        {tot.total > 0 && ` · ${Math.round((100 * tot.done) / tot.total)}% completed`}
        {tot.open > 0 && ` · ${tot.open} still open`}
        {" · tasks and subtasks each count as one"}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="card px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              {t.color && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: t.color }} />}
              {t.label}
            </div>
            <div className="text-2xl font-semibold">{t.value}</div>
            <div className="text-xs text-muted">{t.sub}</div>
          </div>
        ))}
      </div>

      <div className="card mt-4 p-4">
        <div className="font-semibold">Tasks per week, {year}</div>
        <div className="mt-1 mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {N.OUTCOMES.map((o) => (
            <span key={o.key} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: o.color }} />
              {o.label}
            </span>
          ))}
        </div>
        <WeekChart weeks={yWeeks} stats={stats} thisWeek={thisWeek} onPick={openWeek} />
        <p className="mt-2 text-xs text-muted">Hover a bar for details · click it to open that week</p>
      </div>

      <h2 className="mt-6 mb-2 text-xs font-semibold tracking-wide text-muted">WEEK BY WEEK, {year}</h2>
      <Table
        headers={["Week", "Tasks", "Done", "Moved", "Failed", "Open"]}
        rows={yWeeks
          .map((w, i) => ({ w, st: stats[i] }))
          .filter(({ st }) => st.total)
          .reverse()
          .map(({ w, st }) => ({
            key: w,
            cells: [N.fmtRange(w, false), st.total, st.done, st.moved, st.failed, st.open],
          }))}
        onClick={(k) => openWeek(String(k))}
        highlight={thisWeek}
      />

      <h2 className="mt-6 mb-2 text-xs font-semibold tracking-wide text-muted">YEAR BY YEAR</h2>
      <Table
        headers={["Year", "Weeks", "Tasks", "Done", "Moved", "Failed", "Rate"]}
        rows={years.map((y) => {
          const t = N.yearTotals(weeks, y, thisWeek);
          return {
            key: y,
            cells: [y, t.weeks, t.total, t.done, t.moved, t.failed, t.total ? `${Math.round((100 * t.done) / t.total)}%` : "–"],
          };
        })}
        onClick={(k) => setPicked(Number(k))}
        highlight={year}
      />
    </div>
  );
}
