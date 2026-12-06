"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import BarChart from "@/components/BarChart";
import Icon from "@/components/Icon";
import { Kpi, PageHeader, Progress, Ring, Section } from "@/components/ui";
import { addDays, fromKey, todayKey } from "@/lib/dates";
import * as D from "@/lib/diet";
import { fmtINR, isIncome, isSpend, type Txn } from "@/lib/finance/types";
import * as G from "@/lib/gym";
import { normalizeWeeks, weekStart, weekStats, type Weeks } from "@/lib/notes";

type Balance = { account: string; type: "bank" | "card"; current: number; available: number | null };
type Data = {
  gym: Record<string, G.GymDay>;
  diet: Record<string, D.DietDay>;
  goals: D.Goals;
  txns: Txn[];
  balances: Balance[];
  weeks: Weeks;
};

async function getJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url, { cache: "no-store" }).catch(() => null);
  return r?.ok ? r.json() : null;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const short = (k: string) => fromKey(k).toLocaleDateString("en-IN", { weekday: "short" });

export default function Today() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const today = todayKey();

  useEffect(() => {
    (async () => {
      const month = today.slice(0, 7);
      const [gym, diet, goals, txns, balances, notes] = await Promise.all([
        getJson<{ items: Record<string, G.GymDay> }>("/api/gym"),
        getJson<{ items: Record<string, D.DietDay> }>("/api/diet/days"),
        getJson<{ items: { goals?: Partial<D.Goals> } }>("/api/diet/goals"),
        getJson<{ txns: Txn[] }>(`/api/finance/txns?month=${month}`),
        getJson<{ balances: Balance[] }>("/api/finance/balances"),
        getJson<{ weeks: Weeks }>("/api/notes"),
      ]);
      setData({
        gym: gym?.items ?? {},
        diet: diet?.items ?? {},
        goals: { ...D.DEFAULT_GOALS, ...goals?.items.goals },
        txns: txns?.txns ?? [],
        balances: balances?.balances ?? [],
        weeks: normalizeWeeks(notes?.weeks ?? {}),
      });
    })();
  }, [today]);

  const dateLine = fromKey(today).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  if (!data) {
    return (
      <>
        <PageHeader eyebrow={dateLine} title={greeting()} subtitle="Loading today's numbers…" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="card h-[118px] animate-pulse bg-track/40" />)}
        </div>
      </>
    );
  }

  // Diet
  const food = D.totals(D.normalizeDay(data.diet[today]).entries);
  const kcalGoal = data.goals.kcal ?? 1700;
  const proteinGoal = data.goals.protein ?? 100;
  const kcalLeft = kcalGoal - food.kcal;

  // Gym
  const gymDay = G.normalizeDay(data.gym[today]);
  const steps = gymDay.steps ?? 0;
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const sessions = last7.filter((k) => G.normalizeDay(data.gym[k]).exercises.length > 0).length;
  const stepDaysHit = last7.filter((k) => (G.normalizeDay(data.gym[k]).steps ?? 0) >= G.STEP_GOAL).length;

  // Finance
  const spentToday = data.txns.filter((t) => t.day === today && isSpend(t)).reduce((a, t) => a + t.amount, 0);
  const spentMonth = data.txns.filter(isSpend).reduce((a, t) => a + t.amount, 0);
  const receivedMonth = data.txns.filter(isIncome).reduce((a, t) => a + t.amount, 0);
  const byCat = new Map<string, number>();
  for (const t of data.txns.filter(isSpend)) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
  const topCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const bank = data.balances.filter((b) => b.type === "bank").reduce((a, b) => a + b.current, 0);
  const cards = data.balances.filter((b) => b.type === "card");

  // Notes
  const thisWeek = weekStart(new Date());
  const ws = weekStats(data.weeks, thisWeek, thisWeek);

  const kcalBars = last7.map((k) => {
    const t = D.totals(D.normalizeDay(data.diet[k]).entries);
    return { key: k, label: short(k), value: t.kcal, tip: `${t.kcal.toLocaleString("en-IN")} kcal · ${t.protein} g protein` };
  });
  const stepBars = last7.map((k) => {
    const s = G.normalizeDay(data.gym[k]).steps ?? 0;
    return { key: k, label: short(k), value: s, tip: `${s.toLocaleString("en-IN")} steps` };
  });
  const loggedDays = kcalBars.filter((b) => b.value > 0);
  const avgKcal = loggedDays.length ? Math.round(loggedDays.reduce((a, b) => a + b.value, 0) / loggedDays.length) : 0;

  return (
    <>
      <PageHeader eyebrow={dateLine} title={greeting()} subtitle="Your day at a glance." />

      {/* Headline KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          href="/diet"
          label="Calories"
          icon="flame"
          value={food.kcal.toLocaleString("en-IN")}
          goal={kcalGoal}
          progress={food.kcal}
          tone={kcalLeft < 0 ? "danger" : "accent"}
          hint={kcalLeft >= 0 ? `${kcalLeft.toLocaleString("en-IN")} kcal left` : `${(-kcalLeft).toLocaleString("en-IN")} kcal over`}
        />
        <Kpi
          href="/diet"
          label="Protein"
          icon="protein"
          value={food.protein}
          unit="g"
          goal={proteinGoal}
          progress={food.protein}
          hint={food.protein >= proteinGoal ? "Goal reached" : `${Math.round((proteinGoal - food.protein) * 10) / 10} g to go`}
        />
        <Kpi
          href="/gym"
          label="Steps"
          icon="steps"
          value={steps.toLocaleString("en-IN")}
          goal={G.STEP_GOAL}
          progress={steps}
          hint={steps >= G.STEP_GOAL ? "Minimum reached" : `${(G.STEP_GOAL - steps).toLocaleString("en-IN")} to the minimum`}
        />
        <Kpi
          href="/finance"
          label="Spent today"
          icon="wallet"
          value={fmtINR(spentToday)}
          hint={`${fmtINR(spentMonth)} this month`}
        />
      </div>

      {/* Trends */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section
          title="Calories · last 7 days"
          right={<span className="num text-xs text-muted">avg {avgKcal.toLocaleString("en-IN")} kcal</span>}
        >
          <BarChart bars={kcalBars} unit="kcal" goal={kcalGoal} goalLabel="goal" onPick={(k) => router.push(`/diet?date=${k}`)} />
        </Section>
        <Section
          title="Steps · last 7 days"
          right={<span className="num text-xs text-muted">{stepDaysHit}/7 days ≥ {G.STEP_GOAL.toLocaleString("en-IN")}</span>}
        >
          <BarChart bars={stepBars} color="#2a78c4" unit="steps" goal={G.STEP_GOAL} goalLabel="min" onPick={(k) => router.push(`/gym?date=${k}`)} />
        </Section>
      </div>

      {/* Areas */}
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <Section title="Workout" right={<Link href="/gym" className="btn-ghost">Open <Icon name="chevronRight" size={14} /></Link>}>
          {gymDay.exercises.length ? (
            <>
              <div className="text-lg font-semibold">{gymDay.muscles.join(" + ") || "Workout"}</div>
              <div className="num mt-0.5 text-sm text-muted">
                {gymDay.exercises.length} exercises · {G.daySummary(gymDay).sets} sets
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-semibold">Not logged yet</div>
              <div className="mt-0.5 text-sm text-muted">Start Chest day, Leg day or any plan.</div>
            </>
          )}
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-muted">Sessions, last 7 days</span>
            <span className="num font-semibold">{sessions}</span>
          </div>
          <div className="mt-2 flex gap-1">
            {last7.map((k) => (
              <div
                key={k}
                title={`${short(k)}: ${G.normalizeDay(data.gym[k]).muscles.join(", ") || "rest"}`}
                className={`h-2 flex-1 rounded-full ${G.normalizeDay(data.gym[k]).exercises.length ? "bg-accent" : "bg-track"}`}
              />
            ))}
          </div>
        </Section>

        <Section title="Money · this month" right={<Link href="/finance" className="btn-ghost">Open <Icon name="chevronRight" size={14} /></Link>}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-muted">Spent</div>
              <div className="num text-lg font-semibold">{fmtINR(spentMonth)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">Received</div>
              <div className="num text-lg font-semibold text-accent">{fmtINR(receivedMonth)}</div>
            </div>
          </div>
          {topCats.length > 0 && (
            <div className="mt-3 space-y-2">
              {topCats.map(([c, v]) => (
                <div key={c}>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted">{c}</span>
                    <span className="num">{fmtINR(v)}</span>
                  </div>
                  <Progress value={v} max={topCats[0][1]} tone="muted" className="mt-1" />
                </div>
              ))}
            </div>
          )}
          {data.balances.length > 0 && (
            <div className="mt-4 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">Bank balance</span>
                <span className="num font-semibold">{fmtINR(bank)}</span>
              </div>
              {cards.map((c) => (
                <div key={c.account} className="mt-1 flex justify-between">
                  <span className="text-muted">Card available</span>
                  <span className="num font-semibold">{fmtINR(c.available ?? 0)}</span>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="This week's tasks" right={<Link href="/notes" className="btn-ghost">Open <Icon name="chevronRight" size={14} /></Link>}>
          <div className="flex items-center gap-4">
            <Ring value={ws.done} max={ws.total || 1} size={92} stroke={8}>
              <span className="num text-lg font-semibold">{ws.total ? Math.round((ws.done / ws.total) * 100) : 0}%</span>
            </Ring>
            <div className="space-y-1 text-sm">
              <div><span className="num font-semibold">{ws.done}</span> <span className="text-muted">done</span></div>
              <div><span className="num font-semibold">{ws.open}</span> <span className="text-muted">open</span></div>
              <div><span className="num font-semibold">{ws.moved}</span> <span className="text-muted">moved</span></div>
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}
