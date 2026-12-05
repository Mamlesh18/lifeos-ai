"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import BarChart from "@/components/BarChart";
import { addDays, fmtDate, fmtDay, fromKey, shortDate, todayKey } from "@/lib/dates";
import * as G from "@/lib/gym";
import type { GymDay } from "@/lib/gym";
import { useDocs } from "@/lib/useDocs";

const RANGES = [7, 30, 90] as const;

export default function GymHistoryPage() {
  const router = useRouter();
  const { items, error } = useDocs<GymDay>("/api/gym");
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const [exercise, setExercise] = useState("");

  if (!items) return <p className="text-muted">{error || "Loading…"}</p>;

  const today = todayKey();
  const open = (d: string) => router.push(d === today ? "/gym" : `/gym?date=${d}`);
  const days = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1));
  const inRange = days.map((k) => ({ key: k, day: G.normalizeDay(items[k]) }));

  // Steps
  const stepBars = inRange.map(({ key, day }) => ({ key, label: shortDate(key), value: day.steps ?? 0, tip: fmtDate(key) }));
  const stepDays = inRange.filter(({ day }) => day.steps);
  const avgSteps = stepDays.length ? Math.round(stepDays.reduce((a, { day }) => a + (day.steps ?? 0), 0) / stepDays.length) : 0;
  const goalDays = stepDays.filter(({ day }) => (day.steps ?? 0) >= G.STEP_GOAL).length;

  // Workouts & muscles
  const workoutDays = inRange.filter(({ day }) => day.exercises.length || day.muscles.length);
  const cardioMin = inRange.reduce((a, { day }) => a + G.daySummary(day).cardioMin, 0);
  const muscleCount = new Map<string, number>();
  const lastHit = new Map<string, string>();
  for (const { day } of inRange) {
    for (const m of day.muscles) muscleCount.set(m, (muscleCount.get(m) ?? 0) + 1);
  }
  for (const k of Object.keys(items).sort()) for (const m of G.normalizeDay(items[k]).muscles) lastHit.set(m, k);
  const maxMuscle = Math.max(1, ...muscleCount.values());

  // Exercise progress (all time)
  const names = G.exerciseNames(items).filter((n) => Object.values(items).some((d) => G.normalizeDay(d).exercises.some((e) => e.name === n)));
  const picked = exercise && names.includes(exercise) ? exercise : names[0];
  const sessions = picked
    ? Object.keys(items)
        .sort()
        .flatMap((k) =>
          G.normalizeDay(items[k])
            .exercises.filter((e) => e.name === picked)
            .map((e) => ({ key: k, sets: e.sets, best: G.bestWeight(e.sets), volume: e.sets.reduce((a, s) => a + (s.reps ?? 0) * (s.weight ?? 0), 0) })),
        )
    : [];

  const recent = Object.keys(items)
    .filter((k) => k <= today)
    .sort()
    .reverse()
    .slice(0, 14);

  const daysSince = (k?: string) => (k ? Math.round((fromKey(today).getTime() - fromKey(k).getTime()) / 86_400_000) : null);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/gym" className="text-sm text-accent hover:underline">‹ Back to today</Link>
      <div className="mt-2 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Gym history</h1>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button key={r} onClick={() => setRange(r)} className={`rounded-full border px-3 py-1 text-sm ${range === r ? "border-accent bg-accent text-white" : "border-line bg-card"}`}>
              {r} days
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Workout days", value: workoutDays.length, sub: `of ${range}` },
          { label: "Cardio", value: `${cardioMin} min`, sub: `${range} days` },
          { label: "Avg steps", value: avgSteps.toLocaleString(), sub: `${stepDays.length} days logged` },
          { label: "Step goal hit", value: goalDays, sub: `${G.STEP_GOAL.toLocaleString()}+ steps` },
        ].map((t) => (
          <div key={t.label} className="card px-4 py-3">
            <div className="text-xs text-muted">{t.label}</div>
            <div className="text-2xl font-semibold tabular-nums">{t.value}</div>
            <div className="text-xs text-muted">{t.sub}</div>
          </div>
        ))}
      </div>

      <div className="card mt-4 p-4">
        <div className="font-semibold">Steps per day</div>
        <div className="mb-2 text-xs text-muted">Dashed line: {G.STEP_GOAL.toLocaleString()} goal · click a day to open it</div>
        <BarChart bars={stepBars} unit="steps" goal={G.STEP_GOAL} labelEvery={range === 7 ? 1 : range === 30 ? 5 : 15} onPick={open} />
      </div>

      <div className="card mt-4 p-4">
        <div className="font-semibold">Muscles trained, last {range} days</div>
        <div className="mt-3 space-y-2">
          {G.MUSCLES.map((m) => {
            const n = muscleCount.get(m) ?? 0;
            const since = daysSince(lastHit.get(m));
            return (
              <div key={m} className="flex items-center gap-3 text-sm">
                <span className="w-20 shrink-0">{m}</span>
                <div className="h-3 flex-1 rounded-full bg-track">
                  {n > 0 && <div className="h-3 rounded-full bg-accent" style={{ width: `${(n / maxMuscle) * 100}%` }} />}
                </div>
                <span className="w-8 text-right tabular-nums">{n}×</span>
                <span className="hidden w-32 text-right text-xs text-muted sm:block">
                  {since === null ? "never" : since === 0 ? "today" : `${since} day${since === 1 ? "" : "s"} ago`}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card mt-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">Exercise progress</div>
          {names.length > 0 && (
            <select value={picked} onChange={(e) => setExercise(e.target.value)} className="rounded-md border border-line bg-card px-2 py-1 text-sm">
              {names.map((n) => <option key={n}>{n}</option>)}
            </select>
          )}
        </div>
        {!sessions.length ? (
          <p className="mt-2 text-sm text-faint">Log some exercises to see progress here.</p>
        ) : (
          <>
            {sessions.some((s) => s.best > 0) && (
              <div className="mt-3">
                <div className="mb-1 text-xs text-muted">Heaviest set per session (kg)</div>
                <BarChart
                  bars={sessions.slice(-20).map((s) => ({ key: s.key, label: shortDate(s.key), value: s.best, tip: fmtDate(s.key) }))}
                  unit="kg"
                  labelEvery={sessions.length > 10 ? 3 : 1}
                  onPick={open}
                />
              </div>
            )}
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1 font-semibold">Date</th>
                  <th className="py-1 font-semibold">Sets</th>
                  <th className="py-1 text-right font-semibold">Best</th>
                  <th className="py-1 text-right font-semibold">Volume</th>
                </tr>
              </thead>
              <tbody>
                {[...sessions].reverse().slice(0, 15).map((s) => (
                  <tr key={s.key} onClick={() => open(s.key)} className="cursor-pointer border-t border-line hover:bg-hover">
                    <td className="py-1.5 pr-2 whitespace-nowrap">{fmtDay(s.key, today)}</td>
                    <td className="py-1.5 pr-2 text-muted">{G.fmtSets(s.sets)}</td>
                    <td className="py-1.5 text-right tabular-nums">{s.best ? `${s.best} kg` : "–"}</td>
                    <td className="py-1.5 text-right tabular-nums">{s.volume ? `${Math.round(s.volume)} kg` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      <h2 className="mt-6 mb-2 text-xs font-semibold tracking-wide text-muted">RECENT DAYS</h2>
      <div className="card divide-y divide-line">
        {!recent.length && <p className="px-4 py-3 text-sm text-faint">Nothing logged yet.</p>}
        {recent.map((k) => {
          const d = G.normalizeDay(items[k]);
          const s = G.daySummary(d);
          const bits = [
            d.exercises.length && `${d.exercises.length} exercises · ${s.sets} sets`,
            s.cardioMin && `${s.cardioMin} min cardio`,
            d.steps && `${d.steps.toLocaleString()} steps`,
          ].filter(Boolean);
          return (
            <button key={k} onClick={() => open(k)} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-hover">
              <div>
                <div className="font-medium">{fmtDay(k, today)}</div>
                <div className="text-sm text-muted">{d.muscles.join(", ") || "No muscles tagged"}</div>
              </div>
              <div className="text-right text-xs text-muted">{bits.join(" · ")}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
