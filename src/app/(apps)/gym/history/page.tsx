"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import BarChart from "@/components/BarChart";
import { Kpi, PageHeader, Progress, Section } from "@/components/ui";
import { addDays, fmtDate, fmtDay, shortDate, todayKey } from "@/lib/dates";
import * as G from "@/lib/gym";
import type { GymDay } from "@/lib/gym";
import { useDocs } from "@/lib/useDocs";

const RANGES = [7, 30, 90] as const;

export default function GymHistoryPage() {
  const router = useRouter();
  const { items, error } = useDocs<GymDay>("/api/gym");
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);

  if (!items) return <p className="text-muted">{error || "Loading…"}</p>;

  const today = todayKey();
  const open = (d: string) => router.push(d === today ? "/gym" : `/gym?date=${d}`);
  const inRange = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1)).map((k) => ({ key: k, day: G.normalizeDay(items[k]) }));

  const stepBars = inRange.map(({ key, day }) => ({ key, label: shortDate(key), value: day.steps ?? 0, tip: fmtDate(key) }));
  const stepDays = inRange.filter(({ day }) => day.steps);
  const avgSteps = stepDays.length ? Math.round(stepDays.reduce((a, { day }) => a + (day.steps ?? 0), 0) / stepDays.length) : 0;
  const goalDays = stepDays.filter(({ day }) => (day.steps ?? 0) >= G.STEP_GOAL).length;
  const workoutDays = inRange.filter(({ day }) => day.muscles.length).length;

  const muscleCount = new Map<string, number>();
  for (const { day } of inRange) for (const m of day.muscles) muscleCount.set(m, (muscleCount.get(m) ?? 0) + 1);
  const maxMuscle = Math.max(1, ...muscleCount.values());

  const recent = Object.keys(items)
    .filter((k) => k <= today)
    .sort()
    .reverse()
    .slice(0, 14);

  return (
    <div>
      <PageHeader
        eyebrow="Gym"
        title="History"
        actions={
          <>
            <div className="flex rounded-lg bg-track p-0.5 text-sm">
              {RANGES.map((r) => (
                <button key={r} onClick={() => setRange(r)} className={`rounded-md px-3 py-1.5 font-medium ${range === r ? "bg-card text-ink shadow-sm" : "text-muted"}`}>
                  {r}d
                </button>
              ))}
            </div>
            <Link href="/gym" className="btn">Back to today</Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Workout days" icon="gym" value={workoutDays} unit={`/ ${range}`} hint={`${Math.round((workoutDays / range) * 70) / 10} per week`} />
        <Kpi label="Avg steps" icon="steps" value={avgSteps.toLocaleString("en-IN")} hint={`${stepDays.length} days logged`} />
        <div className="col-span-2 lg:col-span-1">
          <Kpi label="Step minimum hit" icon="check" value={goalDays} unit="days" hint={`${G.STEP_GOAL.toLocaleString("en-IN")}+ steps`} />
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Section className="lg:col-span-2" title="Steps per day" right={<span className="text-xs text-faint">Dashed: {G.STEP_GOAL.toLocaleString("en-IN")} min</span>}>
          <BarChart bars={stepBars} color="#2a78c4" unit="steps" goal={G.STEP_GOAL} goalLabel="min" labelEvery={range === 7 ? 1 : range === 30 ? 5 : 15} onPick={open} />
        </Section>

        <Section title={`Muscles · ${range} days`}>
          <div className="space-y-2.5">
            {G.MUSCLES.map((m) => {
              const n = muscleCount.get(m) ?? 0;
              const last = G.lastTrained(items, m, addDays(today, 1));
              const since = last ? G.daysBetween(last, today) : null;
              return (
                <div key={m}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium">{m}</span>
                    <span className="num text-xs text-muted">
                      {n}× · {since === null ? "never" : since === 0 ? "today" : `${since}d ago`}
                    </span>
                  </div>
                  <Progress value={n} max={maxMuscle} className="mt-1" />
                </div>
              );
            })}
          </div>
        </Section>
      </div>

      <Section className="mt-3" title="Recent days" pad={false}>
        <div className="divide-y divide-line border-t border-line">
          {!recent.length && <p className="px-5 py-3 text-sm text-faint">Nothing logged yet.</p>}
          {recent.map((k) => {
            const d = G.normalizeDay(items[k]);
            return (
              <button key={k} onClick={() => open(k)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-hover sm:px-5">
                <div>
                  <div className="font-medium">{fmtDay(k, today)}</div>
                  <div className="text-sm text-muted">{d.muscles.join(", ") || "Rest"}</div>
                </div>
                {d.steps ? <span className="num text-xs text-muted">{d.steps.toLocaleString("en-IN")} steps</span> : null}
              </button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
