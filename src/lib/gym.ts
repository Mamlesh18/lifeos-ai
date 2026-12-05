// Gym tracker data: one GymDay per calendar day ("YYYY-MM-DD").

export type GymSet = { reps: number | null; weight: number | null }; // weight in kg, optional
export type Exercise = { id: string; name: string; muscle: string; sets: GymSet[] };
export type Cardio = { id: string; type: string; minutes: number | null; distance: number | null }; // km
export type GymDay = {
  muscles: string[];
  exercises: Exercise[];
  cardio: Cardio[];
  steps: number | null;
  notes: string;
};

export const STEP_GOAL = 10_000;

export const MUSCLES = [
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Legs",
  "Glutes",
  "Calves",
  "Abs",
  "Forearms",
  "Full body",
] as const;

export const DEFAULT_EXERCISES: Record<string, string[]> = {
  Chest: ["Bench press", "Incline bench press", "Incline dumbbell press", "Dumbbell flyes", "Cable crossover", "Chest press machine", "Pec deck", "Push-ups", "Dips"],
  Back: ["Deadlift", "Lat pulldown", "Pull-ups", "Barbell row", "Seated cable row", "Dumbbell row", "T-bar row", "Face pulls"],
  Shoulders: ["Overhead press", "Dumbbell shoulder press", "Lateral raises", "Front raises", "Rear delt flyes", "Arnold press", "Shrugs"],
  Biceps: ["Barbell curl", "Dumbbell curl", "Hammer curl", "Preacher curl", "Cable curl", "Concentration curl"],
  Triceps: ["Tricep pushdown", "Overhead tricep extension", "Skull crushers", "Close-grip bench press", "Tricep dips", "Rope pushdown"],
  Legs: ["Squat", "Leg press", "Romanian deadlift", "Lunges", "Leg extension", "Leg curl", "Bulgarian split squat", "Hack squat"],
  Glutes: ["Hip thrust", "Glute bridge", "Cable kickback", "Hip abduction"],
  Calves: ["Standing calf raise", "Seated calf raise"],
  Abs: ["Crunches", "Plank", "Hanging leg raise", "Cable crunch", "Russian twist", "Ab wheel"],
  Forearms: ["Wrist curl", "Reverse wrist curl", "Farmer's walk"],
  "Full body": ["Burpees", "Kettlebell swing", "Clean and press"],
};

export const CARDIO_TYPES = ["Treadmill", "Running", "Walking", "Cycling", "Elliptical", "Rowing", "Stair climber", "Swimming", "Skipping", "Sports", "Other"];

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

export const emptyDay = (): GymDay => ({ muscles: [], exercises: [], cardio: [], steps: null, notes: "" });

export function normalizeDay(d: Partial<GymDay> | undefined): GymDay {
  return { ...emptyDay(), ...d };
}

export function isEmptyDay(d: GymDay) {
  return !d.muscles.length && !d.exercises.length && !d.cardio.length && !d.steps && !d.notes.trim();
}

export function daySummary(d: GymDay) {
  let sets = 0;
  let volume = 0;
  for (const ex of d.exercises) {
    for (const s of ex.sets) {
      if (s.reps || s.weight) sets++;
      if (s.reps && s.weight) volume += s.reps * s.weight;
    }
  }
  const cardioMin = d.cardio.reduce((a, c) => a + (c.minutes ?? 0), 0);
  const distance = d.cardio.reduce((a, c) => a + (c.distance ?? 0), 0);
  return { sets, volume, cardioMin, distance };
}

export function fmtSets(sets: GymSet[]) {
  const parts = sets
    .filter((s) => s.reps || s.weight)
    .map((s) => (s.weight ? `${s.reps ?? "?"}×${s.weight}kg` : `${s.reps}`));
  return parts.join(", ") || "no sets";
}

export function bestWeight(sets: GymSet[]) {
  return Math.max(0, ...sets.map((s) => s.weight ?? 0));
}

/** The most recent earlier day this exercise was done (case-insensitive name match). */
export function lastTime(days: Record<string, GymDay>, name: string, before: string) {
  const n = name.trim().toLowerCase();
  const keys = Object.keys(days).filter((k) => k < before).sort().reverse();
  for (const k of keys) {
    const ex = normalizeDay(days[k]).exercises.find((e) => e.name.trim().toLowerCase() === n);
    if (ex && ex.sets.some((s) => s.reps || s.weight)) return { date: k, sets: ex.sets };
  }
  return null;
}

/** Exercise names: everything you've logged (most used first) plus the built-in list. */
export function exerciseNames(days: Record<string, GymDay>, muscle?: string) {
  const used = new Map<string, { count: number; muscle: string }>();
  for (const d of Object.values(days)) {
    for (const ex of normalizeDay(d).exercises) {
      const cur = used.get(ex.name) ?? { count: 0, muscle: ex.muscle };
      used.set(ex.name, { count: cur.count + 1, muscle: ex.muscle });
    }
  }
  const mine = [...used.entries()]
    .filter(([, v]) => !muscle || v.muscle === muscle)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([k]) => k);
  const defaults = muscle ? (DEFAULT_EXERCISES[muscle] ?? []) : Object.values(DEFAULT_EXERCISES).flat();
  return [...new Set([...mine, ...defaults])];
}

/** Which muscle group a known exercise belongs to, if any. */
export function muscleFor(days: Record<string, GymDay>, name: string) {
  const n = name.trim().toLowerCase();
  for (const d of Object.values(days)) {
    const ex = normalizeDay(d).exercises.find((e) => e.name.toLowerCase() === n);
    if (ex) return ex.muscle;
  }
  for (const [m, list] of Object.entries(DEFAULT_EXERCISES)) {
    if (list.some((x) => x.toLowerCase() === n)) return m;
  }
  return null;
}
