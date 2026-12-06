"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import BarChart from "@/components/BarChart";
import { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import { Kpi, Progress, Section, Segmented, WeekHeader } from "@/components/ui";
import { addDays, dow, fmtDate, shortDate, todayKey, weekKeys } from "@/lib/dates";
import { fmtINR, isIncome, isSpend, type Txn } from "@/lib/finance/types";

const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/** Week view of money: spent / received / net with last-week comparison, daily spend, categories, transactions. */
export default function FinanceWeek({ date }: { date: string }) {
  const router = useRouter();
  const today = todayKey();
  const week = weekKeys(date);
  const prevStart = addDays(week[0], -7);
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let off = false;
    fetch(`/api/finance/txns?from=${prevStart}&to=${week[6]}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => !off && setTxns(j.txns))
      .catch(() => !off && setError("Couldn't load transactions."));
    return () => void (off = true);
  }, [prevStart, week[6]]); // eslint-disable-line react-hooks/exhaustive-deps

  const goWeek = (d: string) => router.replace(`/finance?view=week${weekKeys(d).includes(today) ? "" : `&date=${d}`}`, { scroll: false });
  const month = date.slice(0, 7);
  const header = (
    <WeekHeader eyebrow="Finance" week={week} today={today} onGo={goWeek}>
      <Segmented
        options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]}
        value="week"
        onChange={() => router.replace(month === today.slice(0, 7) ? "/finance" : `/finance?month=${month}`, { scroll: false })}
      />
      <Link href="/finance/investments" className="btn h-9"><Icon name="chart" size={15} /> Investments</Link>
    </WeekHeader>
  );

  if (!txns) return <div>{header}<p className="text-muted">{error || "Loading…"}</p></div>;

  const inWeek = txns.filter((t) => t.day >= week[0] && t.day <= week[6] && !t.hidden);
  const lastWeek = txns.filter((t) => t.day < week[0] && !t.hidden);
  const spend = inWeek.filter(isSpend);
  const spent = spend.reduce((a, t) => a + t.amount, 0);
  const received = inWeek.filter(isIncome).reduce((a, t) => a + t.amount, 0);
  const prevSpent = lastWeek.filter(isSpend).reduce((a, t) => a + t.amount, 0);
  const elapsed = week.filter((k) => k <= today).length || 7;
  const change = prevSpent > 0 ? ((spent - prevSpent) / prevSpent) * 100 : null;

  const byCat = new Map<string, number>();
  for (const t of spend) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);

  const bars = week.map((k) => ({ key: k, label: dow(k), value: Math.round(spend.filter((t) => t.day === k).reduce((a, t) => a + t.amount, 0)), tip: fmtDate(k) }));
  const top = [...bars].sort((a, b) => b.value - a.value)[0];

  const byDay = week
    .slice()
    .reverse()
    .map((k) => ({ key: k, list: inWeek.filter((t) => t.day === k) }))
    .filter((d) => d.list.length);

  return (
    <div>
      {header}
      <ErrorBanner error={error} onClose={() => setError("")} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Spent"
          icon="wallet"
          value={rupees(spent)}
          hint={change == null ? "No spending last week to compare" : <span className={change > 0 ? "text-danger" : "text-accent"}>{change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}% vs last week ({rupees(prevSpent)})</span>}
        />
        <Kpi label="Received" icon="arrowDown" value={<span className="text-accent">{rupees(received)}</span>} hint={`${inWeek.filter(isIncome).length} credits`} />
        <Kpi label="Net" icon="list" value={<span className={received - spent >= 0 ? "text-accent" : "text-danger"}>{(received - spent >= 0 ? "+" : "−") + rupees(Math.abs(received - spent))}</span>} hint="Received minus spent" />
        <Kpi label="Per day" icon="calendar" value={rupees(spent / elapsed)} hint={top && top.value ? `Biggest: ${dow(top.key)} ${rupees(top.value)}` : "No spending yet"} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Section className="lg:col-span-2" title="Spending per day">
          <BarChart bars={bars} unit="₹" onPick={(k) => router.push(`/finance?month=${k.slice(0, 7)}`)} />
        </Section>
        <Section title="By category">
          {!cats.length && <p className="text-sm text-faint">No spending this week.</p>}
          <div className="space-y-2.5">
            {cats.slice(0, 8).map(([c, v]) => (
              <div key={c}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{c}</span>
                  <span className="num shrink-0 text-muted">
                    {rupees(v)} · <span className="font-semibold text-ink">{spent ? Math.round((v / spent) * 100) : 0}%</span>
                  </span>
                </div>
                <Progress value={v} max={cats[0][1]} className="mt-1" />
              </div>
            ))}
          </div>
        </Section>
      </div>

      <Section className="mt-3" title={`Transactions · ${inWeek.length}`} pad={false} right={<Link href={`/finance?month=${month}`} className="btn-ghost text-xs">Edit in month view <Icon name="chevronRight" size={13} /></Link>}>
        <div className="border-t border-line">
          {!byDay.length && <p className="px-5 py-3 text-sm text-faint">No transactions this week.</p>}
          {byDay.map((d) => (
            <div key={d.key}>
              <div className="flex justify-between bg-hover/60 px-4 py-1.5 text-xs font-semibold text-muted sm:px-5">
                <span>{d.key === today ? "Today" : `${dow(d.key)}, ${shortDate(d.key)}`}</span>
                <span className="num">{rupees(d.list.filter(isSpend).reduce((a, t) => a + t.amount, 0))} spent</span>
              </div>
              {d.list.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-sm sm:px-5">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{t.merchant}</div>
                    <div className="truncate text-xs text-muted">{t.category} · {t.account}</div>
                  </div>
                  <span className={`num shrink-0 font-semibold ${t.direction === "credit" ? "text-accent" : ""}`}>
                    {t.direction === "credit" ? "+" : "−"}
                    {fmtINR(t.amount)}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
