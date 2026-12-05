"use client";

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { countNodes, fmtRange, parseOutline, type TaskNode } from "@/lib/notes";

export default function BulkDialog({
  initialText,
  weeks: choices,
  initialWeek,
  onAdd,
  onClose,
}: {
  initialText: string;
  weeks: { key: string; label: string }[];
  initialWeek: string;
  onAdd: (week: string, nodes: TaskNode[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [week, setWeek] = useState(initialWeek);
  const parsed = useMemo(() => parseOutline(text), [text]);
  const { total } = countNodes(parsed);
  const subs = total - parsed.length;

  return (
    <Modal title="Paste a list" onClose={onClose}>
      <p className="text-sm text-muted">
        One task per line. Indent a line (spaces or tab) to make it a subtask of the line above.
        Bullets like -, *, • and 1. are fine.
      </p>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: s, selectionEnd: end } = el;
            const next = text.slice(0, s) + "    " + text.slice(end);
            setText(next);
            requestAnimationFrame(() => el.setSelectionRange(s + 4, s + 4));
          }
        }}
        rows={10}
        className="input mt-3 font-mono text-sm"
        placeholder={"Plan the trip\n    Book flights\n    Book hotel\nCall the bank"}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setWeek(c.key)}
            className={`rounded-full border px-3 py-1 text-sm ${week === c.key ? "border-accent bg-accent text-white" : "border-line"}`}
          >
            {c.label} · {fmtRange(c.key, false)}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-muted">
          {parsed.length} task{parsed.length === 1 ? "" : "s"}
          {subs ? `, ${subs} subtask${subs === 1 ? "" : "s"}` : ""}
        </span>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn-primary"
            disabled={!parsed.length}
            onClick={() => {
              onAdd(week, parsed);
              onClose();
            }}
          >
            Add {total || ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}
