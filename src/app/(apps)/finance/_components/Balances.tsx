"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { timeAgo } from "@/lib/dates";
import { fmtINR } from "@/lib/finance/types";

type Balance = {
  account: string;
  type: "bank" | "card";
  entered: number;
  asOf: string;
  limit: number | null;
  current: number;
  available: number | null;
  changes: number;
  unpriced: number;
};

type Draft = { account: string; type: "bank" | "card"; balance: number | null; limit: number | null; isNew: boolean };

const money = (n: number) => `${n < 0 ? "−" : ""}${fmtINR(Math.abs(n))}`;

/** Account balances: what you entered, moved by every synced transaction since. */
export default function Balances({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<{ balances: Balance[]; withoutBalance: string[] } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/finance/balances", { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and after syncs
    load();
  }, [load, refreshKey]);

  const save = async () => {
    if (!draft || draft.balance === null || !draft.account.trim()) return;
    const r = await fetch("/api/finance/balances", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: draft.account, type: draft.type, balance: draft.balance, limit: draft.type === "card" ? draft.limit : null }),
    });
    if (!r.ok) {
      setError((await r.json().catch(() => ({}))).error ?? "Couldn't save.");
      return;
    }
    setDraft(null);
    setError("");
    load();
  };

  if (!data) return null;
  const guessType = (a: string): "bank" | "card" => (/card/i.test(a) ? "card" : "bank");

  return (
    <section className="card mt-4 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Balances</h2>
        <button className="text-sm font-medium text-accent hover:underline" onClick={() => setDraft({ account: "", type: "bank", balance: null, limit: null, isNew: true })}>
          + Account
        </button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.balances.map((b) => (
          <button
            key={b.account}
            onClick={() => setDraft({ account: b.account, type: b.type, balance: b.current, limit: b.limit, isNew: false })}
            className="rounded-xl border border-line p-3 text-left hover:bg-hover"
          >
            <div className="truncate text-xs text-muted">{b.account}</div>
            {b.type === "card" ? (
              <>
                <div className="text-xl font-semibold tabular-nums">{money(b.available ?? 0)} <span className="text-xs font-normal text-muted">available</span></div>
                <div className="text-xs text-muted">
                  {money(b.current)} used{b.limit ? ` of ${fmtINR(b.limit)}` : ""}
                </div>
              </>
            ) : (
              <div className="text-xl font-semibold tabular-nums">{money(b.current)}</div>
            )}
            <div className="mt-1 text-[11px] text-faint">
              set {timeAgo(b.asOf)} · {b.changes} transaction{b.changes === 1 ? "" : "s"} since
              {b.unpriced > 0 && <span className="text-[#b07800]"> · {b.unpriced} without ₹ amount</span>}
            </div>
          </button>
        ))}
        {data.withoutBalance.map((a) => (
          <button
            key={a}
            onClick={() => setDraft({ account: a, type: guessType(a), balance: null, limit: null, isNew: false })}
            className="rounded-xl border border-dashed border-line p-3 text-left text-sm text-muted hover:bg-hover"
          >
            <div className="truncate text-xs">{a}</div>
            <div className="mt-1 font-medium text-accent">Set balance</div>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-faint">
        Balances follow your synced transactions. If something didn&apos;t send an email (or you paid cash from it), tap the
        account and enter the real balance to correct it.
      </p>

      {draft && (
        <Modal title={draft.isNew ? "Add account" : draft.account} onClose={() => setDraft(null)}>
          <div className="space-y-3">
            {draft.isNew && (
              <>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-muted">Account name (match how it appears in transactions, e.g. &quot;ICICI A/c XX123&quot;)</span>
                  <input autoFocus value={draft.account} onChange={(e) => setDraft({ ...draft, account: e.target.value })} className="input" />
                </label>
                <div className="flex gap-2">
                  {(["bank", "card"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDraft({ ...draft, type: t })}
                      className={`flex-1 rounded-lg border px-3 py-2 text-sm ${draft.type === t ? "border-accent bg-accent text-white" : "border-line"}`}
                    >
                      {t === "bank" ? "Bank account" : "Credit card"}
                    </button>
                  ))}
                </div>
              </>
            )}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{draft.type === "card" ? "Amount owed right now (₹, 0 if nothing spent)" : "Balance right now (₹)"}</span>
              <NumberInput autoFocus={!draft.isNew} value={draft.balance} onChange={(v) => setDraft({ ...draft, balance: v })} className="w-full py-2 text-left" />
            </label>
            {draft.type === "card" && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-muted">Credit limit (₹)</span>
                <NumberInput value={draft.limit} onChange={(v) => setDraft({ ...draft, limit: v })} className="w-full py-2 text-left" />
              </label>
            )}
            <p className="text-xs text-muted">Saved as of this moment. Transactions after now will move it automatically.</p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
              <button className="btn-primary" disabled={draft.balance === null || !draft.account.trim()} onClick={save}>Save</button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
