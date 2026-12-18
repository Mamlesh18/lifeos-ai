// Server-side read/write of LifeOS data, shared by the MCP endpoint and the nightly reminder email.
// Diet, gym and notes can be read and updated; finance is read-only.
import { connectDB } from "@/lib/db";
import { addDays, isDateKey, weekKeys } from "@/lib/dates";
import * as D from "@/lib/diet";
import { CATALOG, catalogFood, catalogId } from "@/lib/foodCatalog";
import { fin, toTxn } from "@/lib/finance/db";
import { isIncome, isSpend, type Txn } from "@/lib/finance/types";
import * as G from "@/lib/gym";
import * as N from "@/lib/notes";

/** Today's date in India, whatever the server's timezone. */
export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function dayArg(v: unknown) {
  if (v == null || v === "" || v === "today") return istToday();
  if (v === "yesterday") return addDays(istToday(), -1);
  if (typeof v === "string" && isDateKey(v)) return v;
  throw new Error(`Bad date "${String(v)}". Use YYYY-MM-DD, "today" or "yesterday".`);
}

async function db() {
  return (await connectDB()).connection.db!;
}

// ---------- key/value day documents (docStore format: { key, data, updatedAt }) ----------

async function getDocs<T>(collection: string, keys: string[]) {
  const docs = await (await db()).collection(collection).find({ key: { $in: keys } }).toArray();
  const out: Record<string, T> = {};
  for (const d of docs) out[d.key] = d.data as T;
  return out;
}

async function putDoc(collection: string, key: string, data: object | null) {
  const col = (await db()).collection(collection);
  if (data === null) await col.deleteOne({ key });
  else await col.updateOne({ key }, { $set: { data, updatedAt: new Date() } }, { upsert: true });
}

// ---------- diet ----------

export async function dietGoals(): Promise<D.Goals> {
  const g = await getDocs<Partial<D.Goals>>("diet_goals", ["goals"]);
  return { ...D.DEFAULT_GOALS, ...g.goals };
}

export async function dietDay(day: string) {
  const [docs, goals] = await Promise.all([getDocs<D.DietDay>("diet_days", [day]), dietGoals()]);
  const d = D.normalizeDay(docs[day]);
  return {
    date: day,
    goals: { kcal: goals.kcal, protein: goals.protein },
    totals: D.totals(d.entries),
    entries: d.entries.map((e) => ({ id: e.id, meal: e.meal, name: e.name, servings: e.servings, serving: e.serving, ...D.entryTotals(e) })),
  };
}

type FoodHit = { id: string; source: "catalog" | "saved"; group?: string; name: string; serving: string; per: D.Nutrition };

async function savedFoods() {
  const docs = await (await db()).collection("diet_foods").find({}).toArray();
  return docs.map((d) => ({ id: d.key as string, ...(d.data as D.Food) }));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Saved foods first (they carry your own corrections), then the built-in menu. */
export async function searchFoods(query: string, limit = 15): Promise<FoodHit[]> {
  const q = norm(query);
  const words = q.split(" ").filter(Boolean);
  const hit = (name: string, group = "") => {
    const n = norm(`${name} ${group}`);
    return words.every((w) => n.includes(w));
  };
  const saved = (await savedFoods()).filter((f) => hit(f.name)).map((f): FoodHit => ({ id: f.id, source: "saved", name: f.name, serving: f.serving, per: f.per }));
  const seen = new Set(saved.map((f) => norm(f.name)));
  const cat: FoodHit[] = [];
  for (const g of CATALOG)
    for (const it of g.items)
      if (hit(it.name, g.group) && !seen.has(norm(it.name))) cat.push({ id: catalogId(it.name), source: "catalog", group: g.group, name: it.name, serving: it.serving, per: it.per });
  const exactFirst = (a: FoodHit, b: FoodHit) => Number(norm(b.name) === q) - Number(norm(a.name) === q);
  return [...saved, ...cat].sort(exactFirst).slice(0, limit);
}

export type LogFoodInput = {
  date?: string;
  meal: D.Meal;
  name: string;
  servings?: number;
  serving?: string;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
};

/** Adds one food. Uses your saved foods / the menu when the name matches, unless nutrition is given. */
export async function logFood(input: LogFoodInput) {
  const day = dayArg(input.date);
  if (!D.MEALS.includes(input.meal)) throw new Error(`meal must be one of ${D.MEALS.join(", ")}`);
  const servings = input.servings ?? 1;
  if (!(servings > 0 && servings <= 50)) throw new Error("servings must be between 0 and 50");

  let per: D.Nutrition;
  let name = input.name.trim();
  let serving = input.serving?.trim() || "1 serving";
  let foodId: string | undefined;

  if (input.kcal != null) {
    per = { kcal: input.kcal, protein: input.protein ?? 0, carbs: input.carbs ?? null, fat: input.fat ?? null };
  } else {
    const hits = await searchFoods(name, 5);
    const exact = hits.find((h) => norm(h.name) === norm(name));
    const pick = exact ?? (hits.length === 1 ? hits[0] : null);
    if (!pick) {
      throw new Error(
        hits.length
          ? `"${name}" matches several foods: ${hits.map((h) => `${h.name} (${h.serving})`).join("; ")}. Use the exact name, or pass kcal and protein.`
          : `"${name}" isn't in the menu or your saved foods. Pass kcal and protein (per serving) to log it.`,
      );
    }
    per = { ...pick.per };
    name = pick.name;
    serving = pick.serving;
    foodId = pick.id;
    // Keep "My foods" counts in step with the app: catalog picks are saved on first use.
    const foods = (await db()).collection("diet_foods");
    const existing = await foods.findOne({ key: pick.id });
    const base: D.Food = existing ? (existing.data as D.Food) : catalogFood({ name: pick.name, serving: pick.serving, per: pick.per });
    await putDoc("diet_foods", pick.id, { ...base, uses: (base.uses ?? 0) + 1, lastUsed: new Date().toISOString() });
  }

  const docs = await getDocs<D.DietDay>("diet_days", [day]);
  const d = D.normalizeDay(docs[day]);
  const entry: D.Entry = { id: D.newId(), meal: input.meal, name, serving, servings, per, ...(foodId ? { foodId } : {}) };
  d.entries.push(entry);
  await putDoc("diet_days", day, d);
  return { added: { id: entry.id, meal: entry.meal, name, servings, serving, ...D.entryTotals(entry) }, day: await dietDay(day) };
}

export async function removeFood(date: string | undefined, entryId: string) {
  const day = dayArg(date);
  const docs = await getDocs<D.DietDay>("diet_days", [day]);
  const d = D.normalizeDay(docs[day]);
  const before = d.entries.length;
  d.entries = d.entries.filter((e) => e.id !== entryId);
  if (d.entries.length === before) throw new Error(`No entry ${entryId} on ${day}. Call get_diet_day for ids.`);
  await putDoc("diet_days", day, d.entries.length ? d : null);
  return dietDay(day);
}

export async function dietWeek(date?: string) {
  const week = weekKeys(dayArg(date));
  const [docs, goals] = await Promise.all([getDocs<D.DietDay>("diet_days", week), dietGoals()]);
  const days = week.map((k) => ({ date: k, logged: D.normalizeDay(docs[k]).entries.length > 0, ...D.totals(D.normalizeDay(docs[k]).entries) }));
  const logged = days.filter((d) => d.logged);
  const avg = (k: "kcal" | "protein") => (logged.length ? Math.round(logged.reduce((a, d) => a + d[k], 0) / logged.length) : 0);
  return { week: `${week[0]} to ${week[6]}`, goals: { kcal: goals.kcal, protein: goals.protein }, avgKcal: avg("kcal"), avgProtein: avg("protein"), daysLogged: logged.length, days };
}

// ---------- gym ----------

export async function gymWeek(date?: string) {
  const week = weekKeys(dayArg(date));
  const docs = await getDocs<G.GymDay>("gym_days", week);
  const days = week.map((k) => ({ date: k, ...G.normalizeDay(docs[k]) }));
  const counts = Object.fromEntries(G.MUSCLES.map((m) => [m, days.filter((d) => d.muscles.includes(m)).length]));
  return {
    week: `${week[0]} to ${week[6]}`,
    stepGoal: G.STEP_GOAL,
    daysTrained: days.filter((d) => d.muscles.length).length,
    muscleCounts: counts,
    notTrained: G.MUSCLES.filter((m) => !counts[m]),
    days,
  };
}

export async function gymDay(date?: string) {
  const day = dayArg(date);
  const docs = await getDocs<G.GymDay>("gym_days", [day]);
  return { date: day, ...G.normalizeDay(docs[day]) };
}

export async function logGym(input: { date?: string; muscles?: string[]; mode?: "add" | "replace"; steps?: number | null; notes?: string }) {
  const day = dayArg(input.date);
  const docs = await getDocs<G.GymDay>("gym_days", [day]);
  const d = G.normalizeDay(docs[day]);
  if (input.muscles) {
    const pick = input.muscles.map((m) => G.MUSCLES.find((x) => x.toLowerCase() === m.trim().toLowerCase().replace(/^shoulder$/, "shoulders")));
    const bad = input.muscles.filter((_, i) => !pick[i]);
    if (bad.length) throw new Error(`Unknown muscle: ${bad.join(", ")}. Use: ${G.MUSCLES.join(", ")}`);
    const chosen = pick as string[];
    d.muscles = input.mode === "replace" ? [...new Set(chosen)] : [...new Set([...d.muscles, ...chosen])];
  }
  if (input.steps !== undefined) {
    if (input.steps !== null && !(input.steps >= 0 && input.steps < 200_000)) throw new Error("steps must be 0–200000");
    d.steps = input.steps;
  }
  if (input.notes !== undefined) d.notes = input.notes;
  await putDoc("gym_days", day, G.isEmptyDay(d) ? null : d);
  return { date: day, ...d };
}

// ---------- notes (weekly tasks; weeks run Sunday–Saturday, keyed by the Sunday) ----------

const notesWeekOf = (day: string) => N.weekStart(N.fromKey(day));

async function noteWeeks(keys?: string[]) {
  const col = (await db()).collection("note_weeks");
  const docs = await col.find(keys ? { week: { $in: keys } } : {}).toArray();
  const weeks: N.Weeks = {};
  for (const d of docs) weeks[d.week] = d.tasks as N.TaskNode[];
  return N.normalizeWeeks(weeks);
}

async function saveWeeks(weeks: N.Weeks, keys: string[]) {
  const col = (await db()).collection("note_weeks");
  for (const week of new Set(keys)) {
    const tasks = weeks[week] ?? [];
    if (tasks.length) await col.updateOne({ week }, { $set: { tasks, updatedAt: new Date() } }, { upsert: true });
    else await col.deleteOne({ week });
  }
}

type TaskView = { id: string; text: string; status: N.Outcome; priority?: number; subtasks?: TaskView[] };

/** List order is priority: open tasks are numbered 1, 2, 3… from the top. */
function view(nodes: N.TaskNode[], week: string, thisWeek: string): TaskView[] {
  let rank = 0;
  return nodes.map((n) => ({
    id: n.id,
    text: n.text,
    status: N.outcome(n, week, thisWeek),
    ...(!n.done && !n.moved_to ? { priority: ++rank } : {}),
    ...(n.subtasks.length ? { subtasks: view(n.subtasks, week, thisWeek) } : {}),
  }));
}

export async function notesWeek(date?: string) {
  const thisWeek = notesWeekOf(istToday());
  const week = notesWeekOf(dayArg(date));
  const weeks = await noteWeeks([week, N.addWeeks(week, -1)]);
  return {
    week: N.fmtRange(week),
    weekKey: week,
    stats: N.weekStats(weeks, week, thisWeek),
    tasks: view(weeks[week] ?? [], week, thisWeek),
    leftoverFromLastWeek: week === thisWeek ? N.leftovers(weeks, thisWeek).map((t) => ({ id: t.id, text: t.text })) : [],
  };
}

/** Finds which week holds a task id (newest week first). */
async function findTaskWeek(id: string) {
  const thisWeek = notesWeekOf(istToday());
  const weeks = await noteWeeks();
  for (const k of Object.keys(weeks).sort().reverse()) {
    if ([...N.walk(weeks[k])].some((n) => n.id === id)) return { weeks, week: k, thisWeek };
  }
  throw new Error(`No task with id ${id}. Call get_notes for ids.`);
}

export async function addTasks(text: string, opts: { date?: string; parentId?: string }) {
  if (!text.trim()) throw new Error("text is empty");
  if (opts.parentId) {
    const { weeks, week } = await findTaskWeek(opts.parentId);
    const changed = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .flatMap((line) => N.addSubtask(weeks, week, opts.parentId!, line));
    await saveWeeks(weeks, changed);
    return notesWeek(week);
  }
  const week = notesWeekOf(dayArg(opts.date));
  const weeks = await noteWeeks([week]);
  const nodes = N.parseOutline(text);
  await saveWeeks(weeks, N.addTasks(weeks, week, nodes));
  return notesWeek(week);
}

export async function updateTask(id: string, change: { done?: boolean; text?: string; remove?: boolean; moveToNextWeek?: boolean; priority?: "up" | "down" | "top" | "bottom" }) {
  const { weeks, week, thisWeek } = await findTaskWeek(id);
  const node = [...N.walk(weeks[week])].find((n) => n.id === id)!;
  const changed: string[] = [];
  if (change.remove) changed.push(...N.remove(weeks, week, id));
  else {
    if (change.text != null) changed.push(...N.editText(weeks, week, id, change.text));
    if (change.done != null && change.done !== node.done) changed.push(...N.toggle(weeks, week, id));
    if (change.priority) {
      const dir = change.priority === "up" || change.priority === "top" ? -1 : 1;
      const steps = change.priority === "top" || change.priority === "bottom" ? 1000 : 1;
      for (let i = 0; i < steps && N.canReorder(weeks, week, id, dir); i++) changed.push(...N.reorder(weeks, week, id, dir));
    }
    if (change.moveToNextWeek) {
      const r = N.move(weeks, week, id, thisWeek);
      if (!r.length) throw new Error("Only open top-level tasks can be moved.");
      changed.push(...r);
    }
  }
  await saveWeeks(weeks, changed);
  return notesWeek(week);
}

// ---------- finance (read only) ----------

async function txnsBetween(from: string, to: string) {
  const { txns } = await fin();
  const docs = await txns.find({ day: { $gte: from, $lte: to }, hidden: { $ne: true } }).sort({ ts: -1 }).toArray();
  return docs.map(toTxn);
}

function moneySummary(list: Txn[]) {
  const spend = list.filter(isSpend);
  const sum = (l: Txn[]) => Math.round(l.reduce((a, t) => a + t.amount, 0));
  const byCat = new Map<string, number>();
  const byMerchant = new Map<string, number>();
  for (const t of spend) {
    byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
    byMerchant.set(t.merchant, (byMerchant.get(t.merchant) ?? 0) + t.amount);
  }
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, amount]) => ({ name, amount: Math.round(amount) }));
  return { spent: sum(spend), received: sum(list.filter(isIncome)), transactions: list.length, byCategory: top(byCat, 20), topMerchants: top(byMerchant, 8) };
}

/** period: "today" | "week" | "month", or explicit from/to dates. */
export async function financeSummary(input: { period?: string; from?: string; to?: string }) {
  const today = istToday();
  let from = input.from ? dayArg(input.from) : today;
  let to = input.to ? dayArg(input.to) : today;
  if (!input.from) {
    if (input.period === "week") from = weekKeys(today)[0];
    else if (input.period === "month") from = `${today.slice(0, 7)}-01`;
  }
  if (from > to) [from, to] = [to, from];
  if (to > addDays(from, 400)) throw new Error("Range too long (max ~13 months).");
  return { from, to, ...moneySummary(await txnsBetween(from, to)) };
}

export async function listTransactions(input: { from?: string; to?: string; category?: string; search?: string; limit?: number }) {
  const to = dayArg(input.to);
  const from = input.from ? dayArg(input.from) : addDays(to, -6);
  let list = await txnsBetween(from, to);
  if (input.category) list = list.filter((t) => t.category.toLowerCase() === input.category!.toLowerCase());
  if (input.search) {
    const q = input.search.toLowerCase();
    list = list.filter((t) => `${t.merchant} ${t.info} ${t.note}`.toLowerCase().includes(q));
  }
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
  return {
    from,
    to,
    count: list.length,
    transactions: list.slice(0, limit).map((t) => ({ date: t.day, direction: t.direction, amount: t.amount, merchant: t.merchant, category: t.category, account: t.account, mode: t.mode, note: t.note || undefined })),
  };
}

export async function investmentsSummary() {
  const { holdings } = await fin();
  const list = await holdings.find({}).toArray();
  const value = list.reduce((a, h) => a + h.value, 0);
  const invested = list.reduce((a, h) => a + (h.invested ?? 0), 0);
  const byAsset = new Map<string, number>();
  const byPlatform = new Map<string, number>();
  for (const h of list) {
    byAsset.set(h.asset, (byAsset.get(h.asset) ?? 0) + h.value);
    byPlatform.set(h.platform, (byPlatform.get(h.platform) ?? 0) + h.value);
  }
  const share = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, value: Math.round(v), pct: value ? Math.round((v / value) * 1000) / 10 : 0 }));
  return {
    value: Math.round(value),
    invested: Math.round(invested),
    gain: Math.round(value - invested),
    byAsset: share(byAsset),
    byPlatform: share(byPlatform),
    holdings: list
      .sort((a, b) => b.value - a.value)
      .map((h) => ({ name: h.name, platform: h.platform, asset: h.asset, value: Math.round(h.value), invested: h.invested == null ? null : Math.round(h.invested), asOf: h.asOf })),
  };
}

// ---------- everything for one day (reminder email + MCP check-in) ----------

export async function dailyStatus(date?: string) {
  const day = dayArg(date);
  const [diet, gym, gWeek, notes, money] = await Promise.all([dietDay(day), gymDay(day), gymWeek(day), notesWeek(day), financeSummary({ from: day, to: day })]);
  const { review } = await fin();
  const toReview = await review.countDocuments({ status: "open" });
  const missing: string[] = [];
  if (!diet.entries.length) missing.push("No food logged");
  else {
    const meals = new Set(diet.entries.map((e) => e.meal));
    const skipped = D.MEALS.filter((m) => m !== "Snacks" && !meals.has(m));
    if (skipped.length) missing.push(`No ${skipped.join(" / ").toLowerCase()} logged`);
  }
  if (!gym.muscles.length) missing.push("No workout logged (rest day?)");
  if (!gym.steps) missing.push("Steps not entered");
  if (toReview) missing.push(`${toReview} bank email${toReview === 1 ? "" : "s"} need review`);
  return {
    date: day,
    missing,
    diet: { kcal: diet.totals.kcal, protein: diet.totals.protein, kcalGoal: diet.goals.kcal, proteinGoal: diet.goals.protein, entries: diet.entries.length },
    gym: { muscles: gym.muscles, steps: gym.steps, stepGoal: G.STEP_GOAL, weekDaysTrained: gWeek.daysTrained, notTrainedThisWeek: gWeek.notTrained },
    notes: { week: notes.week, ...notes.stats, open: notes.tasks.filter((t) => t.status === "open").map((t) => t.text) },
    money: { spent: money.spent, received: money.received, transactions: money.transactions, byCategory: money.byCategory.slice(0, 5) },
  };
}
