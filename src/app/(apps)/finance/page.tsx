"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import BarChart from "@/components/BarChart";
import { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import { Kpi, PageHeader, PeriodNav, Progress, Segmented } from "@/components/ui";
import { fmtDate, fmtDay, isDateKey, timeAgo, todayKey, weekKeys } from "@/lib/dates";
import { CATEGORIES, fmtINR, isIncome, isSpend, NOT_SPEND, type Txn } from "@/lib/finance/types";
import Balances from "./_components/Balances";
import FinanceWeek from "./_components/FinanceWeek";
import TxnDialog, { type TxnInput } from "./_components/TxnDialog";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function shiftMonth(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function FinancePage() {
  return (
    <Suspense>
      <FinanceSwitch />
    </Suspense>
  );
}

function FinanceSwitch() {
  const params = useSearchParams();
  const qd = params.get("date");
  if (params.get("view") === "week") return <FinanceWeek date={isDateKey(qd) ? qd : todayKey()} />;
  return <FinanceView />;
}

type AccountInfo = { email: string; lastSyncAt: string | null; lastError: string | null };

function FinanceView() {
  const router = useRouter();
  const params = useSearchParams();
  const thisMonth = todayKey().slice(0, 7);
  const qm = params.get("month");
  const month = qm && /^\d{4}-\d{2}$/.test(qm) ? qm : thisMonth;

  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [knownAccounts, setKnownAccounts] = useState<string[]>([]);
  const [gmail, setGmail] = useState<AccountInfo[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [editing, setEditing] = useState<Txn | "new" | null>(params.get("add") ? "new" : null);
  const [fAccount, setFAccount] = useState("");
  const [fCategory, setFCategory] = useState("");
  const [fDay, setFDay] = useState("");
  const [query, setQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [loads, setLoads] = useState(0); // bumps after every reload so balances refresh too

  const load = useCallback(async () => {
    try {
      const [t, a] = await Promise.all([
        fetch(`/api/finance/txns?month=${month}`, { cache: "no-store" }),
        fetch("/api/finance/accounts", { cache: "no-store" }),
      ]);
      if (!t.ok || !a.ok) throw new Error();
      const tj = await t.json();
      setTxns(tj.txns);
      setKnownAccounts(tj.accounts);
      setGmail((await a.json()).accounts);
      setLoads((n) => n + 1);
    } catch {
      setError("Couldn't load transactions. Check your connection.");
    }
  }, [month]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on month change
    load();
  }, [load]);

  const visible = useMemo(() => (txns ?? []).filter((t) => showHidden || !t.hidden), [txns, showHidden]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visible.filter(
      (t) =>
        (!fAccount || t.account === fAccount) &&
        (!fCategory || t.category === fCategory) &&
        (!fDay || t.day === fDay) &&
        (!q || `${t.merchant} ${t.note} ${t.info}`.toLowerCase().includes(q)),
    );
  }, [visible, fAccount, fCategory, fDay, query]);

  const go = (m: string) => {
    setFDay("");
    router.replace(m === thisMonth ? "/finance" : `/finance?month=${m}`, { scroll: false });
  };

  const sync = async () => {
    setSyncing(true);
    setNotice("");
    const r = await fetch("/api/finance/sync", { method: "POST" });
    if (r.ok) {
      const { results } = await r.json();
      setNotice((results as { email: string; result: string }[]).map((x) => `${x.email}: ${x.result}`).join(" · ") || "No Gmail connected.");
    } else setError("Sync failed. Try again in a minute.");
    setSyncing(false);
    load();
  };

  const save = async (v: TxnInput, learn: boolean) => {
    const cur = editing;
    setEditing(null);
    const res =
      cur === "new"
        ? await fetch("/api/finance/txns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) })
        : await fetch("/api/finance/txns", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: cur!.id,
              merchant: v.merchant,
              category: v.category,
              note: v.note,
              learn: learn && v.category !== cur!.category,
              ...(cur!.source === "manual"
                ? { amount: v.amount, day: v.day, direction: v.direction, account: v.account }
                : cur!.currency && v.amount > 0
                  ? { amount: v.amount }
                  : {}),
            }),
          });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Couldn't save.");
      return;
    }
    const j = await res.json();
    if (j.applied) setNotice(`Also set ${j.applied} other ${v.merchant} transaction${j.applied === 1 ? "" : "s"} to ${v.category}.`);
    load();
  };

  const quickCategory = async (t: Txn, category: string) => {
    setTxns((list) => list?.map((x) => (x.id === t.id ? { ...x, category } : x)) ?? null);
    const res = await fetch("/api/finance/txns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, category, learn: true }),
    });
    if (res.ok) {
      const j = await res.json();
      if (j.applied) setNotice(`Learned: ${t.merchant} → ${category} (applied to ${j.applied} more).`);
      if (j.applied) load();
    } else load();
  };

  const remove = async (t: Txn) => {
    setEditing(null);
    if (t.hidden) {
      await fetch("/api/finance/txns", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id, hidden: false }) });
    } else {
      await fetch(`/api/finance/txns?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
    }
    load();
  };

  const [y, mo] = month.split("-").map(Number);
  const spend = visible.filter(isSpend);
  const income = visible.filter(isIncome);
  const spent = spend.reduce((a, t) => a + t.amount, 0);
  const received = income.reduce((a, t) => a + t.amount, 0);

  const byCat = new Map<string, number>();
  for (const t of spend) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map((c) => c[1]));

  const byAccount = new Map<string, { out: number; in: number }>();
  for (const t of visible) {
    const v = byAccount.get(t.account) ?? { out: 0, in: 0 };
    if (isSpend(t)) v.out += t.amount;
    if (isIncome(t)) v.in += t.amount;
    byAccount.set(t.account, v);
  }

  const daysInMonth = new Date(y, mo, 0).getDate();
  const dailyBars = Array.from({ length: daysInMonth }, (_, i) => {
    const key = `${month}-${String(i + 1).padStart(2, "0")}`;
    return { key, label: String(i + 1), value: Math.round(spend.filter((t) => t.day === key).reduce((a, t) => a + t.amount, 0)), tip: fmtDate(key) };
  });

  const groups = new Map<string, Txn[]>();
  for (const t of filtered) groups.set(t.day, [...(groups.get(t.day) ?? []), t]);
  const lastSync = gmail?.map((g) => g.lastSyncAt).filter(Boolean).sort().at(-1) ?? null;
  const gmailErrors = gmail?.filter((g) => g.lastError) ?? [];
  const today = todayKey();
  const filtersOn = fAccount || fCategory || fDay || query;

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title={`${MONTHS[mo - 1]} ${y}`}
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${gmail?.length ? "bg-accent" : "bg-faint"}`} />
            {gmail?.length ? `Gmail synced ${timeAgo(lastSync)} · SMS forwarding on` : "No Gmail connected"}
          </span>
        }
        actions={
          <>
            <Segmented
              options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]}
              value="month"
              onChange={() => {
                const d = month === thisMonth ? todayKey() : `${month}-01`;
                router.replace(`/finance?view=week${weekKeys(d).includes(todayKey()) ? "" : `&date=${d}`}`, { scroll: false });
              }}
            />
            <PeriodNav label={month === thisMonth ? "This month" : `${MONTHS[mo - 1].slice(0, 3)} ${y}`} onPrev={() => go(shiftMonth(month, -1))} onNext={() => go(shiftMonth(month, 1))} prevLabel="Previous month" nextLabel="Next month" />
            {month !== thisMonth && <button className="btn h-9" onClick={() => go(thisMonth)}>This month</button>}
            <Link href="/finance/investments" className="btn h-9"><Icon name="chart" size={15} /> Investments</Link>
            <Link href="/finance/accounts" className="btn h-9">Accounts</Link>
            <button className="btn h-9" onClick={sync} disabled={syncing || !gmail?.length}>
              <Icon name="sync" size={15} className={syncing ? "animate-spin" : ""} /> {syncing ? "Syncing" : "Sync"}
            </button>
            <button className="btn-primary h-9" onClick={() => setEditing("new")}><Icon name="plus" size={15} /> Add</button>
          </>
        }
      />

      <ErrorBanner error={error} onClose={() => setError("")} />
      {notice && (
        <div className="mb-3 flex justify-between gap-3 rounded-lg border border-accent/20 bg-accent-soft px-4 py-2.5 text-sm">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss">✕</button>
        </div>
      )}
      {gmail && !gmail.length && (
        <div className="mt-3 rounded-xl bg-[#eef5f0] px-4 py-3 text-sm">
          Connect your Gmail to import Axis and ICICI transactions automatically.{" "}
          <Link href="/finance/accounts" className="font-semibold text-accent hover:underline">Connect Gmail ›</Link>
        </div>
      )}
      {gmailErrors.map((g) => (
        <div key={g.email} className="mt-3 rounded-xl bg-[#fbeae6] px-4 py-2 text-sm text-danger">
          {g.email}: {g.lastError} <Link href="/finance/accounts" className="font-semibold underline">Fix</Link>
        </div>
      ))}

      {!txns ? (
        <p className="mt-6 text-muted">{error ? "" : "Loading…"}</p>
      ) : (
        <>
          <Balances refreshKey={loads} />

          {/* Totals */}
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi label="Spent" icon="arrowUp" value={fmtINR(Math.round(spent))} hint={`${spend.length} payments`} />
            <Kpi label="Received" icon="arrowDown" value={fmtINR(Math.round(received))} hint={`${income.length} credits`} />
            <Kpi label="Net" icon="wallet" value={`${received - spent < 0 ? "−" : "+"}${fmtINR(Math.round(Math.abs(received - spent)))}`} tone={received - spent < 0 ? "danger" : "accent"} hint="received − spent" />
          </div>
          <p className="mt-1 text-xs text-faint">Card bill payments, self transfers and investments aren&apos;t counted as spending or income.</p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {/* Categories */}
            <section className="card p-4 sm:p-5">
              <h2 className="eyebrow">Where it went</h2>
              <div className="mt-3 space-y-2">
                {!cats.length && <p className="text-sm text-faint">No spending this month.</p>}
                {cats.map(([c, v]) => (
                  <button key={c} onClick={() => setFCategory(fCategory === c ? "" : c)} className={`block w-full text-left text-sm ${fCategory && fCategory !== c ? "opacity-50" : ""}`}>
                    <div className="flex justify-between">
                      <span>{c}</span>
                      <span className="num">
                        {fmtINR(Math.round(v))} <span className="text-muted">· {Math.round((v / spent) * 100)}%</span>
                      </span>
                    </div>
                    <Progress value={v} max={maxCat} className="mt-1" />
                  </button>
                ))}
              </div>
            </section>

            {/* Accounts */}
            <section className="card p-4">
              <h2 className="font-semibold">By account</h2>
              <div className="mt-2 divide-y divide-line text-sm">
                {!byAccount.size && <p className="py-1 text-faint">No transactions this month.</p>}
                {[...byAccount.entries()].map(([a, v]) => (
                  <button key={a} onClick={() => setFAccount(fAccount === a ? "" : a)} className={`flex w-full justify-between gap-3 py-2 text-left ${fAccount && fAccount !== a ? "opacity-50" : ""}`}>
                    <span className="truncate">{a}</span>
                    <span className="shrink-0 tabular-nums">
                      <span>−{fmtINR(Math.round(v.out))}</span>
                      {v.in > 0 && <span className="ml-2 text-accent">+{fmtINR(Math.round(v.in))}</span>}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <section className="card mt-4 p-4">
            <div className="font-semibold">Spending per day</div>
            <div className="mb-2 text-xs text-muted">Click a day to see its transactions</div>
            <BarChart bars={dailyBars} unit="₹" labelEvery={5} onPick={(d) => setFDay(fDay === d ? "" : d)} />
          </section>

          {/* Filters */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="input w-40 flex-1 py-1.5" />
            <select value={fAccount} onChange={(e) => setFAccount(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm" aria-label="Account">
              <option value="">All accounts</option>
              {[...new Set([...knownAccounts, ...visible.map((t) => t.account)])].map((a) => <option key={a}>{a}</option>)}
            </select>
            <select value={fCategory} onChange={(e) => setFCategory(e.target.value)} className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm" aria-label="Category">
              <option value="">All categories</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            {fDay && <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => setFDay("")}>{fmtDay(fDay, today)} ✕</button>}
            {filtersOn && (
              <button className="text-sm text-accent hover:underline" onClick={() => { setFAccount(""); setFCategory(""); setFDay(""); setQuery(""); }}>
                Clear
              </button>
            )}
            <label className="ml-auto flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> show hidden
            </label>
          </div>

          {/* List */}
          <div className="mt-3 space-y-3">
            {!filtered.length && <p className="card px-4 py-6 text-center text-sm text-faint">No transactions{filtersOn ? " match these filters" : " this month"}.</p>}
            {[...groups.entries()].map(([day, list]) => (
              <section key={day} className="card">
                <div className="flex justify-between border-b border-line px-4 py-2 text-xs font-semibold tracking-wide text-muted">
                  <span>{fmtDay(day, today).toUpperCase()}</span>
                  <span className="tabular-nums">−{fmtINR(Math.round(list.filter(isSpend).reduce((a, t) => a + t.amount, 0)))}</span>
                </div>
                <div className="divide-y divide-line">
                  {list.map((t) => (
                    <div key={t.id} className={`flex items-center gap-3 px-4 py-2.5 ${t.hidden ? "opacity-50" : ""}`}>
                      <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(t)}>
                        <div className="truncate font-medium">{t.merchant}</div>
                        <div className="truncate text-xs text-muted">
                          {t.account} · {t.mode} · {t.ts.slice(11, 16)}
                          {t.source === "manual" && " · added by you"}
                          {t.note && ` · ${t.note}`}
                        </div>
                      </button>
                      <select
                        value={t.category}
                        onChange={(e) => quickCategory(t, e.target.value)}
                        className={`hidden max-w-36 rounded-md border bg-card px-1.5 py-1 text-xs sm:block ${t.category === "Uncategorized" ? "border-[#f2a600]" : "border-line"}`}
                        aria-label={`Category for ${t.merchant}`}
                      >
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                      <div className={`w-24 shrink-0 text-right font-medium tabular-nums ${t.direction === "credit" ? "text-accent" : ""}`}>
                        {t.direction === "credit" ? "+" : "−"}
                        {t.currency && !t.amount ? `${t.currency} ${t.foreignAmount}` : fmtINR(t.amount)}
                        {t.currency && (
                          <div className={`text-[10px] font-normal ${t.amount ? "text-muted" : "text-[#b07800]"}`}>
                            {t.amount ? `${t.currency} ${t.foreignAmount}` : "set ₹ amount"}
                          </div>
                        )}
                        {NOT_SPEND.has(t.category) && <div className="text-[10px] font-normal text-muted">not counted</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      {editing && (
        <TxnDialog
          txn={editing === "new" ? null : editing}
          accounts={knownAccounts}
          onSave={save}
          onRemove={editing !== "new" ? () => remove(editing) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
