"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import DateHeader, { ErrorBanner } from "@/components/DateHeader";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { addDays, fmtDay, isDateKey, todayKey } from "@/lib/dates";
import * as D from "@/lib/diet";
import type { DietDay, Entry, Food, Goals, Meal } from "@/lib/diet";
import { useDocs } from "@/lib/useDocs";
import AddFoodDialog from "./_components/AddFoodDialog";
import FoodForm, { type FoodFormValue } from "./_components/FoodForm";
import GoalsDialog from "./_components/GoalsDialog";

export default function DietPage() {
  return (
    <Suspense>
      <DietView />
    </Suspense>
  );
}

function MacroBar({ label, value, goal, unit, color }: { label: string; value: number; goal: number | null; unit: string; color: string }) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  const over = goal !== null && value > goal;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
          {label}
        </span>
        <span className="tabular-nums">
          <span className="font-semibold">{value.toLocaleString()}</span>
          <span className="text-muted">
            {goal ? ` / ${goal.toLocaleString()}` : ""} {unit}
          </span>
        </span>
      </div>
      {goal ? (
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
        </div>
      ) : null}
      {over && <div className="mt-0.5 text-right text-xs text-muted">{Math.round((value - goal!) * 10) / 10} {unit} over</div>}
    </div>
  );
}

function DietView() {
  const router = useRouter();
  const params = useSearchParams();
  const days = useDocs<DietDay>("/api/diet/days");
  const foods = useDocs<Food>("/api/diet/foods");
  const goalsDoc = useDocs<Goals>("/api/diet/goals");
  const today = todayKey();
  const qd = params.get("date");
  const date = isDateKey(qd) ? qd : today;
  const [adding, setAdding] = useState<Meal | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);

  const error = days.error || foods.error || goalsDoc.error;
  if (!days.items || !foods.items || !goalsDoc.items) return <p className="text-muted">{error || "Loading your diet log…"}</p>;

  const allDays = days.items;
  const foodMap = foods.items;
  const goals = { ...D.EMPTY_GOALS, ...goalsDoc.items.goals };
  const hasGoals = D.NUTRIENTS.some((n) => goals[n.key]);
  const day = D.normalizeDay(allDays[date]);
  const tot = D.totals(day.entries);
  const yesterday = D.normalizeDay(allDays[addDays(date, -1)]);
  const go = (d: string) => router.replace(d === today ? "/diet" : `/diet?date=${d}`, { scroll: false });

  const update = (fn: (d: DietDay) => void) => {
    const next = structuredClone(day);
    fn(next);
    days.setItem(date, next.entries.length ? next : null);
  };

  const touchFood = (id: string) => {
    const f = foodMap[id];
    if (f) foods.setItem(id, { ...f, uses: f.uses + 1, lastUsed: new Date().toISOString() });
  };

  const addFromFood = (meal: Meal, foodId: string) => {
    const f = foodMap[foodId];
    if (!f) return;
    update((d) => void d.entries.push({ id: D.newId(), meal, name: f.name, serving: f.serving, servings: 1, per: { ...f.per }, foodId }));
    touchFood(foodId);
  };

  const addNew = (meal: Meal, v: FoodFormValue, remember: boolean) => {
    let foodId: string | undefined;
    if (remember) {
      // Reuse a saved food with the same name instead of creating a duplicate.
      foodId = Object.keys(foodMap).find((k) => foodMap[k].name.toLowerCase() === v.name.toLowerCase()) ?? D.newId();
      const prev = foodMap[foodId];
      foods.setItem(foodId, { name: v.name, serving: v.serving, per: v.per, uses: (prev?.uses ?? 0) + 1, lastUsed: new Date().toISOString() });
    }
    update((d) => void d.entries.push({ id: D.newId(), meal, name: v.name, serving: v.serving, servings: v.servings, per: v.per, foodId }));
  };

  const copyYesterday = (meal: Meal) => {
    const items = yesterday.entries.filter((e) => e.meal === meal);
    update((d) => void d.entries.push(...items.map((e) => ({ ...structuredClone(e), id: D.newId() }))));
    for (const e of items) if (e.foodId) touchFood(e.foodId);
  };

  const kcalGoal = goals.kcal;
  const kcalLeft = kcalGoal ? kcalGoal - tot.kcal : null;

  return (
    <div className="mx-auto max-w-3xl">
      <DateHeader date={date} today={today} onGo={go} saving={days.saving || foods.saving || goalsDoc.saving}>
        <Link href="/diet/foods" className="font-medium text-accent hover:underline">My foods</Link>
        <Link href="/diet/history" className="font-medium text-accent hover:underline">History ›</Link>
      </DateHeader>
      <ErrorBanner
        error={error}
        onClose={() => {
          days.clearError();
          foods.clearError();
          goalsDoc.clearError();
        }}
      />

      {/* Summary */}
      <section className="card mt-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-3xl font-semibold tabular-nums">
              {tot.kcal.toLocaleString()}
              <span className="text-base font-normal text-muted"> {kcalGoal ? `/ ${kcalGoal.toLocaleString()} ` : ""}kcal</span>
            </div>
            {kcalLeft !== null && (
              <div className={`text-sm ${kcalLeft < 0 ? "text-danger" : "text-muted"}`}>
                {kcalLeft >= 0 ? `${kcalLeft.toLocaleString()} kcal left` : `${(-kcalLeft).toLocaleString()} kcal over`}
              </div>
            )}
          </div>
          <button className="btn" onClick={() => setGoalsOpen(true)}>{hasGoals ? "Goals" : "Set goals"}</button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {D.NUTRIENTS.slice(1).map((n) => (
            <MacroBar key={n.key} label={n.label} value={tot[n.key]} goal={goals[n.key]} unit={n.unit} color={n.color} />
          ))}
        </div>
        {kcalGoal ? (
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-track" aria-label="Calories vs goal">
            <div className={`h-full rounded-full ${tot.kcal > kcalGoal ? "bg-danger" : "bg-accent"}`} style={{ width: `${Math.min(100, (tot.kcal / kcalGoal) * 100)}%` }} />
          </div>
        ) : null}
      </section>

      {/* Meals */}
      {D.MEALS.map((meal) => {
        const entries = day.entries.filter((e) => e.meal === meal);
        const mt = D.totals(entries);
        const yCount = yesterday.entries.filter((e) => e.meal === meal).length;
        return (
          <section key={meal} className="card mt-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{meal}</h2>
              <span className="text-sm text-muted tabular-nums">
                {mt.kcal ? `${mt.kcal.toLocaleString()} kcal · ${mt.protein} g protein` : ""}
              </span>
            </div>
            <div className="mt-2 divide-y divide-line">
              {entries.map((e) => {
                const et = D.entryTotals(e);
                const idx = day.entries.indexOf(e);
                return (
                  <div key={e.id} className="flex items-center gap-2 py-2 text-sm">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(e)} title="Edit">
                      <div className="truncate">{e.name}</div>
                      <div className="text-xs text-muted">
                        {e.serving} · {et.protein} g P
                        {e.per.carbs !== null ? ` · ${et.carbs} g C` : ""}
                        {e.per.fat !== null ? ` · ${et.fat} g F` : ""}
                      </div>
                    </button>
                    <NumberInput
                      value={e.servings}
                      aria-label={`Servings of ${e.name}`}
                      className="w-14"
                      onChange={(v) => v && update((d) => void (d.entries[idx].servings = v))}
                    />
                    <span className="text-xs text-muted">×</span>
                    <span className="w-16 text-right tabular-nums">{et.kcal} kcal</span>
                    <button
                      onClick={() => update((d) => void d.entries.splice(idx, 1))}
                      aria-label={`Remove ${e.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#a9a39a] hover:bg-hover hover:text-danger"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
              <button className="font-medium text-accent hover:underline" onClick={() => setAdding(meal)}>+ Add food</button>
              {!entries.length && yCount > 0 && (
                <button className="text-muted hover:text-accent hover:underline" onClick={() => copyYesterday(meal)}>
                  Same as {fmtDay(addDays(date, -1), today).toLowerCase()} ({yCount} item{yCount === 1 ? "" : "s"})
                </button>
              )}
            </div>
          </section>
        );
      })}

      {adding && (
        <AddFoodDialog meal={adding} foods={foodMap} onPick={addFromFood} onCreate={addNew} onClose={() => setAdding(null)} />
      )}

      {editing && (
        <Modal title="Edit food" onClose={() => setEditing(null)}>
          <FoodForm
            initial={editing}
            submitLabel="Save"
            showRemember={!!editing.foodId && !!foodMap[editing.foodId]}
            rememberLabel="Also update my saved food"
            onSubmit={(v, alsoFood) => {
              update((d) => {
                const e = d.entries.find((x) => x.id === editing.id);
                if (e) Object.assign(e, v);
              });
              const f = editing.foodId && foodMap[editing.foodId];
              if (alsoFood && f) foods.setItem(editing.foodId!, { ...f, name: v.name, serving: v.serving, per: v.per });
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {goalsOpen && <GoalsDialog goals={goals} onSave={(g) => goalsDoc.setItem("goals", g)} onClose={() => setGoalsOpen(false)} />}
    </div>
  );
}
