"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorBanner } from "@/components/DateHeader";
import Modal from "@/components/Modal";
import * as D from "@/lib/diet";
import type { Food } from "@/lib/diet";
import { useDocs } from "@/lib/useDocs";
import FoodForm from "../_components/FoodForm";

export default function FoodsPage() {
  const { items, setItem, error, clearError, saving } = useDocs<Food>("/api/diet/foods");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  if (!items) return <p className="text-muted">{error || "Loading…"}</p>;

  const q = query.trim().toLowerCase();
  const list = Object.entries(items)
    .filter(([, f]) => !q || f.name.toLowerCase().includes(q))
    .sort((a, b) => a[1].name.localeCompare(b[1].name));
  const current = editing && editing !== "new" ? items[editing] : null;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/diet" className="text-sm text-accent hover:underline">‹ Back to today</Link>
      <div className="mt-2 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My foods</h1>
        <span className="text-sm text-faint">{saving ? "Saving…" : `${Object.keys(items).length} saved`}</span>
      </div>
      <ErrorBanner error={error} onClose={clearError} />

      <div className="mt-3 flex gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="input" />
        <button className="btn-primary whitespace-nowrap" onClick={() => setEditing("new")}>+ New food</button>
      </div>

      <div className="card mt-3 divide-y divide-line">
        {!list.length && <p className="px-4 py-3 text-sm text-faint">{q ? "No match." : "Foods you add while logging are saved here."}</p>}
        {list.map(([id, f]) => (
          <div key={id} className="flex items-center gap-3 px-4 py-2.5">
            <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(id)}>
              <div className="truncate">{f.name}</div>
              <div className="text-xs text-muted">
                {f.serving} · {f.per.kcal} kcal · {f.per.protein} g P
                {f.per.carbs !== null ? ` · ${f.per.carbs} g C` : ""}
                {f.per.fat !== null ? ` · ${f.per.fat} g F` : ""} · used {f.uses}×
              </div>
            </button>
            <button onClick={() => setDeleting(id)} aria-label={`Delete ${f.name}`} className="flex h-7 w-7 items-center justify-center rounded-md text-[#a9a39a] hover:bg-hover hover:text-danger">
              ✕
            </button>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Editing a saved food doesn&apos;t change days you&apos;ve already logged.</p>

      {editing && (
        <Modal title={current ? "Edit food" : "New food"} onClose={() => setEditing(null)}>
          <FoodForm
            initial={current ? { ...current, servings: 1 } : undefined}
            submitLabel="Save"
            onSubmit={(v) => {
              const id = current ? (editing as string) : D.newId();
              setItem(id, { name: v.name, serving: v.serving, per: v.per, uses: current?.uses ?? 0, lastUsed: current?.lastUsed });
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {deleting && items[deleting] && (
        <Modal title="Delete food" onClose={() => setDeleting(null)}>
          <p>Delete “{items[deleting].name}” from your saved foods? Days you&apos;ve already logged keep it.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setDeleting(null)}>Cancel</button>
            <button
              className="rounded-lg bg-danger px-4 py-2 font-medium text-white hover:opacity-90"
              onClick={() => {
                setItem(deleting, null);
                setDeleting(null);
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
