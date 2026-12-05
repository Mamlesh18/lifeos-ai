"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeWeeks, weekStart, type Weeks } from "@/lib/notes";

type OpResult = string[] | { error: string };

/** Loads all weeks, applies edits locally right away, and saves changed weeks in order. */
export function useNotes() {
  const [weeks, setWeeks] = useState<Weeks | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const current = useRef<Weeks | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notes", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      current.current = normalizeWeeks(data.weeks);
      setWeeks(current.current);
    } catch {
      setError("Couldn't load your notes. Check your connection.");
    }
  }, []);

  useEffect(() => {
    load();
    // Pick up changes made on another device when coming back to this tab.
    const onVisible = () => {
      if (document.visibilityState === "visible" && pending.current === 0) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const apply = useCallback(
    (op: (w: Weeks) => OpResult) => {
      if (!current.current) return;
      const next = structuredClone(current.current);
      const res = op(next);
      if (!Array.isArray(res)) {
        setError(res.error);
        return;
      }
      if (!res.length) return;
      current.current = next;
      setWeeks(next);

      const payload = Object.fromEntries([...new Set(res)].map((k) => [k, next[k] ?? []]));
      pending.current++;
      setSaving(true);
      queue.current = queue.current
        .then(async () => {
          const r = await fetch("/api/notes", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ weeks: payload }),
          });
          if (!r.ok) throw new Error();
        })
        .catch(() => {
          setError("Couldn't save that change. Reloaded your notes from the server.");
          return load();
        })
        .finally(() => {
          pending.current--;
          if (!pending.current) setSaving(false);
        });
    },
    [load],
  );

  return { weeks, apply, error, clearError: () => setError(""), saving };
}

/** Today's date and this week's key; rolls over automatically if the app stays open. */
export function useToday() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => {
      const now = new Date();
      if (now.toDateString() !== today.toDateString()) setToday(now);
    }, 60_000);
    return () => clearInterval(t);
  }, [today]);
  return { today, thisWeek: weekStart(today) };
}
