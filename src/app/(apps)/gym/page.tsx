"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import DateHeader, { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import NumberInput from "@/components/NumberInput";
import { Kpi, Progress, RemoveButton, Section } from "@/components/ui";
import { fmtDay, isDateKey, todayKey } from "@/lib/dates";
import * as G from "@/lib/gym";
import type { GymDay, Plan } from "@/lib/gym";
import { useDocs } from "@/lib/useDocs";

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
  const plansDoc = useDocs<Plan>("/api/gym/plans");
  const today = todayKey();
  const qd = params.get("date");
  const date = isDateKey(qd) ? qd : today;
  const [newName, setNewName] = useState("");
  const [newMuscle, setNewMuscle] = useState("");

  if (!items || !plansDoc.items) return <p className="text-muted">{error || plansDoc.error || "Loading your workouts…"}</p>;

  const plans = Object.keys(plansDoc.items).length ? plansDoc.items : G.DEFAULT_PLANS;
  const planList = Object.entries(plans).sort((a, b) => a[1].order - b[1].order);
  const day = G.normalizeDay(items[date]);
  const sum = G.daySummary(day);
  const steps = day.steps ?? 0;
  const go = (d: string) => router.replace(d === today ? "/gym" : `/gym?date=${d}`, { scroll: false });

  const update = (fn: (d: GymDay) => void) => {
    const next = structuredClone(day);
    fn(next);
    setItem(date, G.isEmptyDay(next) ? null : next);
  };

  const toggleMuscle = (m: string) =>
    update((d) => {
      d.muscles = d.muscles.includes(m) ? d.muscles.filter((x) => x !== m) : [...d.muscles, m];
    });

  const startPlan = (plan: Plan) =>
    update((d) => {
      const have = new Set(d.exercises.map((e) => e.name.toLowerCase()));
      d.exercises.push(...G.exercisesFromPlan(items, plan, date).filter((e) => !have.has(e.name.toLowerCase())));
      for (const m of G.planMuscles(plan)) if (!d.muscles.includes(m)) d.muscles.push(m);
    });

  const addExercise = (name: string) => {
    const n = name.trim();
    if (!n) return;
    const m = newMuscle || G.muscleFor(items, n) || day.muscles[0] || "Full body";
    const prev = G.lastTime(items, n, date);
    update((d) => {
      d.exercises.push({ id: G.newId(), name: n, muscle: m, sets: prev ? prev.sets.map((s) => ({ ...s })) : [{ reps: null, weight: null }] });
      if (!d.muscles.includes(m)) d.muscles.push(m);
    });
    setNewName("");
  };

  const suggestions = G.exerciseNames(items, newMuscle || undefined);
  const planUsed = (p: Plan) => p.items.some((i) => i.name.trim()) && p.items.filter((i) => i.name.trim()).every((i) => day.exercises.some((e) => e.name.toLowerCase() === i.name.toLowerCase()));

  return (
    <div>
      <DateHeader eyebrow="Gym" date={date} today={today} onGo={go} saving={saving || plansDoc.saving}>
        <Link href="/gym/plans" className="btn h-9">Plans</Link>
        <Link href="/gym/history" className="btn h-9">History</Link>
      </DateHeader>
      <ErrorBanner error={error || plansDoc.error} onClose={() => { clearError(); plansDoc.clearError(); }} />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Exercises" icon="gym" value={day.exercises.length} hint={day.muscles.length ? day.muscles.join(" · ") : "No muscles picked"} />
        <Kpi label="Working sets" icon="list" value={sum.sets} hint={sum.volume > 0 ? `${Math.round(sum.volume).toLocaleString("en-IN")} kg volume` : "Log reps and weight"} />
        <Kpi label="Cardio" icon="flame" value={sum.cardioMin} unit="min" hint={sum.distance > 0 ? `${Math.round(sum.distance * 100) / 100} km` : "No cardio yet"} />
        <Kpi
          label="Steps"
          icon="steps"
          value={steps.toLocaleString("en-IN")}
          goal={G.STEP_GOAL}
          progress={steps}
          hint={steps >= G.STEP_GOAL ? "Minimum reached" : `${(G.STEP_GOAL - steps).toLocaleString("en-IN")} to go`}
        />
      </div>

      {/* Plans */}
      <Section
        className="mt-3"
        title="Start a plan"
        right={<Link href="/gym/plans" className="btn-ghost">Edit plans <Icon name="chevronRight" size={14} /></Link>}
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {planList.map(([id, p]) => {
            const used = planUsed(p);
            const totalSets = p.items.reduce((a, i) => a + i.sets, 0);
            return (
              <button
                key={id}
                type="button"
                disabled={used}
                onClick={() => startPlan(p)}
                className={`group flex items-center gap-3 rounded-lg border p-3 text-left transition ${used ? "border-accent/30 bg-accent-soft" : "border-line hover:border-accent hover:bg-accent-soft/50"}`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${used ? "bg-accent text-white" : "bg-track text-muted group-hover:bg-accent group-hover:text-white"}`}>
                  <Icon name={used ? "check" : "play"} size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="num block text-xs text-muted">
                    {p.items.length} exercises · {totalSets} sets · {G.planMuscles(p).join(", ")}
                  </span>
                </span>
                {used && <span className="text-xs font-medium text-accent">Added</span>}
              </button>
            );
          })}
        </div>
      </Section>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        {/* Exercises */}
        <Section
          className="lg:col-span-2"
          title={`Exercises · ${day.exercises.length}`}
          right={sum.volume > 0 && <span className="num text-xs text-muted">{Math.round(sum.volume).toLocaleString("en-IN")} kg volume</span>}
        >
          {!day.exercises.length && (
            <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
              Start a plan above, or add exercises one by one below.
            </div>
          )}
          <div className="space-y-3">
            {day.exercises.map((ex, ei) => {
              const prev = G.lastTime(items, ex.name, date);
              return (
                <div key={ex.id} className="rounded-lg border border-line">
                  <div className="flex items-start gap-2 border-b border-line bg-hover/50 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{ex.name}</span>
                        <span className="rounded-md bg-track px-1.5 py-0.5 text-[11px] font-medium text-muted">{ex.muscle}</span>
                      </div>
                      {prev && <div className="num mt-0.5 text-xs text-muted">Last {fmtDay(prev.date, today).toLowerCase()}: {G.fmtSets(prev.sets)}</div>}
                    </div>
                    <RemoveButton label="Remove exercise" onClick={() => update((d) => void d.exercises.splice(ei, 1))} />
                  </div>
                  <div className="px-3 py-2">
                    <div className="grid grid-cols-[2.5rem_1fr_1fr_1.75rem] items-center gap-2 pb-1 text-[11px] font-semibold tracking-wider text-faint uppercase">
                      <span>Set</span>
                      <span>Reps</span>
                      <span>Kg</span>
                      <span />
                    </div>
                    {ex.sets.map((s, si) => (
                      <div key={si} className="grid grid-cols-[2.5rem_1fr_1fr_1.75rem] items-center gap-2 py-1">
                        <span className="num text-sm text-muted">{si + 1}</span>
                        <NumberInput value={s.reps} decimals={false} placeholder="0" aria-label={`Set ${si + 1} reps`} className="w-full max-w-24" onChange={(v) => update((d) => void (d.exercises[ei].sets[si].reps = v))} />
                        <NumberInput value={s.weight} placeholder="–" aria-label={`Set ${si + 1} weight in kg`} className="w-full max-w-24" onChange={(v) => update((d) => void (d.exercises[ei].sets[si].weight = v))} />
                        {ex.sets.length > 1 ? <RemoveButton label="Remove set" onClick={() => update((d) => void d.exercises[ei].sets.splice(si, 1))} /> : <span />}
                      </div>
                    ))}
                    <button
                      className="btn-ghost mt-1 -ml-2"
                      onClick={() =>
                        update((d) => {
                          const sets = d.exercises[ei].sets;
                          sets.push({ ...(sets[sets.length - 1] ?? { reps: null, weight: null }) });
                        })
                      }
                    >
                      <Icon name="plus" size={14} /> Add set
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addExercise(newName);
            }}
          >
            <select value={newMuscle} onChange={(e) => setNewMuscle(e.target.value)} className="input w-auto" aria-label="Muscle group">
              <option value="">Any muscle</option>
              {G.MUSCLES.map((m) => <option key={m}>{m}</option>)}
            </select>
            <input list="exercise-names" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add exercise, e.g. Bench press" className="input min-w-0 flex-1" />
            <datalist id="exercise-names">
              {suggestions.map((n) => <option key={n} value={n} />)}
            </datalist>
            <button className="btn-primary" disabled={!newName.trim()}>Add</button>
          </form>
          <p className="mt-2 text-xs text-faint">Weights are pre-filled from the last time you did each exercise.</p>
        </Section>

        {/* Side column */}
        <div className="space-y-3">
          <Section title="Steps">
            <div className="flex items-center gap-2">
              <NumberInput value={day.steps} decimals={false} placeholder="0" className="w-full text-lg" aria-label="Steps walked" onChange={(v) => update((d) => void (d.steps = v))} />
            </div>
            <Progress value={steps} max={G.STEP_GOAL} className="mt-3" />
            <div className="num mt-1.5 flex justify-between text-xs text-muted">
              <span>{Math.min(100, Math.round((steps / G.STEP_GOAL) * 100))}%</span>
              <span>min {G.STEP_GOAL.toLocaleString("en-IN")}</span>
            </div>
          </Section>

          <Section title="Muscles trained">
            <div className="flex flex-wrap gap-1.5">
              {G.MUSCLES.map((m) => (
                <button key={m} type="button" onClick={() => toggleMuscle(m)} className={day.muscles.includes(m) ? "chip-on" : "chip"}>
                  {m}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Cardio" right={sum.distance > 0 && <span className="num text-xs text-muted">{Math.round(sum.distance * 100) / 100} km</span>}>
            <div className="space-y-2">
              {day.cardio.map((c, ci) => (
                <div key={c.id} className="rounded-lg border border-line p-2">
                  <div className="flex items-center gap-2">
                    <select value={c.type} onChange={(e) => update((d) => void (d.cardio[ci].type = e.target.value))} className="input flex-1 py-1.5" aria-label="Cardio type">
                      {G.CARDIO_TYPES.map((t) => <option key={t}>{t}</option>)}
                    </select>
                    <RemoveButton label="Remove cardio" onClick={() => update((d) => void d.cardio.splice(ci, 1))} />
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-sm">
                    <NumberInput value={c.minutes} decimals={false} placeholder="0" className="w-16" aria-label="Minutes" onChange={(v) => update((d) => void (d.cardio[ci].minutes = v))} />
                    <span className="text-muted">min</span>
                    <NumberInput value={c.distance} placeholder="–" className="w-16" aria-label="Distance in km" onChange={(v) => update((d) => void (d.cardio[ci].distance = v))} />
                    <span className="text-muted">km</span>
                  </div>
                </div>
              ))}
            </div>
            <button
              className={`btn-ghost -ml-2 ${day.cardio.length ? "mt-2" : ""}`}
              onClick={() => update((d) => void d.cardio.push({ id: G.newId(), type: d.cardio.at(-1)?.type ?? "Treadmill", minutes: null, distance: null }))}
            >
              <Icon name="plus" size={14} /> Add cardio
            </button>
          </Section>

          <Section title="Notes">
            <textarea value={day.notes} onChange={(e) => update((d) => void (d.notes = e.target.value))} rows={3} placeholder="Energy, PRs, any pain…" className="input" />
          </Section>
        </div>
      </div>
    </div>
  );
}
