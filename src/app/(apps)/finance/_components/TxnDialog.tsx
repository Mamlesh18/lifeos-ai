"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import { todayKey } from "@/lib/dates";
import { CATEGORIES, fmtINR, type Txn } from "@/lib/finance/types";

export type TxnInput = {
  direction: "debit" | "credit";
  amount: number;
  day: string;
  time: string;
  merchant: string;
  account: string;
  category: string;
  note: string;
};

/** Add a manual transaction, or edit one (synced ones: only description, category, note). */
export default function TxnDialog({
  txn,
  accounts,
  onSave,
  onRemove,
  onClose,
}: {
  txn: Txn | null; // null = new
  accounts: string[];
  onSave: (v: TxnInput, learn: boolean) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const manual = !txn || txn.source === "manual";
  const [direction, setDirection] = useState<"debit" | "credit">(txn?.direction ?? "debit");
  const [amount, setAmount] = useState<number | null>(txn?.amount ?? null);
  const [day, setDay] = useState(txn?.day ?? todayKey());
  const [time, setTime] = useState(txn?.ts.slice(11, 16) ?? new Date().toTimeString().slice(0, 5));
  const [merchant, setMerchant] = useState(txn?.merchant ?? "");
  const [account, setAccount] = useState(txn?.account ?? "Cash");
  const [category, setCategory] = useState(txn?.category ?? "Uncategorized");
  const [note, setNote] = useState(txn?.note ?? "");
  const [learn, setLearn] = useState(true);
  const foreign = !!txn?.currency;
  const valid = (!manual || (amount && amount > 0)) && merchant.trim() && day;

  const label = (t: string, el: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{t}</span>
      {el}
    </label>
  );

  return (
    <Modal title={txn ? "Transaction" : "Add transaction"} onClose={onClose}>
      {txn && !manual && (
        <div className="mb-3 rounded-lg bg-hover px-3 py-2 text-sm">
          <div className="font-medium">
            {txn.direction === "debit" ? "−" : "+"}
            {foreign ? `${txn.currency} ${txn.foreignAmount}` : fmtINR(txn.amount)} · {txn.account}
          </div>
          <div className="text-xs text-muted">
            {txn.day} {txn.ts.slice(11, 16)} · {txn.mode} · from {txn.email ?? "Gmail"}
          </div>
          {txn.info && <div className="mt-1 break-all text-xs text-muted">{txn.info}</div>}
        </div>
      )}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave({ direction, amount: amount ?? 0, day, time, merchant: merchant.trim(), account: account.trim() || "Cash", category, note }, learn);
        }}
      >
        {manual && (
          <>
            <div className="flex gap-2">
              {(["debit", "credit"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDirection(d)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm ${direction === d ? "border-accent bg-accent text-white" : "border-line"}`}
                >
                  {d === "debit" ? "Spent" : "Received"}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {label("Amount (₹)", <NumberInput autoFocus value={amount} onChange={setAmount} className="w-full py-2 text-left" />)}
              {label("Date", <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="input" />)}
              {label("Time", <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input" />)}
            </div>
          </>
        )}
        {foreign &&
          label(
            `Amount charged in ₹ (for ${txn!.currency} ${txn!.foreignAmount}, from your card statement or SMS)`,
            <NumberInput value={amount || null} onChange={setAmount} placeholder="₹" className="w-full py-2 text-left" />,
          )}
        {label("Description / merchant", <input value={merchant} onChange={(e) => setMerchant(e.target.value)} className="input" placeholder="e.g. Swiggy" />)}
        <div className="grid grid-cols-2 gap-3">
          {label(
            "Category",
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="input">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>,
          )}
          {manual &&
            label(
              "Account",
              <>
                <input list="fin-accounts" value={account} onChange={(e) => setAccount(e.target.value)} className="input" />
                <datalist id="fin-accounts">
                  {["Cash", ...accounts].map((a) => <option key={a} value={a} />)}
                </datalist>
              </>,
            )}
        </div>
        {label("Note", <input value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder="optional" />)}
        {txn && category !== txn.category && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={learn} onChange={(e) => setLearn(e.target.checked)} className="accent-[#3a8f5c]" />
            Always use “{category}” for {merchant || "this merchant"}
          </label>
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          {onRemove ? (
            <button type="button" className="text-sm text-danger hover:underline" onClick={onRemove}>
              {txn?.hidden ? "Unhide" : manual ? "Delete" : "Hide this transaction"}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={!valid}>Save</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
