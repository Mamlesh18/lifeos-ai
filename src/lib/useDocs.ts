"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SAVE_DELAY = 600;

/**
 * Client side of docStore: loads every item, updates locally at once, and saves each
 * changed key after a short pause (so typing in a field doesn't send a request per key).
 */
export function useDocs<T>(url: string) {
  const [items, setItems] = useState<Record<string, T> | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const current = useRef<Record<string, T>>({});
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error();
      current.current = (await res.json()).items;
      setItems(current.current);
    } catch {
      setError("Couldn't load your data. Check your connection.");
    }
  }, [url]);

  const flush = useCallback(
    (keepalive = false) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!dirty.current.size) return;
      const payload: Record<string, T | null> = {};
      for (const k of dirty.current) payload[k] = current.current[k] ?? null;
      dirty.current.clear();
      inFlight.current++;
      setSaving(true);
      fetch(url, {
        method: "PUT",
        keepalive,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: payload }),
      })
        .then((r) => {
          if (!r.ok) throw new Error();
        })
        .catch(() => {
          setError("Couldn't save. Reloaded from the server.");
          return load();
        })
        .finally(() => {
          inFlight.current--;
          if (!inFlight.current && !dirty.current.size) setSaving(false);
        });
    },
    [url, load],
  );

  useEffect(() => {
    load();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush(true);
      else if (!dirty.current.size && !inFlight.current) load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      flush(true);
    };
  }, [load, flush]);

  /** Set (or delete, with null) one item. */
  const setItem = useCallback(
    (key: string, value: T | null) => {
      const next = { ...current.current };
      if (value === null) delete next[key];
      else next[key] = value;
      current.current = next;
      setItems(next);
      dirty.current.add(key);
      setSaving(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(), SAVE_DELAY);
    },
    [flush],
  );

  return { items, setItem, error, clearError: () => setError(""), saving };
}
