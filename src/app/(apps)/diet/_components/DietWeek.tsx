"use client";

import BarChart from "@/components/BarChart";
import { Kpi, Section } from "@/components/ui";
import { dow, fmtDate, shortDate } from "@/lib/dates";
import * as D from "@/lib/diet";
import type { DietDay, Goals } from "@/lib/diet";

/** Week summary for the diet log: averages vs goals, daily calories/protein, and a day-by-day table. */
export default function DietWeek({ week, days, goals, today, onOpen }: { week: string[]; days: Record<string, DietDay>; goals: Goals; today: string; onOpen: (day: string) => void }) {
  const rows = week.map((k) => {
    const d = D.normalizeDay(days[k]);
    return { key: k, logged: d.entries.length > 0, future: k > today, t: D.totals(d.entries) };
  });
  const logged = rows.filter((r) => r.logged);
  const n = logged.length;
  const avg = (key: D.NutrientKey) => (n ? Math.round((logged.reduce((a, r) => a + r.t[key], 0) / n) * 10) / 10 : 0);
  const kcalGoal = goals.kcal ?? D.DEFAULT_GOALS.kcal!;
  const proteinGoal = goals.protein ?? D.DEFAULT_GOALS.protein!;
  const kcalTotal = logged.reduce((a, r) => a + r.t.kcal, 0);
  const budget = kcalGoal * rows.filter((r) => !r.future).length;
  const kcalOk = logged.filter((r) => r.t.kcal <= kcalGoal).length;
  const proteinOk = logged.filter((r) => r.t.protein >= proteinGoal).length;
  const bothOk = logged.filter((r) => r.t.kcal <= kcalGoal && r.t.protein >= proteinGoal).length;

  const bars = (key: D.NutrientKey) => rows.map((r) => ({ key: r.key, label: dow(r.key), value: Math.round(r.t[key]), tip: fmtDate(r.key) }));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Avg calories"
          icon="flame"
          value={Math.round(avg("kcal")).toLocaleString("en-IN")}
          unit="kcal"
          goal={kcalGoal}
          progress={avg("kcal")}
          tone={avg("kcal") > kcalGoal ? "danger" : "accent"}
          hint={n ? `${kcalOk} of ${n} days within goal` : "Nothing logged this week"}
        />
        <Kpi
          label="Avg protein"
          icon="protein"
          value={avg("protein")}
          unit="g"
          goal={proteinGoal}
          progress={avg("protein")}
          tone={avg("protein") >= proteinGoal ? "accent" : "warn"}
          hint={n ? `${proteinOk} of ${n} days hit ${proteinGoal} g` : "—"}
        />
        <Kpi
          label="Week's calories"
          icon="list"
          value={Math.round(kcalTotal).toLocaleString("en-IN")}
          goal={budget || null}
          progress={kcalTotal}
          tone={kcalTotal > budget ? "danger" : "accent"}
          hint={budget ? (kcalTotal > budget ? `${Math.round(kcalTotal - budget).toLocaleString("en-IN")} over budget` : `${Math.round(budget - kcalTotal).toLocaleString("en-IN")} under budget`) : "Week hasn't started"}
        />
        <Kpi label="Days on target" icon="check" value={bothOk} unit={`/ ${n || 0} logged`} hint="Calories within goal and protein hit" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section title="Calories per day" right={<span className="text-xs text-faint">Dashed: {kcalGoal.toLocaleString("en-IN")} goal</span>}>
          <BarChart bars={bars("kcal")} color="#e8833a" unit="kcal" goal={kcalGoal} goalLabel="goal" onPick={onOpen} />
        </Section>
        <Section title="Protein per day" right={<span className="text-xs text-faint">Dashed: {proteinGoal} g goal</span>}>
          <BarChart bars={bars("protein")} color="#2a78c4" unit="g" goal={proteinGoal} goalLabel="goal" onPick={onOpen} />
        </Section>
      </div>

      <section className="card mt-3 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="text-[11px] font-semibold tracking-wider text-faint uppercase">
              <th className="px-4 py-2.5 text-left sm:px-5">Day</th>
              <th className="px-2 py-2.5 text-right">Calories</th>
              <th className="px-2 py-2.5 text-right">Protein</th>
              <th className="px-2 py-2.5 text-right">Carbs</th>
              <th className="px-2 py-2.5 text-right">Fat</th>
              <th className="px-4 py-2.5 text-right sm:px-5">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const kOk = r.t.kcal <= kcalGoal;
              const pOk = r.t.protein >= proteinGoal;
              return (
                <tr key={r.key} onClick={() => !r.future && onOpen(r.key)} className={`border-t border-line ${r.future ? "text-faint" : "cursor-pointer hover:bg-hover"} ${r.key === today ? "bg-accent-soft/40" : ""}`}>
                  <td className="px-4 py-2.5 sm:px-5">
                    <span className="font-medium">{dow(r.key)}</span> <span className="text-muted">{shortDate(r.key)}</span>
                    {r.key === today && <span className="ml-1.5 text-xs font-medium text-accent">Today</span>}
                  </td>
                  {r.logged ? (
                    <>
                      <td className={`num px-2 py-2.5 text-right font-semibold ${kOk ? "" : "text-danger"}`}>{Math.round(r.t.kcal).toLocaleString("en-IN")}</td>
                      <td className={`num px-2 py-2.5 text-right ${pOk ? "text-accent" : ""}`}>{Math.round(r.t.protein)} g</td>
                      <td className="num px-2 py-2.5 text-right text-muted">{Math.round(r.t.carbs)} g</td>
                      <td className="num px-2 py-2.5 text-right text-muted">{Math.round(r.t.fat)} g</td>
                      <td className="px-4 py-2.5 text-right sm:px-5">
                        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${kOk && pOk ? "bg-accent-soft text-accent" : kOk || pOk ? "bg-warn-soft text-warn" : "bg-danger-soft text-danger"}`}>
                          {kOk && pOk ? "On target" : !kOk ? `+${Math.round(r.t.kcal - kcalGoal)} kcal` : `${Math.round(proteinGoal - r.t.protein)} g protein short`}
                        </span>
                      </td>
                    </>
                  ) : (
                    <td colSpan={5} className="px-4 py-2.5 text-right text-xs text-faint sm:px-5">{r.future ? "—" : "Not logged"}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
