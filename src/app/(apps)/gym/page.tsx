"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import DateHeader, { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import NumberInput from "@/components/NumberInput";
import { Kpi, Progress, Section } from "@/components/ui";
import { fromKey, isDateKey, todayKey } from "@/lib/dates";
import * as G from "@/lib/gym";
import type { GymDay } from "@/lib/gym";
import { useDocs } from "@/lib/useDocs";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function GymPage() {
  return (
    <Suspense>
      <GymView />
    </Suspense>
  );
}

function GymView() {
  const router = useRouter();
  const params = useSearchParams();
  const { items, setItem, error, clearError, saving } = useDocs<GymDay>("/api/gym");
  const today = todayKey();
  const qd = params.get("date");
  const date = isDateKey(qd) ? qd : today;

  if (!items) return <p className="text-muted">{error || "Loading…"}</p>;

  const day = G.normalizeDay(items[date]);
  const steps = day.steps ?? 0;
  const go = (d: string) => router.replace(d === today ? "/gym" : `/gym?date=${d}`, { scroll: false });

  const update = (fn: (d: GymDay) => void) => {
    const next = structuredClone(day);
    fn(next);
    setItem(date, G.isEmptyDay(next) ? null : next);
  };
  const toggle = (m: string) =>
    update((d) => void (d.muscles = d.muscles.includes(m) ? d.muscles.filter((x) => x !== m) : [...d.muscles, m]));

  // This week (Mon–Sun) around the selected date
  const week = G.weekOf(date);
  const weekDays = week.map((k) => ({ key: k, muscles: G.normalizeDay(items[k]).muscles }));
  const count = (m: string) => weekDays.filter((d) => d.muscles.includes(m)).length;
  const daysTrained = weekDays.filter((d) => d.muscles.length).length;
  const covered = G.MUSCLES.filter((m) => count(m) > 0);
  const missing = G.MUSCLES.filter((m) => count(m) === 0);

  const lastLabel = (m: string) => {
    const k = G.lastTrained(items, m, date);
    if (!k) return "Not logged yet";
    const n = G.daysBetween(k, date);
    return n === 1 ? "Last: yesterday" : `Last: ${n} days ago`;
  };

  return (
    <div>
      <DateHeader eyebrow="Gym" date={date} today={today} onGo={go} saving={saving}>
        <Link href="/gym/history" className="btn h-9">History</Link>
      </DateHeader>
      <ErrorBanner error={error} onClose={clearError} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label={date === today ? "Today" : "This day"} icon="gym" value={day.muscles.length} unit={day.muscles.length === 1 ? "muscle" : "muscles"} hint={day.muscles.join(" · ") || "Rest day so far"} />
        <Kpi label="This week" icon="calendar" value={daysTrained} unit="/ 7 days" hint={`${covered.length} of ${G.MUSCLES.length} muscles covered`} />
        <div className="col-span-2 lg:col-span-1">
          <Kpi
            label="Steps"
            icon="steps"
            value={steps.toLocaleString("en-IN")}
            goal={G.STEP_GOAL}
            progress={steps}
            hint={steps >= G.STEP_GOAL ? "Minimum reached" : `${(G.STEP_GOAL - steps).toLocaleString("en-IN")} to go`}
          />
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Section className="lg:col-span-2" title="What did you train?" right={<span className="text-xs text-faint">Tap to mark</span>}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {G.MUSCLES.map((m) => {
              const on = day.muscles.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggle(m)}
                  aria-pressed={on}
                  className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition ${on ? "border-accent bg-accent-soft" : "border-line hover:border-faint hover:bg-hover"}`}
                >
                  <span className="flex w-full items-center justify-between">
                    <span className="font-semibold">{m}</span>
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full ${on ? "bg-accent text-white" : "border border-line"}`}>
                      {on && <Icon name="check" size={12} />}
                    </span>
                  </span>
                  <span className={`text-xs ${on ? "text-accent" : "text-muted"}`}>{on ? `${G.MUSCLE_PLAN[m].length} exercises` : lastLabel(m)}</span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Steps">
          <NumberInput value={day.steps} decimals={false} placeholder="0" className="w-full text-lg" aria-label="Steps walked" onChange={(v) => update((d) => void (d.steps = v))} />
          <Progress value={steps} max={G.STEP_GOAL} className="mt-3" />
          <div className="num mt-1.5 flex justify-between text-xs text-muted">
            <span>{Math.min(100, Math.round((steps / G.STEP_GOAL) * 100))}%</span>
            <span>min {G.STEP_GOAL.toLocaleString("en-IN")}</span>
          </div>
        </Section>
      </div>

      {day.muscles.length > 0 && (
        <Section className="mt-3" title="Routine">
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            {G.MUSCLES.filter((m) => day.muscles.includes(m)).map((m) => (
              <div key={m}>
                <div className="mb-1.5 text-sm font-semibold">{m}</div>
                <ol className="space-y-1 text-sm text-muted">
                  {G.MUSCLE_PLAN[m].map((ex, i) => (
                    <li key={ex} className="flex gap-2">
                      <span className="num w-4 shrink-0 text-faint">{i + 1}</span>
                      {ex}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section
        className="mt-3"
        title="This week"
        right={<span className="num text-xs text-muted">{covered.length}/{G.MUSCLES.length} muscles · {daysTrained} days</span>}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <thead>
              <tr>
                <th className="w-24 py-1.5 text-left text-[11px] font-semibold tracking-wider text-faint uppercase">Muscle</th>
                {week.map((k, i) => (
                  <th key={k} className="py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => go(k)}
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${k === date ? "bg-ink text-white" : k === today ? "text-accent" : "text-faint hover:text-ink"}`}
                    >
                      {DOW[i]} <span className="num font-normal">{fromKey(k).getDate()}</span>
                    </button>
                  </th>
                ))}
                <th className="w-12 py-1.5 text-right text-[11px] font-semibold tracking-wider text-faint uppercase">Days</th>
              </tr>
            </thead>
            <tbody>
              {G.MUSCLES.map((m) => {
                const n = count(m);
                return (
                  <tr key={m} className="border-t border-line">
                    <td className={`py-2 font-medium ${n ? "" : "text-muted"}`}>{m}</td>
                    {weekDays.map((d) => (
                      <td key={d.key} className="py-2 text-center">
                        <span
                          title={`${m} · ${d.key}`}
                          className={`mx-auto block h-5 w-5 rounded-md ${d.muscles.includes(m) ? "bg-accent" : d.key > today ? "border border-dashed border-line" : "bg-track"}`}
                        />
                      </td>
                    ))}
                    <td className={`num py-2 text-right font-semibold ${n ? "" : "text-faint"}`}>{n}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 text-sm">
          {missing.length ? (
            <span className="text-muted">
              Not trained yet this week: <span className="font-medium text-ink">{missing.join(", ")}</span>
            </span>
          ) : (
            <span className="font-medium text-accent">Every muscle trained this week.</span>
          )}
        </div>
      </Section>
    </div>
  );
}
