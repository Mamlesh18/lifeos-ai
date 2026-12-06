"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { PageHeader, RemoveButton, Section } from "@/components/ui";
import * as G from "@/lib/gym";
import type { GymDay, Plan } from "@/lib/gym";
import { useDocs } from "@/lib/useDocs";

export default function PlansPage() {
  const plansDoc = useDocs<Plan>("/api/gym/plans");
  const days = useDocs<GymDay>("/api/gym");
  const [deleting, setDeleting] = useState<string | null>(null);

  if (!plansDoc.items || !days.items) return <p className="text-muted">{plansDoc.error || "Loading plans…"}</p>;

  const saved = Object.keys(plansDoc.items).length > 0;
  const plans = saved ? plansDoc.items : G.DEFAULT_PLANS;
  const list = Object.entries(plans).sort((a, b) => a[1].order - b[1].order);
  const names = G.exerciseNames(days.items);

  // Until you save anything the built-in plans are shown; the first edit stores all of them.
  const save = (id: string, plan: Plan | null) => {
    if (!saved) for (const [k, p] of Object.entries(G.DEFAULT_PLANS)) if (k !== id) plansDoc.setItem(k, p);
    plansDoc.setItem(id, plan);
  };
  const edit = (id: string, fn: (p: Plan) => void) => {
    const next = structuredClone(plans[id]);
    fn(next);
    save(id, next);
  };
  const addPlan = () => {
    const id = G.newId();
    save(id, { name: "New plan", order: Math.max(-1, ...list.map(([, p]) => p.order)) + 1, items: [] });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Gym"
        title="Workout plans"
        subtitle="Your routines. On the Gym page, one tap adds every exercise with its sets, and weights from last time."
        actions={
          <>
            <span className={`text-xs ${plansDoc.saving ? "text-warn" : "text-faint"}`}>{plansDoc.saving ? "Saving…" : saved ? "Saved" : "Built-in plans: edit to make them yours"}</span>
            <Link href="/gym" className="btn">Back to today</Link>
            <button className="btn-primary" onClick={addPlan}><Icon name="plus" size={15} /> New plan</button>
          </>
        }
      />
      <ErrorBanner error={plansDoc.error} onClose={plansDoc.clearError} />

      <datalist id="plan-exercise-names">
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>

      <div className="grid gap-3 lg:grid-cols-2">
        {list.map(([id, p], pi) => {
          const totalSets = p.items.reduce((a, i) => a + i.sets, 0);
          return (
            <Section key={id} pad={false}>
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <input
                  value={p.name}
                  onChange={(e) => edit(id, (x) => void (x.name = e.target.value))}
                  className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-lg font-semibold outline-none focus:bg-hover"
                  aria-label="Plan name"
                />
                <button
                  className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink disabled:opacity-30"
                  disabled={pi === 0}
                  onClick={() => {
                    const [prevId, prev] = list[pi - 1];
                    save(prevId, { ...prev, order: p.order });
                    save(id, { ...p, order: prev.order });
                  }}
                  aria-label="Move plan up"
                >
                  <Icon name="arrowUp" size={14} />
                </button>
                <button className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-danger-soft hover:text-danger" onClick={() => setDeleting(id)} aria-label="Delete plan">
                  <Icon name="trash" size={14} />
                </button>
              </div>

              <div className="px-4 py-3">
                <div className="num mb-2 text-xs text-muted">
                  {p.items.length} exercises · {totalSets} sets{p.items.length ? ` · ${G.planMuscles(p).join(", ")}` : ""}
                </div>
                <div className="grid grid-cols-[1fr_6.5rem_3.5rem_3.5rem_1.75rem] items-center gap-2 pb-1 text-[11px] font-semibold tracking-wider text-faint uppercase">
                  <span>Exercise</span>
                  <span>Muscle</span>
                  <span>Sets</span>
                  <span>Reps</span>
                  <span />
                </div>
                {p.items.map((it, ii) => (
                  <div key={ii} className="grid grid-cols-[1fr_6.5rem_3.5rem_3.5rem_1.75rem] items-center gap-2 py-1">
                    <input
                      list="plan-exercise-names"
                      value={it.name}
                      onChange={(e) =>
                        edit(id, (x) => {
                          x.items[ii].name = e.target.value;
                          const m = G.muscleFor(days.items!, e.target.value);
                          if (m) x.items[ii].muscle = m;
                        })
                      }
                      className="input py-1.5"
                      aria-label="Exercise"
                    />
                    <select value={it.muscle} onChange={(e) => edit(id, (x) => void (x.items[ii].muscle = e.target.value))} className="input px-2 py-1.5" aria-label="Muscle">
                      {G.MUSCLES.map((m) => <option key={m}>{m}</option>)}
                    </select>
                    <NumberInput value={it.sets} decimals={false} className="w-full" aria-label="Sets" onChange={(v) => edit(id, (x) => void (x.items[ii].sets = Math.max(1, Math.min(10, v ?? 1))))} />
                    <NumberInput value={it.reps} decimals={false} placeholder="–" className="w-full" aria-label="Reps" onChange={(v) => edit(id, (x) => void (x.items[ii].reps = v))} />
                    <RemoveButton label="Remove exercise" onClick={() => edit(id, (x) => void x.items.splice(ii, 1))} />
                  </div>
                ))}
                <button
                  className="btn-ghost mt-1 -ml-2"
                  onClick={() => edit(id, (x) => void x.items.push({ name: "", muscle: x.items.at(-1)?.muscle ?? "Chest", sets: 3, reps: 12 }))}
                >
                  <Icon name="plus" size={14} /> Add exercise
                </button>
              </div>
            </Section>
          );
        })}
      </div>

      {deleting && (
        <Modal title={`Delete “${plans[deleting]?.name}”?`} onClose={() => setDeleting(null)}>
          <p className="text-sm text-muted">Workouts you already logged from this plan stay in your history.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setDeleting(null)}>Cancel</button>
            <button
              className="btn-primary bg-danger"
              onClick={() => {
                save(deleting, null);
                setDeleting(null);
              }}
            >
              Delete plan
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
