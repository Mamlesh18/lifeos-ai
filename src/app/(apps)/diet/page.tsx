"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import DateHeader, { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { Ring, Section, Segmented, WeekHeader } from "@/components/ui";
import { addDays, fmtDay, isDateKey, todayKey, weekKeys } from "@/lib/dates";
import * as D from "@/lib/diet";
import type { DietDay, Entry, Food, Goals, Meal } from "@/lib/diet";
import { useDocs } from "@/lib/useDocs";
import AddFoodDialog from "./_components/AddFoodDialog";
import DietWeek from "./_components/DietWeek";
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
  const over = goal !== null && value > goal;
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <span className="inline-block h-2 w-2 rounded-sm" style={{ background: color }} />
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-xl font-semibold">{value.toLocaleString("en-IN")}</span>
        <span className="num text-xs text-faint">{goal ? `/ ${goal.toLocaleString("en-IN")} ` : ""}{unit}</span>
      </div>
      {goal ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (value / goal) * 100)}%`, background: color }} />
        </div>
      ) : null}
      <div className="num mt-1.5 text-[11px] text-muted">
        {goal ? (over ? `${Math.round((value - goal) * 10) / 10} ${unit} over` : `${Math.round((goal - value) * 10) / 10} ${unit} to go`) : "no goal"}
      </div>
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
  const view = params.get("view") === "week" ? "week" : "day";
  const [adding, setAdding] = useState<Meal | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);

  const error = days.error || foods.error || goalsDoc.error;
  if (!days.items || !foods.items || !goalsDoc.items) return <p className="text-muted">{error || "Loading your diet log…"}</p>;

  const allDays = days.items;
  const foodMap = foods.items;
  const goals = { ...D.EMPTY_GOALS, ...(goalsDoc.items.goals ?? D.DEFAULT_GOALS) };
  const hasGoals = D.NUTRIENTS.some((n) => goals[n.key]);
  const day = D.normalizeDay(allDays[date]);
  const tot = D.totals(day.entries);
  const yesterday = D.normalizeDay(allDays[addDays(date, -1)]);
  const go = (d: string) => router.replace(d === today ? "/diet" : `/diet?date=${d}`, { scroll: false });
  const goWeek = (d: string) => router.replace(`/diet?view=week${weekKeys(d).includes(today) ? "" : `&date=${d}`}`, { scroll: false });
  const viewSwitch = (
    <Segmented
      options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }]}
      value={view}
      onChange={(v) => (v === "week" ? goWeek(date) : go(date))}
    />
  );

  if (view === "week") {
    return (
      <div>
        <WeekHeader eyebrow="Diet" week={weekKeys(date)} today={today} onGo={goWeek}>
          {viewSwitch}
        </WeekHeader>
        <ErrorBanner error={error} onClose={days.clearError} />
        <DietWeek week={weekKeys(date)} days={allDays} goals={goals} today={today} onOpen={go} />
      </div>
    );
  }

  const update = (fn: (d: DietDay) => void) => {
    const next = structuredClone(day);
    fn(next);
    days.setItem(date, next.entries.length ? next : null);
  };

  const touchFood = (id: string) => {
    const f = foodMap[id];
    if (f) foods.setItem(id, { ...f, uses: f.uses + 1, lastUsed: new Date().toISOString() });
  };

  // food is passed for South Indian menu items not saved yet: they get saved to My foods.
  const addFromFood = (meal: Meal, foodId: string, food?: Food) => {
    const f = foodMap[foodId] ?? food;
    if (!f) return;
    if (!foodMap[foodId]) {
      foods.setItem(foodId, { ...f, uses: 1, lastUsed: new Date().toISOString() });
      update((d) => void d.entries.push({ id: D.newId(), meal, name: f.name, serving: f.serving, servings: 1, per: { ...f.per }, foodId }));
      return;
    }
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
      <DateHeader eyebrow="Diet" date={date} today={today} onGo={go} saving={days.saving || foods.saving || goalsDoc.saving}>
        {viewSwitch}
        <Link href="/diet/foods" className="btn h-9">My foods</Link>
        <Link href="/diet/history" className="btn h-9">History</Link>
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
      <section className="card p-4 sm:p-5">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-5">
            <Ring value={tot.kcal} max={kcalGoal ?? 1} size={132} stroke={11} tone={kcalLeft !== null && kcalLeft < 0 ? "danger" : "accent"}>
              <span className="num text-2xl font-semibold leading-none">{tot.kcal.toLocaleString("en-IN")}</span>
              <span className="mt-1 text-[11px] text-muted">{kcalGoal ? `of ${kcalGoal.toLocaleString("en-IN")} kcal` : "kcal"}</span>
            </Ring>
            <div>
              <div className="eyebrow">Calories</div>
              {kcalLeft !== null ? (
                <div className={`num mt-1 text-2xl font-semibold ${kcalLeft < 0 ? "text-danger" : ""}`}>
                  {Math.abs(kcalLeft).toLocaleString("en-IN")}
                  <span className="ml-1 font-sans text-sm font-normal text-muted">{kcalLeft >= 0 ? "kcal left" : "kcal over"}</span>
                </div>
              ) : (
                <div className="mt-1 text-sm text-muted">No calorie goal</div>
              )}
              <button className="btn mt-3" onClick={() => setGoalsOpen(true)}>{hasGoals ? "Edit goals" : "Set goals"}</button>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-2">
            {D.NUTRIENTS.slice(1).map((n) => (
              <MacroBar key={n.key} label={n.label} value={tot[n.key]} goal={goals[n.key]} unit={n.unit} color={n.color} />
            ))}
          </div>
        </div>
      </section>

      {/* Meals */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
      {D.MEALS.map((meal) => {
        const entries = day.entries.filter((e) => e.meal === meal);
        const mt = D.totals(entries);
        const yCount = yesterday.entries.filter((e) => e.meal === meal).length;
        return (
          <Section
            key={meal}
            title={meal}
            right={mt.kcal ? <span className="num text-xs text-muted">{mt.kcal.toLocaleString("en-IN")} kcal · {mt.protein} g P</span> : null}
          >
            {!entries.length && <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-faint">Nothing logged</div>}
            <div className="divide-y divide-line">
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
                    <span className="num w-20 text-right text-sm">{et.kcal} <span className="text-xs text-muted">kcal</span></span>
                    <button
                      onClick={() => update((d) => void d.entries.splice(idx, 1))}
                      aria-label={`Remove ${e.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-danger-soft hover:text-danger"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
              <button className="btn-ghost -ml-2" onClick={() => setAdding(meal)}><Icon name="plus" size={14} /> Add food</button>
              {!entries.length && yCount > 0 && (
                <button className="text-muted hover:text-accent hover:underline" onClick={() => copyYesterday(meal)}>
                  Same as {fmtDay(addDays(date, -1), today).toLowerCase()} ({yCount} item{yCount === 1 ? "" : "s"})
                </button>
              )}
            </div>
          </Section>
        );
      })}
      </div>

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
