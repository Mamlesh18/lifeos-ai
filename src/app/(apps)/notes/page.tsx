"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Modal from "@/components/Modal";
import { PageHeader, PeriodNav } from "@/components/ui";
import * as N from "@/lib/notes";
import type { TaskNode } from "@/lib/notes";
import BulkDialog from "./_components/BulkDialog";
import TaskRow, { type RowActions } from "./_components/TaskRow";
import { useNotes, useToday } from "./_lib/useNotes";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Stat({ value, caption, tone }: { value: string | number; caption: string; tone?: string }) {
  return (
    <div className="text-center">
      <div className={`text-2xl font-semibold ${tone ?? ""}`}>{value}</div>
      <div className="text-xs text-muted">{caption}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 first:mt-1">
      <div className="px-2 pb-1 text-xs font-semibold tracking-wide text-muted">{title}</div>
      {children}
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <p className="px-2 py-1 text-sm text-faint">{text}</p>;

export default function NotesPage() {
  return (
    <Suspense>
      <NotesView />
    </Suspense>
  );
}

const validWeek = (w: string | null) => (w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? N.weekStart(N.fromKey(w)) : null);

function NotesView() {
  const params = useSearchParams();
  const { weeks, apply, error, clearError, saving } = useNotes();
  const { today, thisWeek } = useToday();
  const [viewing, setViewing] = useState<string | null>(() => validWeek(params.get("week")));
  const [text, setText] = useState("");
  const [nextText, setNextText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ text: string; week: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TaskNode | null>(null);

  if (!weeks) {
    return <p className="text-muted">{error || "Loading your notes…"}</p>;
  }

  const week = viewing ?? thisWeek;
  const nextWeek = N.addWeeks(week, 1);
  const isThis = week === thisWeek;
  const past = week < thisWeek;
  const tasks = weeks[week] ?? [];
  const todo = tasks.filter((t) => !t.done && !t.moved_to);
  const done = tasks
    .filter((t) => t.done)
    .sort((x, y) => (y.done_at ?? "").localeCompare(x.done_at ?? ""));
  const moved = tasks.filter((t) => !t.done && t.moved_to);
  const st = N.weekStats(weeks, week, thisWeek);
  const left = st.open + st.failed;
  const pct = st.total ? Math.round((100 * st.done) / st.total) : 0;
  const leftovers = isThis ? N.leftovers(weeks, thisWeek) : [];
  const target = N.moveTarget(week, thisWeek);
  const nextTasks = (weeks[nextWeek] ?? []).filter((t) => !t.moved_to);

  let sub = past ? "Past week" : "Upcoming week";
  if (isThis) {
    const daysLeft = 7 - today.getDay();
    sub =
      st.total && !left
        ? "Everything is done this week. Nice work!"
        : `${DAYS[today.getDay()]} · ${daysLeft === 1 ? "last day of the week" : `${daysLeft} days left this week`}`;
  }

  const go = (w: string) => {
    setViewing(w === thisWeek ? null : w);
    setEditingId(null);
    setAddingUnder(null);
  };

  const add = (w: string, value: string, reset: () => void) => {
    if (!value.trim()) return;
    apply((ws) => N.addTasks(ws, w, [N.newNode(value.trim())]));
    reset();
  };

  const onPaste = (w: string) => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes("\n")) {
      e.preventDefault();
      setBulk({ text: pasted, week: w });
    }
  };

  const actions: RowActions = {
    toggle: (id) => apply((ws) => N.toggle(ws, week, id)),
    collapse: (id) => apply((ws) => N.toggleCollapse(ws, week, id)),
    edit: (id, t) => apply((ws) => N.editText(ws, week, id, t)),
    addSub: (id, t) => apply((ws) => N.addSubtask(ws, week, id, t)),
    move: (id) => apply((ws) => N.move(ws, week, id, thisWeek)),
    undoMove: (id) => apply((ws) => N.undoMove(ws, week, id)),
    reorder: (id, dir) => apply((ws) => N.reorder(ws, week, id, dir)),
    canReorder: (id, dir) => N.canReorder(weeks, week, id, dir),
    remove: (node) =>
      node.subtasks.length ? setConfirmDelete(node) : apply((ws) => N.remove(ws, week, node.id)),
    moveLabel: past && target === thisWeek ? "Move unfinished to this week" : "Move unfinished to next week",
    editingId,
    setEditingId: (id) => {
      setEditingId(id);
      setAddingUnder(null);
    },
    addingUnder,
    setAddingUnder: (id) => {
      setAddingUnder(id);
      setEditingId(null);
    },
  };

  const row = (t: TaskNode, i?: number) => <TaskRow key={t.id} node={t} depth={0} top rank={i == null ? undefined : i + 1} a={actions} />;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Notes · weekly plan"
        title={N.fmtRange(week)}
        subtitle={
          <span className="inline-flex items-center gap-2">
            {sub}
            <span className="text-faint">·</span>
            <span className={saving ? "text-warn" : "text-faint"}>{saving ? "Saving" : "Saved"}</span>
          </span>
        }
        actions={
          <>
            <PeriodNav label={isThis ? "This week" : "Week"} onPrev={() => go(N.addWeeks(week, -1))} onNext={() => go(nextWeek)} prevLabel="Previous week" nextLabel="Next week" />
            {!isThis && <button className="btn h-9" onClick={() => go(thisWeek)}>This week</button>}
            <Link href="/notes/insights" className="btn h-9">Insights</Link>
          </>
        }
      />

      {error && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-xl bg-[#fbeae6] px-4 py-2 text-sm text-danger">
          <span>{error}</span>
          <button onClick={clearError} aria-label="Dismiss">✕</button>
        </div>
      )}

      {/* Progress */}
      <div className="card px-4 py-4">
        <div className="grid grid-cols-4">
          <Stat value={st.done} caption="done" tone={st.done ? "text-accent" : ""} />
          <Stat value={left} caption={past ? "not done" : "left"} tone={past && left ? "text-danger" : ""} />
          <Stat value={st.moved} caption="moved" />
          <Stat value={`${pct}%`} caption="complete" />
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-center text-xs text-faint">Tasks and subtasks each count as one.</p>
      </div>

      {/* Add */}
      <div className="card mt-3 flex items-center gap-2 p-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add(week, text, () => setText(""))}
          onPaste={onPaste(week)}
          placeholder={isThis ? "Add a task for this week" : `Add a task for ${N.fmtRange(week, false)}`}
          className="min-w-0 flex-1 bg-transparent px-2 py-1 outline-none"
        />
        <button className="btn whitespace-nowrap" onClick={() => setBulk({ text: "", week })} title="Add many tasks at once – indent lines to make subtasks">
          Paste list
        </button>
        <button className="btn-primary" onClick={() => add(week, text, () => setText(""))}>Add</button>
      </div>

      {/* Carry over */}
      {leftovers.length > 0 && (
        <div className="mt-3 flex items-center justify-between rounded-xl bg-[#eef5f0] px-4 py-2 text-sm">
          <span>
            {leftovers.length} unfinished task{leftovers.length === 1 ? "" : "s"} from last week
          </span>
          <button className="font-semibold text-accent hover:underline" onClick={() => apply((ws) => N.carryOver(ws, thisWeek))}>
            Bring them over
          </button>
        </div>
      )}

      {/* List */}
      <div className="card mt-3 p-2">
        <Section title={`${past ? "NOT DONE" : "TO DO"} · ${todo.length}`}>
          {todo.length ? todo.map((t, i) => row(t, i)) : <Empty text={tasks.length ? "Nothing left to do." : "No tasks yet. Add one above."} />}
        </Section>
        <Section title={`DONE · ${done.length}`}>
          {done.length ? done.map((t) => row(t)) : <Empty text="Tick the box next to a task when you finish it." />}
        </Section>
        {moved.length > 0 && <Section title={`MOVED · ${moved.length}`}>{moved.map((t) => row(t))}</Section>}
      </div>

      {/* Next week preview */}
      <div className="mt-3 rounded-2xl border border-line bg-[#fbfaf7] px-4 py-3">
        <div className="flex items-center justify-between text-xs font-semibold tracking-wide text-muted">
          <span>
            {isThis ? "NEXT WEEK" : "FOLLOWING WEEK"} · {N.fmtRange(nextWeek, false)} · {nextTasks.length} task
            {nextTasks.length === 1 ? "" : "s"}
          </span>
          <button className="text-accent hover:underline" onClick={() => go(nextWeek)}>Open ›</button>
        </div>
        <ul className="mt-2 space-y-0.5 text-sm">
          {!nextTasks.length && <li className="text-faint">Nothing planned yet.</li>}
          {nextTasks.slice(0, 3).map((t) => {
            const c = N.countNodes(t.subtasks);
            return (
              <li key={t.id} className={t.done ? "text-muted line-through" : ""}>
                {t.done ? "✓" : "•"} {t.text}
                {c.total > 0 && <span className="ml-2 text-xs text-muted">{c.done}/{c.total}</span>}
              </li>
            );
          })}
          {nextTasks.length > 3 && <li className="text-xs text-muted">+ {nextTasks.length - 3} more</li>}
        </ul>
        <input
          value={nextText}
          onChange={(e) => setNextText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add(nextWeek, nextText, () => setNextText(""))}
          onPaste={onPaste(nextWeek)}
          placeholder="+ Plan something for next week"
          className="mt-2 w-full bg-transparent py-1 text-sm outline-none placeholder:text-faint"
        />
      </div>

      <p className="mt-3 text-center text-xs text-muted">
        ＋ subtask · ✎ edit (or double-click) · → move unfinished to next week · ✕ delete · paste a list to add many
      </p>

      {bulk && (
        <BulkDialog
          initialText={bulk.text}
          initialWeek={bulk.week}
          weeks={[
            { key: week, label: isThis ? "This week" : "Selected week" },
            { key: nextWeek, label: isThis ? "Next week" : "Week after" },
          ]}
          onAdd={(w, nodes) => apply((ws) => N.addTasks(ws, w, nodes))}
          onClose={() => setBulk(null)}
        />
      )}

      {confirmDelete && (
        <Modal title="Delete task" onClose={() => setConfirmDelete(null)}>
          <p>
            Delete “{confirmDelete.text}” and its {N.countNodes(confirmDelete.subtasks).total} subtask
            {N.countNodes(confirmDelete.subtasks).total === 1 ? "" : "s"}?
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
            <button
              className="rounded-lg bg-danger px-4 py-2 font-medium text-white hover:opacity-90"
              onClick={() => {
                apply((ws) => N.remove(ws, week, confirmDelete.id));
                setConfirmDelete(null);
              }}
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
