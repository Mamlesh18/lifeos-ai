"use client";

import BarChart from "@/components/BarChart";
import { Kpi, Section } from "@/components/ui";
import { dow, fmtDate, fromKey, shortDate } from "@/lib/dates";
import * as G from "@/lib/gym";
import type { GymDay } from "@/lib/gym";

/** Muscles × Mon–Sun grid with a count per muscle and what's still untrained. */
export function MuscleMatrix({ items, week, selected, today, onOpen, className = "" }: { items: Record<string, GymDay>; week: string[]; selected?: string; today: string; onOpen: (day: string) => void; className?: string }) {
  const weekDays = week.map((k) => ({ key: k, muscles: G.normalizeDay(items[k]).muscles }));
  const count = (m: string) => weekDays.filter((d) => d.muscles.includes(m)).length;
  const daysTrained = weekDays.filter((d) => d.muscles.length).length;
  const covered = G.MUSCLES.filter((m) => count(m) > 0);
  const missing = G.MUSCLES.filter((m) => count(m) === 0);
  const past = week[6] < today;

  return (
    <Section className={className} title="Muscles this week" right={<span className="num text-xs text-muted">{covered.length}/{G.MUSCLES.length} muscles · {daysTrained} days</span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr>
              <th className="w-24 py-1.5 text-left text-[11px] font-semibold tracking-wider text-faint uppercase">Muscle</th>
              {week.map((k) => (
                <th key={k} className="py-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => onOpen(k)}
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${k === selected ? "bg-ink text-white" : k === today ? "text-accent" : "text-faint hover:text-ink"}`}
                  >
                    {dow(k)} <span className="num font-normal">{fromKey(k).getDate()}</span>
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
                        title={`${m} · ${fmtDate(d.key)}`}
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
            {past ? "Missed this week" : "Not trained yet this week"}: <span className="font-medium text-ink">{missing.join(", ")}</span>
          </span>
        ) : (
          <span className="font-medium text-accent">Every muscle trained this week.</span>
        )}
      </div>
    </Section>
  );
}

/** Week summary: training days, muscle coverage, steps vs the 5,000 minimum, and the muscle grid. */
export default function GymWeek({ items, week, today, onOpen }: { items: Record<string, GymDay>; week: string[]; today: string; onOpen: (day: string) => void }) {
  const days = week.map((k) => ({ key: k, d: G.normalizeDay(items[k]) }));
  const trained = days.filter((x) => x.d.muscles.length).length;
  const covered = new Set(days.flatMap((x) => x.d.muscles).filter((m) => (G.MUSCLES as string[]).includes(m))).size;
  const stepDays = days.filter((x) => x.d.steps);
  const totalSteps = stepDays.reduce((a, x) => a + (x.d.steps ?? 0), 0);
  const avgSteps = stepDays.length ? Math.round(totalSteps / stepDays.length) : 0;
  const hit = days.filter((x) => (x.d.steps ?? 0) >= G.STEP_GOAL).length;
  const elapsed = days.filter((x) => x.key <= today).length;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Days trained" icon="gym" value={trained} unit={`/ ${elapsed || 7}`} hint={elapsed < 7 ? `${7 - elapsed} days left this week` : "Full week"} />
        <Kpi label="Muscles covered" icon="check" value={covered} unit={`/ ${G.MUSCLES.length}`} goal={G.MUSCLES.length} progress={covered} />
        <Kpi label="Avg steps" icon="steps" value={avgSteps.toLocaleString("en-IN")} goal={G.STEP_GOAL} progress={avgSteps} tone={avgSteps >= G.STEP_GOAL ? "accent" : "warn"} hint={`${totalSteps.toLocaleString("en-IN")} steps this week`} />
        <Kpi label="Step minimum hit" icon="flame" value={hit} unit={`/ ${elapsed || 7} days`} hint={`${G.STEP_GOAL.toLocaleString("en-IN")}+ steps`} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-5">
        <MuscleMatrix className="lg:col-span-3" items={items} week={week} today={today} onOpen={onOpen} />
        <Section className="lg:col-span-2" title="Steps per day" right={<span className="text-xs text-faint">Dashed: {G.STEP_GOAL.toLocaleString("en-IN")} min</span>}>
          <BarChart bars={days.map((x) => ({ key: x.key, label: dow(x.key), value: x.d.steps ?? 0, tip: fmtDate(x.key) }))} color="#2a78c4" unit="steps" goal={G.STEP_GOAL} goalLabel="min" onPick={onOpen} />
        </Section>
      </div>

      <Section className="mt-3" title="Day by day" pad={false}>
        <div className="divide-y divide-line border-t border-line">
          {days.map(({ key, d }) => (
            <button
              key={key}
              type="button"
              disabled={key > today}
              onClick={() => onOpen(key)}
              className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left sm:px-5 ${key > today ? "text-faint" : "hover:bg-hover"} ${key === today ? "bg-accent-soft/40" : ""}`}
            >
              <span className="w-24 shrink-0 text-sm">
                <span className="font-medium">{dow(key)}</span> <span className="text-muted">{shortDate(key)}</span>
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{d.muscles.length ? d.muscles.join(" · ") : <span className="text-faint">{key > today ? "—" : "Rest"}</span>}</span>
              <span className={`num shrink-0 text-xs ${(d.steps ?? 0) >= G.STEP_GOAL ? "text-accent" : "text-muted"}`}>{d.steps ? `${d.steps.toLocaleString("en-IN")} steps` : ""}</span>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}
