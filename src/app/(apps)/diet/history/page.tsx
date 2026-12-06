"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import BarChart from "@/components/BarChart";
import { addDays, fmtDate, fmtDay, shortDate, todayKey } from "@/lib/dates";
import * as D from "@/lib/diet";
import type { DietDay, Goals, NutrientKey } from "@/lib/diet";
import { useDocs } from "@/lib/useDocs";

const RANGES = [7, 30, 90] as const;

export default function DietHistoryPage() {
  const router = useRouter();
  const days = useDocs<DietDay>("/api/diet/days");
  const goalsDoc = useDocs<Goals>("/api/diet/goals");
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const [metric, setMetric] = useState<NutrientKey>("kcal");

  if (!days.items || !goalsDoc.items) return <p className="text-muted">{days.error || goalsDoc.error || "Loading…"}</p>;

  const today = todayKey();
  const goals = { ...D.EMPTY_GOALS, ...goalsDoc.items.goals };
  const open = (d: string) => router.push(d === today ? "/diet" : `/diet?date=${d}`);
  const keys = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1));
  const rows = keys.map((k) => ({ key: k, t: D.totals(D.normalizeDay(days.items![k]).entries) }));
  const logged = rows.filter((r) => r.t.kcal > 0);
  const avg = (key: NutrientKey) => (logged.length ? Math.round(logged.reduce((a, r) => a + r.t[key], 0) / logged.length) : 0);
  const nutrient = D.NUTRIENTS.find((n) => n.key === metric)!;
  const goal = goals[metric];
  const hitDays = goal ? logged.filter((r) => (metric === "protein" ? r.t[metric] >= goal : r.t[metric] <= goal)).length : null;

  // Most eaten foods in range
  const counts = new Map<string, { n: number; kcal: number }>();
  for (const k of keys) {
    for (const e of D.normalizeDay(days.items[k]).entries) {
      const c = counts.get(e.name) ?? { n: 0, kcal: 0 };
      counts.set(e.name, { n: c.n + 1, kcal: c.kcal + D.entryTotals(e).kcal });
    }
  }
  const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/diet" className="text-sm text-accent hover:underline">‹ Back to today</Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Diet history</h1>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button key={r} onClick={() => setRange(r)} className={`rounded-full border px-3 py-1 text-sm ${range === r ? "border-accent bg-accent text-white" : "border-line bg-card"}`}>
              {r} days
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">
        Averages are over the {logged.length} day{logged.length === 1 ? "" : "s"} you logged food.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {D.NUTRIENTS.map((n) => (
          <div key={n.key} className="card px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: n.color }} />
              Avg {n.label.toLowerCase()}
            </div>
            <div className="text-2xl font-semibold tabular-nums">
              {avg(n.key).toLocaleString()} <span className="text-sm font-normal text-muted">{n.unit}</span>
            </div>
            <div className="text-xs text-muted">{goals[n.key] ? `goal ${goals[n.key]!.toLocaleString()}` : "no goal set"}</div>
          </div>
        ))}
      </div>

      <div className="card mt-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">{nutrient.label} per day</div>
          <div className="flex gap-1">
            {D.NUTRIENTS.map((n) => (
              <button key={n.key} onClick={() => setMetric(n.key)} className={`rounded-full border px-3 py-1 text-xs ${metric === n.key ? "border-ink bg-ink text-white" : "border-line"}`}>
                {n.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-2 text-xs text-muted">
          {goal ? `Dashed line: goal ${goal.toLocaleString()} ${nutrient.unit} · ` : ""}
          {hitDays !== null && `${metric === "protein" ? "reached" : "within"} goal on ${hitDays} of ${logged.length} logged days · `}
          click a day to open it
        </div>
        <BarChart
          bars={rows.map((r) => ({ key: r.key, label: shortDate(r.key), value: r.t[metric], tip: fmtDate(r.key) }))}
          color={nutrient.color}
          unit={nutrient.unit}
          goal={goal ?? undefined}
          labelEvery={range === 7 ? 1 : range === 30 ? 5 : 15}
          onPick={open}
        />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted">MOST EATEN, LAST {range} DAYS</h2>
          <div className="card divide-y divide-line">
            {!top.length && <p className="px-4 py-3 text-sm text-faint">Nothing logged yet.</p>}
            {top.map(([name, c]) => (
              <div key={name} className="flex justify-between gap-3 px-4 py-2 text-sm">
                <span className="truncate">{name}</span>
                <span className="shrink-0 text-muted tabular-nums">
                  {c.n}× · {c.kcal.toLocaleString()} kcal
                </span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted">DAY BY DAY</h2>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="px-3 py-2 font-semibold">Day</th>
                  <th className="px-3 py-2 text-right font-semibold">kcal</th>
                  <th className="px-3 py-2 text-right font-semibold">P</th>
                  <th className="px-3 py-2 text-right font-semibold">C</th>
                  <th className="px-3 py-2 text-right font-semibold">F</th>
                </tr>
              </thead>
              <tbody>
                {!logged.length && (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-faint">Nothing logged yet.</td>
                  </tr>
                )}
                {[...logged].reverse().map((r) => (
                  <tr key={r.key} onClick={() => open(r.key)} className="cursor-pointer border-t border-line hover:bg-hover">
                    <td className="px-3 py-1.5 whitespace-nowrap">{fmtDay(r.key, today)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.t.kcal.toLocaleString()}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.t.protein}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.t.carbs}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.t.fat}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
