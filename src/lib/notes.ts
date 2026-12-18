// Weekly Notes logic, ported from reference/notepad/weekly_notes.py.
// Data shape is the same as the desktop app's notes.json: { [weekStartISO]: TaskNode[] }.
// Differences from the desktop app:
//  - Every node (task or subtask, at any depth) counts as one task in stats.
//  - Moving a task moves only its unfinished parts; finished subtasks stay done in this week.

export type TaskNode = {
  id: string;
  text: string;
  done: boolean;
  created: string;
  done_at?: string | null;
  subtasks: TaskNode[];
  collapsed?: boolean;
  moved_to?: string; // week key this node was moved to
  moved_from?: string; // on a moved copy: the week it came from
  origin?: string; // on a moved copy: id of the task it was copied from
};

export type Weeks = Record<string, TaskNode[]>;
export type Outcome = "done" | "moved" | "failed" | "open";

export const OUTCOMES: { key: Outcome; label: string; color: string }[] = [
  { key: "done", label: "Completed", color: "#008a17" },
  { key: "moved", label: "Moved", color: "#f2a600" },
  { key: "failed", label: "Failed", color: "#ec4647" },
  { key: "open", label: "Open", color: "#d3cdc4" },
];

// ---------- dates (local time; weeks run Sunday–Saturday) ----------

export function toKey(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function weekStart(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - s.getDay());
  return toKey(s);
}

export function addWeeks(key: string, n: number) {
  const d = fromKey(key);
  d.setDate(d.getDate() + 7 * n);
  return toKey(d);
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtRange(key: string, withYear = true) {
  const s = fromKey(key);
  const e = fromKey(addWeeks(key, 1));
  e.setDate(e.getDate() - 1);
  if (withYear && s.getFullYear() !== e.getFullYear()) {
    return `${MON[s.getMonth()]} ${s.getDate()}, ${s.getFullYear()} – ${MON[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
  }
  let text =
    s.getMonth() === e.getMonth()
      ? `${MON[s.getMonth()]} ${s.getDate()} – ${e.getDate()}`
      : `${MON[s.getMonth()]} ${s.getDate()} – ${MON[e.getMonth()]} ${e.getDate()}`;
  if (withYear) text += `, ${e.getFullYear()}`;
  return text;
}

export function monthLabel(key: string) {
  return MON[fromKey(key).getMonth()];
}

export function weeksOfYear(year: number) {
  const d = new Date(year, 0, 1);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); // first Sunday
  const out: string[] = [];
  while (d.getFullYear() === year) {
    out.push(toKey(d));
    d.setDate(d.getDate() + 7);
  }
  return out;
}

// ---------- tree helpers ----------

const nowIso = () => new Date().toISOString();
const newId = () => crypto.randomUUID().replace(/-/g, "");

export function newNode(text: string): TaskNode {
  return { id: newId(), text, done: false, created: nowIso(), subtasks: [] };
}

export function* walk(nodes: TaskNode[]): Generator<TaskNode> {
  for (const n of nodes) {
    yield n;
    yield* walk(n.subtasks);
  }
}

export function countNodes(nodes: TaskNode[]) {
  let total = 0;
  let done = 0;
  for (const n of walk(nodes)) {
    total++;
    if (n.done) done++;
  }
  return { total, done };
}

function findPath(nodes: TaskNode[], id: string, trail: TaskNode[] = []): TaskNode[] | null {
  for (const n of nodes) {
    const here = [...trail, n];
    if (n.id === id) return here;
    const found = findPath(n.subtasks, id, here);
    if (found) return found;
  }
  return null;
}

function fixNode(n: TaskNode) {
  n.id ??= newId();
  n.done ??= false;
  n.subtasks ??= [];
  n.subtasks.forEach(fixNode);
}

/** Fills missing fields and upgrades data written by the desktop app. */
export function normalizeWeeks(weeks: Weeks) {
  for (const [key, tasks] of Object.entries(weeks)) {
    for (const t of tasks as (TaskNode & { carried?: boolean })[]) {
      fixNode(t);
      if (t.carried) {
        if (!t.moved_to) t.moved_to = addWeeks(key, 1);
        delete t.carried;
      }
      // The desktop app marked only the top task as moved; mark its unfinished parts too.
      if (t.moved_to) for (const n of walk(t.subtasks)) if (!n.done) n.moved_to ??= t.moved_to;
    }
  }
  return weeks;
}

function mark(n: TaskNode, value: boolean) {
  n.done = value;
  n.done_at = value ? nowIso() : null;
}

/** A task with subtasks is done exactly when all its subtasks are done. */
function settle(ancestors: TaskNode[]) {
  for (const n of [...ancestors].reverse()) {
    if (n.subtasks.length) {
      const all = n.subtasks.every((c) => c.done);
      if (all !== n.done) mark(n, all);
    }
  }
}

function list(weeks: Weeks, week: string) {
  return (weeks[week] ??= []);
}

// ---------- operations: mutate `weeks`, return the week keys that changed ----------

export function addTasks(weeks: Weeks, week: string, nodes: TaskNode[]) {
  list(weeks, week).push(...nodes);
  return [week];
}

export function addSubtask(weeks: Weeks, week: string, parentId: string, text: string) {
  const path = findPath(list(weeks, week), parentId);
  if (!path) return [];
  const parent = path[path.length - 1];
  parent.subtasks.push(newNode(text));
  parent.collapsed = false;
  settle(path);
  return [week];
}

export function toggle(weeks: Weeks, week: string, id: string) {
  const path = findPath(list(weeks, week), id);
  if (!path) return [];
  const node = path[path.length - 1];
  const value = !node.done;
  mark(node, value);
  if (value) for (const d of walk(node.subtasks)) if (!d.done) mark(d, true);
  settle(path.slice(0, -1));
  return [week];
}

export function editText(weeks: Weeks, week: string, id: string, text: string) {
  const path = findPath(list(weeks, week), id);
  if (!path || !text.trim()) return [];
  path[path.length - 1].text = text.trim();
  return [week];
}

export function toggleCollapse(weeks: Weeks, week: string, id: string) {
  const path = findPath(list(weeks, week), id);
  if (!path) return [];
  const n = path[path.length - 1];
  n.collapsed = !n.collapsed;
  return [week];
}

export function remove(weeks: Weeks, week: string, id: string) {
  const path = findPath(list(weeks, week), id);
  if (!path) return [];
  const node = path[path.length - 1];
  const siblings = path.length > 1 ? path[path.length - 2].subtasks : list(weeks, week);
  siblings.splice(siblings.indexOf(node), 1);
  settle(path.slice(0, -1));
  return [week];
}

// ---------- priority: list order is priority (top = 1st) ----------

/** Done / moved / open: reordering only swaps with a neighbour shown in the same section. */
const group = (n: TaskNode) => (n.done ? "done" : n.moved_to ? "moved" : "open");

function siblingsOf(weeks: Weeks, week: string, id: string) {
  const path = findPath(list(weeks, week), id);
  if (!path) return null;
  const node = path[path.length - 1];
  return { node, siblings: path.length > 1 ? path[path.length - 2].subtasks : list(weeks, week) };
}

/** Index of the neighbour `dir` steps away within the same section, or -1. */
function neighbour(siblings: TaskNode[], node: TaskNode, dir: -1 | 1) {
  for (let i = siblings.indexOf(node) + dir; i >= 0 && i < siblings.length; i += dir) {
    if (group(siblings[i]) === group(node)) return i;
  }
  return -1;
}

export function canReorder(weeks: Weeks, week: string, id: string, dir: -1 | 1) {
  const s = siblingsOf(weeks, week, id);
  return !!s && neighbour(s.siblings, s.node, dir) >= 0;
}

/** Moves a task one place up (-1, higher priority) or down (+1) among its siblings. */
export function reorder(weeks: Weeks, week: string, id: string, dir: -1 | 1) {
  const s = siblingsOf(weeks, week, id);
  if (!s) return [];
  const j = neighbour(s.siblings, s.node, dir);
  if (j < 0) return [];
  const i = s.siblings.indexOf(s.node);
  [s.siblings[i], s.siblings[j]] = [s.siblings[j], s.siblings[i]];
  return [week];
}

/** Where "move" sends a task: next week, but never into the past. */
export function moveTarget(week: string, thisWeek: string) {
  const next = addWeeks(week, 1);
  return next > thisWeek ? next : thisWeek;
}

/** Copy of a node holding only its unfinished parts, with fresh ids. */
function unfinishedCopy(n: TaskNode): TaskNode {
  return {
    id: newId(),
    text: n.text,
    done: false,
    done_at: null,
    created: nowIso(),
    subtasks: n.subtasks.filter((c) => !c.done).map(unfinishedCopy),
  };
}

function moveTop(weeks: Weeks, week: string, task: TaskNode, thisWeek: string) {
  const target = moveTarget(week, thisWeek);
  const copy = { ...unfinishedCopy(task), moved_from: week, origin: task.id };
  list(weeks, target).push(copy);
  for (const n of walk([task])) if (!n.done) n.moved_to = target;
  return target;
}

export function move(weeks: Weeks, week: string, id: string, thisWeek: string) {
  const task = list(weeks, week).find((t) => t.id === id);
  if (!task || task.done || task.moved_to) return [];
  return [week, moveTop(weeks, week, task, thisWeek)];
}

export function undoMove(weeks: Weeks, week: string, id: string): string[] | { error: string } {
  const task = list(weeks, week).find((t) => t.id === id);
  if (!task?.moved_to) return [];
  const target = task.moved_to;
  const targetList = list(weeks, target);
  const copies = targetList.filter((t) => t.origin === task.id);
  if (copies.some((c) => c.moved_to)) {
    return { error: "This task was moved on again from that week. Undo that move first." };
  }
  if (copies.some((c) => [...walk([c])].some((n) => n.done))) {
    return {
      error: "Part of this task is already done in the week it was moved to, so it can't be moved back.",
    };
  }
  weeks[target] = targetList.filter((t) => t.origin !== task.id);
  for (const n of walk([task])) delete n.moved_to;
  return [week, target];
}

export function leftovers(weeks: Weeks, thisWeek: string) {
  return (weeks[addWeeks(thisWeek, -1)] ?? []).filter((t) => !t.done && !t.moved_to);
}

export function carryOver(weeks: Weeks, thisWeek: string) {
  const prev = addWeeks(thisWeek, -1);
  const items = leftovers(weeks, thisWeek);
  for (const t of items) moveTop(weeks, prev, t, thisWeek);
  return items.length ? [prev, thisWeek] : [];
}

// ---------- stats (every node counts) ----------

export function outcome(n: TaskNode, week: string, thisWeek: string): Outcome {
  if (n.done) return "done";
  if (n.moved_to) return "moved";
  return week < thisWeek ? "failed" : "open";
}

export type Stats = Record<Outcome | "total", number>;

export function weekStats(weeks: Weeks, week: string, thisWeek: string): Stats {
  const st: Stats = { total: 0, done: 0, moved: 0, failed: 0, open: 0 };
  for (const n of walk(weeks[week] ?? [])) {
    st.total++;
    st[outcome(n, week, thisWeek)]++;
  }
  return st;
}

export function yearTotals(weeks: Weeks, year: number, thisWeek: string) {
  const tot = { total: 0, done: 0, moved: 0, failed: 0, open: 0, weeks: 0 };
  for (const w of weeksOfYear(year)) {
    const st = weekStats(weeks, w, thisWeek);
    if (st.total) tot.weeks++;
    for (const k of ["total", "done", "moved", "failed", "open"] as const) tot[k] += st[k];
  }
  return tot;
}

export function yearsWithData(weeks: Weeks, currentYear: number) {
  const ys = new Set([currentYear]);
  for (const [k, v] of Object.entries(weeks)) if (v.length) ys.add(fromKey(k).getFullYear());
  return [...ys].sort((a, b) => b - a);
}

// ---------- paste a list ----------

const BULLET = /^(?:[-*•◦▪‣·–]\s*|\d{1,3}[.)]\s+|\[[ xX]?\]\s*)/;

/** Indented list -> task tree. First level = tasks; deeper indents = subtasks of the line above. */
export function parseOutline(text: string) {
  const roots: TaskNode[] = [];
  const stack: [number, TaskNode][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, "    ");
    let content = line.trim();
    if (!content) continue;
    const indent = line.length - line.trimStart().length;
    content = content.replace(BULLET, "").trim();
    if (!content) continue;
    const node = newNode(content);
    while (stack.length && stack[stack.length - 1][0] >= indent) stack.pop();
    (stack.length ? stack[stack.length - 1][1].subtasks : roots).push(node);
    stack.push([indent, node]);
  }
  return roots;
}
