"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import NumberInput from "@/components/NumberInput";
import { addDays, fmtDate, fmtDay, isDateKey, todayKey } from "@/lib/dates";
import * as G from "@/lib/gym";
import type { GymDay } from "@/lib/gym";
import { useDocs } from "@/lib/useDocs";

export default function GymPage() {
  return (
    <Suspense>
      <GymView />
    </Suspense>
  );
}

function Card({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card mt-3 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wide text-muted">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Stat({ value, caption }: { value: string | number; caption: string }) {
  return (
    <div className="text-center">
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{caption}</div>
    </div>
  );
}

const X = ({ onClick, label }: { onClick: () => void; label: string }) => (
  <button type="button" onClick={onClick} aria-label={label} title={label} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm text-[#a9a39a] hover:bg-hover hover:text-danger">
    ✕
  </button>
);

function GymView() {
  const router = useRouter();
  const params = useSearchParams();
  const { items, setItem, error, clearError, saving } = useDocs<GymDay>("/api/gym");
  const today = todayKey();
  const qd = params.get("date");
  const date = isDateKey(qd) ? qd : today;
  const [newName, setNewName] = useState("");
  const [newMuscle, setNewMuscle] = useState("");

  if (!items) return <p className="text-muted">{error || "Loading your workouts…"}</p>;

  const day = G.normalizeDay(items[date]);
  const sum = G.daySummary(day);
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

  const addExercise = (name: string, muscle?: string) => {
    const n = name.trim();
    if (!n) return;
    const m = muscle || newMuscle || G.muscleFor(items, n) || day.muscles[0] || "Full body";
    const prev = G.lastTime(items, n, date);
    update((d) => {
      d.exercises.push({
        id: G.newId(),
        name: n,
        muscle: m,
        sets: prev ? prev.sets.map((s) => ({ ...s })) : [{ reps: null, weight: null }],
      });
      if (!d.muscles.includes(m)) d.muscles.push(m);
    });
    setNewName("");
  };

  // Offer to start from the last session that trained the same muscles.
  const template = (() => {
    if (!day.muscles.length || day.exercises.length) return null;
    const keys = Object.keys(items).filter((k) => k < date).sort().reverse();
    for (const k of keys) {
      const exs = G.normalizeDay(items[k]).exercises.filter((e) => day.muscles.includes(e.muscle));
      if (exs.length) return { date: k, exercises: exs };
    }
    return null;
  })();

  const suggestions = G.exerciseNames(items, newMuscle || undefined);

  return (
    <div className="mx-auto max-w-3xl">
      {/* Date header */}
      <div className="flex items-center gap-2">
        <button className="btn text-lg leading-none" onClick={() => go(addDays(date, -1))} aria-label="Previous day">‹</button>
        <div className="flex-1 text-center">
          <h1 className="text-xl font-semibold">{fmtDay(date, today)}</h1>
          {date !== today && <div className="text-xs text-muted">{fmtDate(date, true)}</div>}
        </div>
        <button className="btn text-lg leading-none" onClick={() => go(addDays(date, 1))} aria-label="Next day">›</button>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-sm">
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => isDateKey(e.target.value) && go(e.target.value)}
          className="rounded-md border border-line bg-card px-2 py-1 text-sm"
        />
        <div className="flex items-center gap-3">
          {date !== today && <button className="font-medium text-accent hover:underline" onClick={() => go(today)}>Today</button>}
          <span className="text-faint">{saving ? "Saving…" : "Saved"}</span>
          <Link href="/gym/history" className="font-medium text-accent hover:underline">History ›</Link>
        </div>
      </div>

      {error && (
        <div className="mt-3 flex justify-between gap-3 rounded-xl bg-[#fbeae6] px-4 py-2 text-sm text-danger">
          <span>{error}</span>
          <button onClick={clearError} aria-label="Dismiss">✕</button>
        </div>
      )}

      {/* Summary */}
      <div className="card mt-3 grid grid-cols-4 px-2 py-3">
        <Stat value={day.exercises.length} caption="exercises" />
        <Stat value={sum.sets} caption="sets" />
        <Stat value={sum.cardioMin ? `${sum.cardioMin}m` : 0} caption="cardio" />
        <Stat value={(day.steps ?? 0).toLocaleString()} caption="steps" />
      </div>

      {/* Muscles */}
      <Card title="MUSCLES TRAINED">
        <div className="flex flex-wrap gap-2">
          {G.MUSCLES.map((m) => {
            const on = day.muscles.includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleMuscle(m)}
                className={`rounded-full border px-3 py-1 text-sm transition ${on ? "border-accent bg-accent text-white" : "border-line bg-card hover:bg-hover"}`}
              >
                {m}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Exercises */}
      <Card title={`EXERCISES · ${day.exercises.length}`} right={sum.volume > 0 && <span className="text-xs text-muted">volume {Math.round(sum.volume).toLocaleString()} kg</span>}>
        {template && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#eef5f0] px-3 py-2 text-sm">
            <span>
              Last {day.muscles.join(" + ")} day was {fmtDay(template.date, today)}: {template.exercises.length} exercise
              {template.exercises.length === 1 ? "" : "s"}
            </span>
            <button
              className="font-semibold text-accent hover:underline"
              onClick={() =>
                update((d) => {
                  d.exercises.push(...template.exercises.map((e) => ({ ...e, id: G.newId(), sets: e.sets.map((s) => ({ ...s })) })));
                })
              }
            >
              Start from it
            </button>
          </div>
        )}

        <div className="space-y-3">
          {day.exercises.map((ex, ei) => {
            const prev = G.lastTime(items, ex.name, date);
            return (
              <div key={ex.id} className="rounded-xl border border-line p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{ex.name}</div>
                    <div className="text-xs text-muted">
                      {ex.muscle}
                      {prev && ` · last time ${fmtDay(prev.date, today)}: ${G.fmtSets(prev.sets)}`}
                    </div>
                  </div>
                  <X label="Remove exercise" onClick={() => update((d) => void d.exercises.splice(ei, 1))} />
                </div>
                <div className="mt-2 space-y-1.5">
                  {ex.sets.map((s, si) => (
                    <div key={si} className="flex items-center gap-2 text-sm">
                      <span className="w-12 text-muted">Set {si + 1}</span>
                      <NumberInput
                        value={s.reps}
                        decimals={false}
                        placeholder="0"
                        aria-label={`Set ${si + 1} reps`}
                        className="w-16"
                        onChange={(v) => update((d) => void (d.exercises[ei].sets[si].reps = v))}
                      />
                      <span className="text-muted">reps ×</span>
                      <NumberInput
                        value={s.weight}
                        placeholder="–"
                        aria-label={`Set ${si + 1} weight in kg`}
                        className="w-20"
                        onChange={(v) => update((d) => void (d.exercises[ei].sets[si].weight = v))}
                      />
                      <span className="text-muted">kg</span>
                      <span className="flex-1" />
                      {ex.sets.length > 1 && (
                        <X label="Remove set" onClick={() => update((d) => void d.exercises[ei].sets.splice(si, 1))} />
                      )}
                    </div>
                  ))}
                </div>
                <button
                  className="mt-2 text-sm font-medium text-accent hover:underline"
                  onClick={() =>
                    update((d) => {
                      const sets = d.exercises[ei].sets;
                      sets.push({ ...(sets[sets.length - 1] ?? { reps: null, weight: null }) });
                    })
                  }
                >
                  + Add set
                </button>
              </div>
            );
          })}
        </div>

        <form
          className={`flex flex-wrap gap-2 ${day.exercises.length ? "mt-3" : ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            addExercise(newName);
          }}
        >
          <select value={newMuscle} onChange={(e) => setNewMuscle(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-2 text-sm" aria-label="Muscle group">
            <option value="">Any muscle</option>
            {G.MUSCLES.map((m) => <option key={m}>{m}</option>)}
          </select>
          <input
            list="exercise-names"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Add exercise (e.g. Bench press)"
            className="input min-w-0 flex-1"
          />
          <datalist id="exercise-names">
            {suggestions.map((n) => <option key={n} value={n} />)}
          </datalist>
          <button className="btn-primary" disabled={!newName.trim()}>Add</button>
        </form>
        <p className="mt-2 text-xs text-faint">Sets are pre-filled from the last time you did that exercise. Weight is optional.</p>
      </Card>

      {/* Cardio */}
      <Card
        title="CARDIO"
        right={sum.distance > 0 && <span className="text-xs text-muted">{Math.round(sum.distance * 100) / 100} km</span>}
      >
        <div className="space-y-2">
          {day.cardio.map((c, ci) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
              <select
                value={c.type}
                onChange={(e) => update((d) => void (d.cardio[ci].type = e.target.value))}
                className="rounded-md border border-line bg-card px-2 py-1"
                aria-label="Cardio type"
              >
                {G.CARDIO_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <NumberInput value={c.minutes} decimals={false} placeholder="0" className="w-16" aria-label="Minutes" onChange={(v) => update((d) => void (d.cardio[ci].minutes = v))} />
              <span className="text-muted">min</span>
              <NumberInput value={c.distance} placeholder="–" className="w-16" aria-label="Distance in km" onChange={(v) => update((d) => void (d.cardio[ci].distance = v))} />
              <span className="text-muted">km</span>
              <span className="flex-1" />
              <X label="Remove cardio" onClick={() => update((d) => void d.cardio.splice(ci, 1))} />
            </div>
          ))}
        </div>
        <button
          className={`text-sm font-medium text-accent hover:underline ${day.cardio.length ? "mt-3" : ""}`}
          onClick={() =>
            update((d) => void d.cardio.push({ id: G.newId(), type: d.cardio.at(-1)?.type ?? "Treadmill", minutes: null, distance: null }))
          }
        >
          + Add cardio
        </button>
      </Card>

      {/* Steps */}
      <Card title="STEPS">
        <div className="flex items-center gap-3">
          <NumberInput
            value={day.steps}
            decimals={false}
            placeholder="0"
            className="w-32 text-lg"
            aria-label="Steps walked"
            onChange={(v) => update((d) => void (d.steps = v))}
          />
          <span className="text-sm text-muted">of {G.STEP_GOAL.toLocaleString()} goal</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.min(100, ((day.steps ?? 0) / G.STEP_GOAL) * 100)}%` }} />
        </div>
      </Card>

      {/* Notes */}
      <Card title="NOTES">
        <textarea
          value={day.notes}
          onChange={(e) => update((d) => void (d.notes = e.target.value))}
          rows={2}
          placeholder="How did it feel? Any pain, PRs, energy level…"
          className="input text-sm"
        />
      </Card>
    </div>
  );
}
