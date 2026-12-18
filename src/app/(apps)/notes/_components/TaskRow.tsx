"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import { countNodes, fmtRange, type TaskNode } from "@/lib/notes";

export type RowActions = {
  toggle: (id: string) => void;
  collapse: (id: string) => void;
  edit: (id: string, text: string) => void;
  addSub: (parentId: string, text: string) => void;
  move: (id: string) => void;
  undoMove: (id: string) => void;
  remove: (node: TaskNode) => void;
  reorder: (id: string, dir: -1 | 1) => void;
  canReorder: (id: string, dir: -1 | 1) => boolean;
  moveLabel: string;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  addingUnder: string | null;
  setAddingUnder: (id: string | null) => void;
};

function Checkbox({
  done,
  moved,
  small,
  onClick,
}: {
  done: boolean;
  moved: boolean;
  small: boolean;
  onClick?: () => void;
}) {
  const size = small ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-xs";
  const look = done
    ? "border-accent bg-accent text-white"
    : moved
      ? "border-[#f2a600] text-[#b07800]"
      : "border-faint bg-card hover:border-accent";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={done ? "Mark not done" : "Mark done"}
      className={`flex shrink-0 items-center justify-center rounded-md border-2 ${size} ${look} ${onClick ? "cursor-pointer" : "cursor-default"}`}
    >
      {done ? "✓" : moved ? "→" : ""}
    </button>
  );
}

function IconButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded-md text-sm text-[#a9a39a] hover:bg-hover ${danger ? "hover:text-danger" : "hover:text-accent"}`}
    >
      {children}
    </button>
  );
}

function ArrowButton({ dir, disabled, onClick }: { dir: -1 | 1; disabled: boolean; onClick: () => void }) {
  const label = dir < 0 ? "Higher priority" : "Lower priority";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-7 w-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-accent disabled:pointer-events-none disabled:opacity-25"
    >
      <Icon name={dir < 0 ? "arrowUp" : "arrowDown"} size={14} />
    </button>
  );
}

function InlineInput({
  initial = "",
  placeholder,
  onSubmit,
  onCancel,
  keepOpen,
}: {
  initial?: string;
  placeholder?: string;
  onSubmit: (text: string) => void;
  onCancel: () => void;
  keepOpen?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <input
      autoFocus
      value={value}
      placeholder={placeholder}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => (value.trim() && !keepOpen ? onSubmit(value) : onCancel())}
      onKeyDown={(e) => {
        if (e.key === "Enter" && value.trim()) {
          onSubmit(value);
          if (keepOpen) setValue("");
        }
        if (e.key === "Escape") onCancel();
      }}
      className="w-full rounded-md border border-accent bg-card px-2 py-1 text-[inherit] outline-none"
    />
  );
}

export default function TaskRow({
  node,
  depth,
  top,
  frozen = false,
  rank,
  a,
}: {
  node: TaskNode;
  depth: number;
  top: boolean;
  frozen?: boolean;
  rank?: number; // priority number shown on open top-level tasks
  a: RowActions;
}) {
  const moved = !!node.moved_to;
  const locked = frozen || moved;
  const subs = node.subtasks;
  const { total, done: subsDone } = countNodes(subs);
  const editing = a.editingId === node.id;
  const small = depth > 0;

  return (
    <>
      <div
        className="group flex items-start gap-2 rounded-lg py-1 pr-1 hover:bg-hover/60"
        style={{ paddingLeft: 4 + depth * 24 }}
      >
        <button
          type="button"
          onClick={() => subs.length && a.collapse(node.id)}
          className={`mt-1 w-4 shrink-0 text-xs text-muted ${subs.length ? "" : "invisible"}`}
          aria-label={node.collapsed ? "Expand" : "Collapse"}
        >
          {node.collapsed ? "▸" : "▾"}
        </button>
        <div className={small ? "mt-1" : "mt-0.5"}>
          <Checkbox
            done={node.done}
            moved={moved}
            small={small}
            onClick={locked ? undefined : () => a.toggle(node.id)}
          />
        </div>
        {rank != null && (
          <span className="num mt-1 w-5 shrink-0 text-right text-xs font-semibold text-faint" title={`Priority ${rank}`}>{rank}</span>
        )}
        <div className={`min-w-0 flex-1 ${small ? "text-sm" : ""}`}>
          {editing ? (
            <InlineInput
              initial={node.text}
              onSubmit={(t) => {
                a.edit(node.id, t);
                a.setEditingId(null);
              }}
              onCancel={() => a.setEditingId(null)}
            />
          ) : (
            <span
              onDoubleClick={() => !locked && a.setEditingId(node.id)}
              className={`break-words ${node.done ? "text-muted line-through" : locked ? "text-muted" : ""}`}
            >
              {node.text}
              {moved && top && (
                <span className="ml-2 text-xs text-muted no-underline">
                  → moved to {fmtRange(node.moved_to!, false)}
                </span>
              )}
            </span>
          )}
        </div>
        {total > 0 && <span className="mt-1 shrink-0 text-xs text-muted">{subsDone}/{total}</span>}
        <div className="flex shrink-0 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100">
          {moved && top ? (
            <IconButton label="Undo move" onClick={() => a.undoMove(node.id)}>↩</IconButton>
          ) : (
            !locked && (
              <>
                <IconButton label="Add subtask" onClick={() => a.setAddingUnder(node.id)}>＋</IconButton>
                <IconButton label="Edit" onClick={() => a.setEditingId(node.id)}>✎</IconButton>
                {top && !node.done && (
                  <IconButton label={a.moveLabel} onClick={() => a.move(node.id)}>→</IconButton>
                )}
              </>
            )
          )}
          {(top || !locked) && (
            <IconButton label="Delete" danger onClick={() => a.remove(node)}>✕</IconButton>
          )}
        </div>
        {!locked && !node.done && (
          <div className="flex shrink-0">
            <ArrowButton dir={-1} disabled={!a.canReorder(node.id, -1)} onClick={() => a.reorder(node.id, -1)} />
            <ArrowButton dir={1} disabled={!a.canReorder(node.id, 1)} onClick={() => a.reorder(node.id, 1)} />
          </div>
        )}
      </div>

      {!node.collapsed &&
        subs.map((c) => <TaskRow key={c.id} node={c} depth={depth + 1} top={false} frozen={locked} a={a} />)}

      {a.addingUnder === node.id && !locked && (
        <div className="py-1 pr-2 text-sm" style={{ paddingLeft: 4 + (depth + 1) * 24 + 48 }}>
          <InlineInput
            keepOpen
            placeholder="Add a subtask and press Enter (Esc to close)"
            onSubmit={(t) => a.addSub(node.id, t.trim())}
            onCancel={() => a.setAddingUnder(null)}
          />
        </div>
      )}
    </>
  );
}
