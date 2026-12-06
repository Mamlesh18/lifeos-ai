"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import Modal from "@/components/Modal";
import { MEALS, type Food, type Meal } from "@/lib/diet";
import { CATALOG, catalogFood, catalogId } from "@/lib/foodCatalog";
import FoodForm, { type FoodFormValue } from "./FoodForm";

type Tab = "menu" | "mine";

function Row({ f, count, onClick }: { f: { name: string; serving: string; per: Food["per"] }; count: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition hover:bg-hover">
      <div className="min-w-0">
        <div className="truncate text-sm font-medium">{f.name}</div>
        <div className="num text-xs text-muted">
          {f.serving} · {f.per.kcal} kcal · {f.per.protein} g P
        </div>
      </div>
      <span className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${count ? "bg-accent-soft text-accent" : "text-muted"}`}>
        <Icon name={count ? "check" : "plus"} size={13} />
        {count ? (count > 1 ? `×${count}` : "Added") : "Add"}
      </span>
    </button>
  );
}

/** Pick from the South Indian menu or your saved foods (one tap each), or enter a new food. */
export default function AddFoodDialog({
  meal: initialMeal,
  foods,
  onPick,
  onCreate,
  onClose,
}: {
  meal: Meal;
  foods: Record<string, Food>;
  onPick: (meal: Meal, foodId: string, food?: Food) => void;
  onCreate: (meal: Meal, v: FoodFormValue, remember: boolean) => void;
  onClose: () => void;
}) {
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [added, setAdded] = useState<Record<string, number>>({});
  const hasMine = Object.keys(foods).length > 0;
  const [tab, setTab] = useState<Tab>(hasMine ? "mine" : "menu");
  const [group, setGroup] = useState<string>("All");

  const q = query.trim().toLowerCase();

  const mine = Object.entries(foods)
    .filter(([, f]) => !q || f.name.toLowerCase().includes(q))
    .sort((a, b) => (b[1].lastUsed ?? "").localeCompare(a[1].lastUsed ?? "") || b[1].uses - a[1].uses)
    .slice(0, 60);

  // A search looks across every section (and matches section names too).
  const menu = CATALOG.filter((g) => q || group === "All" || g.group === group).map((g) => ({
    group: g.group,
    items: g.items.filter((it) => !q || it.name.toLowerCase().includes(q) || g.group.toLowerCase().includes(q)),
  }));
  const found = menu.reduce((a, g) => a + g.items.length, 0);

  const pick = (id: string, food?: Food) => {
    onPick(meal, id, food);
    setAdded((a) => ({ ...a, [id]: (a[id] ?? 0) + 1 }));
  };

  return (
    <Modal title={creating ? "New food" : `Add to ${meal}`} onClose={onClose}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {MEALS.map((m) => (
          <button key={m} type="button" onClick={() => setMeal(m)} className={meal === m ? "chip-on" : "chip"}>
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
          <div className="mb-2 flex rounded-lg bg-track p-0.5 text-sm">
            {(["menu", "mine"] as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`flex-1 rounded-md py-1.5 font-medium transition ${tab === t ? "bg-card text-ink shadow-sm" : "text-muted"}`}
              >
                {t === "menu" ? "South Indian menu" : `My foods${hasMine ? ` · ${Object.keys(foods).length}` : ""}`}
              </button>
            ))}
          </div>
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === "menu" ? "Search idli, dosa, chapati…" : "Search your foods"} className="input" />

          {tab === "menu" && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["All", ...CATALOG.map((g) => g.group)].map((g) => {
                const on = !q && group === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setGroup(g);
                      setQuery("");
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${on ? "bg-ink text-white" : "bg-track text-muted hover:text-ink"}`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-2 max-h-[45vh] overflow-y-auto">
            {tab === "menu" && q && !found && <p className="px-2 py-3 text-sm text-faint">Nothing on the menu matches “{query.trim()}”. Add it as a new food below.</p>}
            {tab === "mine" && (
              <>
                {!hasMine && <p className="px-2 py-3 text-sm text-faint">No saved foods yet. Anything you add from the menu is saved here.</p>}
                {mine.map(([id, f]) => <Row key={id} f={f} count={added[id] ?? 0} onClick={() => pick(id)} />)}
              </>
            )}
            {tab === "menu" &&
              menu.map((g) =>
                g.items.length ? (
                  <div key={g.group} className="mb-1">
                    <div className="eyebrow sticky top-0 flex justify-between bg-card px-2.5 py-1.5">
                      <span>{g.group}</span>
                      <span className="num font-normal">{g.items.length}</span>
                    </div>
                    {g.items.map((it) => {
                      const id = catalogId(it.name);
                      const own = foods[id];
                      return <Row key={id} f={own ?? it} count={added[id] ?? 0} onClick={() => pick(id, own ? undefined : catalogFood(it))} />;
                    })}
                  </div>
                ) : null,
              )}
          </div>
          <p className="mt-2 text-[11px] text-faint">Values from USDA and Indian food tables (IFCT), pack labels and chain nutrition guides. Restaurant food varies with oil and portion size. Adjust any item under My foods.</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" className="btn-ghost -ml-2" onClick={() => setCreating(true)}>
              <Icon name="plus" size={14} /> New food{q ? ` “${query.trim()}”` : ""}
            </button>
            <button type="button" className="btn-primary" onClick={onClose}>Done</button>
          </div>
        </>
      )}
    </Modal>
  );
}
