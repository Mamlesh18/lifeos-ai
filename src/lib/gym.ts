// Gym tracker: one GymDay per calendar day ("YYYY-MM-DD"). You tick the muscles you trained
// and log steps; older days may still carry exercises/cardio from the previous version.

import { addDays, fromKey } from "./dates";

export type GymDay = {
  muscles: string[];
  steps: number | null;
  notes: string;
  // Kept so older logged days still load; no longer edited.
  exercises?: unknown[];
  cardio?: unknown[];
};

export const STEP_GOAL = 5_000;

/** Your routine for each muscle. The list is a reference shown when you tick the muscle. */
export const MUSCLE_PLAN = {
  Chest: ["Bench press", "Chest fly machine", "Incline dumbbell press", "Seated dips", "Chest press"],
  Back: ["Lat pulldown", "Seated cable row", "Face pull", "Hyperextension", "Barbell row"],
  Shoulders: ["Overhead dumbbell press", "Front raise", "Cable lateral raise", "Reverse fly"],
  Biceps: ["Hammer curl", "Preacher curl machine", "Incline dumbbell curl", "Barbell curl"],
  Triceps: ["Bar pushdown", "Overhead triceps extension"],
  Legs: ["Leg press", "Leg extension", "Leg curl", "Calf raise", "Abduction", "Adduction"],
  Abs: ["Crunches", "Leg raises", "Side bends", "Mountain climbers"],
  Forearms: ["Dumbbell hammer curl", "Grip machine", "Dumbbell wrist curl", "Farmer's walk"],
} as const;

export type Muscle = keyof typeof MUSCLE_PLAN;
export const MUSCLES = Object.keys(MUSCLE_PLAN) as Muscle[];

export const emptyDay = (): GymDay => ({ muscles: [], steps: null, notes: "" });

export function normalizeDay(d: Partial<GymDay> | undefined): GymDay {
  const day = { ...emptyDay(), ...d };
  return { muscles: day.muscles ?? [], steps: day.steps ?? null, notes: day.notes ?? "" };
}

export const isEmptyDay = (d: GymDay) => !d.muscles.length && !d.steps && !d.notes.trim();

export const trained = (d: Partial<GymDay> | undefined) => normalizeDay(d).muscles.length > 0;

/** Monday of the week containing `key`, plus its 7 day keys. */
export function weekOf(key: string) {
  const dow = (fromKey(key).getDay() + 6) % 7; // Mon = 0
  const start = addDays(key, -dow);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Most recent day on or before `before` that this muscle was trained. */
export function lastTrained(days: Record<string, GymDay>, muscle: string, before: string) {
  return Object.keys(days)
    .filter((k) => k < before && normalizeDay(days[k]).muscles.includes(muscle))
    .sort()
    .at(-1) ?? null;
}

export function daysBetween(a: string, b: string) {
  return Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000);
}
