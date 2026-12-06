// Diet tracker data.
//  diet_days:  one DietDay per date ("YYYY-MM-DD")
//  diet_foods: saved foods, keyed by id, for one-tap re-adding
//  diet_goals: a single "goals" document

export const MEALS = ["Breakfast", "Lunch", "Snacks", "Dinner"] as const;
export type Meal = (typeof MEALS)[number];

export const NUTRIENTS = [
  { key: "kcal", label: "Calories", unit: "kcal", color: "#3a8f5c" },
  { key: "protein", label: "Protein", unit: "g", color: "#2a78c4" },
  { key: "carbs", label: "Carbs", unit: "g", color: "#c98a12" },
  { key: "fat", label: "Fat", unit: "g", color: "#b5577a" },
] as const;
export type NutrientKey = (typeof NUTRIENTS)[number]["key"];

/** Nutrition for one serving. carbs/fat may be unknown. */
export type Nutrition = { kcal: number; protein: number; carbs: number | null; fat: number | null };

export type Entry = {
  id: string;
  meal: Meal;
  name: string;
  serving: string; // e.g. "1 bowl", "100 g"
  servings: number;
  per: Nutrition; // per serving
  foodId?: string;
};

export type DietDay = { entries: Entry[] };

export type Food = { name: string; serving: string; per: Nutrition; uses: number; lastUsed?: string };

export type Goals = Record<NutrientKey, number | null>;

export const EMPTY_GOALS: Goals = { kcal: null, protein: null, carbs: null, fat: null };

/** Used until you change them in Goals. */
export const DEFAULT_GOALS: Goals = { kcal: 1700, protein: 100, carbs: null, fat: null };

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

export const normalizeDay = (d: Partial<DietDay> | undefined): DietDay => ({ entries: d?.entries ?? [] });

const round1 = (n: number) => Math.round(n * 10) / 10;

export function entryTotals(e: Entry): Record<NutrientKey, number> {
  return {
    kcal: Math.round(e.per.kcal * e.servings),
    protein: round1(e.per.protein * e.servings),
    carbs: round1((e.per.carbs ?? 0) * e.servings),
    fat: round1((e.per.fat ?? 0) * e.servings),
  };
}

export function totals(entries: Entry[]) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const e of entries) {
    const x = entryTotals(e);
    t.kcal += x.kcal;
    t.protein += x.protein;
    t.carbs += x.carbs;
    t.fat += x.fat;
  }
  return { kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) };
}

