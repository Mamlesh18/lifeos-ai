"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { MEALS, type Food, type Meal } from "@/lib/diet";
import FoodForm, { type FoodFormValue } from "./FoodForm";

/** Pick a saved food (one tap) or enter a new one. */
export default function AddFoodDialog({
  meal: initialMeal,
  foods,
  onPick,
  onCreate,
  onClose,
}: {
  meal: Meal;
  foods: Record<string, Food>;
  onPick: (meal: Meal, foodId: string) => void;
  onCreate: (meal: Meal, v: FoodFormValue, remember: boolean) => void;
  onClose: () => void;
}) {
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [added, setAdded] = useState<string[]>([]);

  const q = query.trim().toLowerCase();
  const list = Object.entries(foods)
    .filter(([, f]) => !q || f.name.toLowerCase().includes(q))
    .sort((a, b) => (b[1].lastUsed ?? "").localeCompare(a[1].lastUsed ?? "") || b[1].uses - a[1].uses)
    .slice(0, 50);

  return (
    <Modal title={creating ? "New food" : "Add food"} onClose={onClose}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {MEALS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMeal(m)}
            className={`rounded-full border px-3 py-1 text-sm ${meal === m ? "border-accent bg-accent text-white" : "border-line"}`}
          >
            {m}
          </button>
        ))}
      </div>

      {creating ? (
        <FoodForm
          initial={{ name: query.trim() }}
          submitLabel={`Add to ${meal}`}
          showRemember
          onSubmit={(v, remember) => {
            onCreate(meal, v, remember);
            onClose();
          }}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your foods"
            className="input"
          />
          <div className="mt-2 max-h-72 overflow-y-auto">
            {!Object.keys(foods).length && (
              <p className="py-3 text-sm text-faint">No saved foods yet. Add a new one and it will show up here next time.</p>
            )}
            {list.map(([id, f]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onPick(meal, id);
                  setAdded((a) => [...a, id]);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-hover"
              >
                <div className="min-w-0">
                  <div className="truncate">{f.name}</div>
                  <div className="text-xs text-muted">
                    {f.serving} · {f.per.kcal} kcal · {f.per.protein} g protein
                  </div>
                </div>
                <span className={`shrink-0 text-sm font-medium ${added.includes(id) ? "text-accent" : "text-muted"}`}>
                  {added.includes(id) ? `✓ ${added.filter((x) => x === id).length > 1 ? `×${added.filter((x) => x === id).length}` : "added"}` : "+ Add"}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => setCreating(true)}>
              + New food{q && !list.length ? ` “${query.trim()}”` : ""}
            </button>
            <button type="button" className="btn" onClick={onClose}>Done</button>
          </div>
        </>
      )}
    </Modal>
  );
}
