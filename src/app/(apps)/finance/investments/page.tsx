"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ErrorBanner } from "@/components/DateHeader";
import Icon from "@/components/Icon";
import { Kpi, PageHeader, Progress, Section } from "@/components/ui";
import { timeAgo } from "@/lib/dates";
import { ASSET_COLOR, ASSETS, KIND_LABEL, type Asset, type Holding } from "@/lib/finance/invest";
import HoldingDialog from "../_components/HoldingDialog";
import { StatementCard, UpstoxCard, type UpstoxState } from "../_components/InvestSources";

type Data = {
  holdings: Holding[];
  upstox: UpstoxState;
  navAt: string | null;
  statementAsOf: string | null;
  navError: string | null;
};

const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const pct = (n: number, d = 1) => `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`;
const share = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);
const shortDate = (k: string) => new Date(`${k}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function InvestmentsPage() {
  return (
    <Suspense>
      <InvestmentsView />
    </Suspense>
  );
}

function InvestmentsView() {
  const params = useSearchParams();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Holding | "new" | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/finance/investments", { cache: "no-store" });
    if (!res.ok) return setError("Could not load investments.");
    setData(await res.json());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  useEffect(() => {
    const u = params.get("upstox");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the result of the Upstox redirect once
    if (u === "ok") setNotice(`Upstox connected: ${params.get("count") ?? 0} holdings synced with live prices.`);
    else if (u === "nocreds") setError("Set up Upstox first (API key and secret).");
    else if (u) setError(u === "invalid" ? "Upstox login expired. Try again." : "Upstox login worked but holdings could not be read. Try Refresh.");
  }, [params]);

  const refresh = async () => {
    setBusy(true);
    const res = await fetch("/api/finance/investments/refresh", { method: "POST" }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (j?.upstox?.status === "login" && data?.upstox.configured) setError("Upstox needs a fresh login today. Use “Log in to Upstox”.");
    await load();
    setBusy(false);
  };

  const save = async (h: Holding) => {
    const res = await fetch("/api/finance/investments", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ holding: h }) });
    if (!res.ok) setError("Could not save that holding.");
    setEditing(null);
    await load();
  };
  const remove = async (id: string) => {
    await fetch(`/api/finance/investments?id=${id}`, { method: "DELETE" });
    setEditing(null);
    await load();
  };

  if (!data) return <p className="text-muted">{error || "Loading investments…"}</p>;

  const hs = data.holdings;
  const total = hs.reduce((a, h) => a + h.value, 0);
  const withCost = hs.filter((h) => h.invested != null && h.invested > 0);
  const invested = withCost.reduce((a, h) => a + (h.invested ?? 0), 0);
  const costValue = withCost.reduce((a, h) => a + h.value, 0);
  const gain = costValue - invested;
  const noCost = hs.filter((h) => !(h.invested != null && h.invested > 0));

  const byAsset = ASSETS.map((a) => ({ asset: a, value: hs.filter((h) => h.asset === a).reduce((s, h) => s + h.value, 0) })).filter((x) => x.value > 0);
  const platforms = [...new Set(hs.map((h) => h.platform))]
    .map((p) => {
      const items = hs.filter((h) => h.platform === p).sort((a, b) => b.value - a.value);
      return { platform: p, items, value: items.reduce((s, h) => s + h.value, 0) };
    })
    .sort((a, b) => b.value - a.value);
  const oldest = hs.length ? hs.map((h) => h.asOf).sort()[0] : null;
  const latest = hs.length ? hs.map((h) => h.asOf).sort().at(-1)! : null;
  const equityShare = share(byAsset.find((x) => x.asset === "Equity")?.value ?? 0, total);

  const up = data.upstox;
  const manualCount = hs.filter((h) => h.source === "manual").length;
  const sources = (
    <div className="mt-3">
      <div className="eyebrow mb-2">Sources</div>
      <div className="grid gap-3 md:grid-cols-3">
        <UpstoxCard state={up} onChanged={load} />
        <StatementCard
          asOf={data.statementAsOf}
          onImported={async (msg) => {
            setNotice(msg);
            await load();
          }}
        />
        <div className="card flex flex-col p-4">
          <div className="flex items-center justify-between">
            <span className="eyebrow">Manual</span>
            <span className="text-xs text-muted">{manualCount} holdings</span>
          </div>
          <p className="mt-2 flex-1 text-sm text-muted">Digital gold, smallcase, crypto and anything else without an API. Update the value from the app now and then.</p>
          <div className="mt-3">
            <button className="btn-primary" onClick={() => setEditing("new")}><Icon name="plus" size={15} /> Add holding</button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Investments"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${up.connected ? "bg-accent" : "bg-faint"}`} />
            {up.connected ? `Upstox live · synced ${timeAgo(up.lastSyncAt)}` : up.lastSyncAt ? `Upstox last synced ${timeAgo(up.lastSyncAt)}` : "Upstox not connected"}
            <span className="text-faint">·</span>
            Fund NAVs {data.navAt ? `checked ${timeAgo(data.navAt)}` : "not checked yet"}
          </span>
        }
        actions={
          <>
            <Link href="/finance" className="btn h-9">Spending</Link>
            {up.configured && !up.connected && (
              <a href="/api/finance/upstox/connect" className="btn h-9">Log in to Upstox</a>
            )}
            <button className="btn h-9" onClick={refresh} disabled={busy}>
              <Icon name="sync" size={15} className={busy ? "animate-spin" : ""} /> {busy ? "Refreshing" : "Refresh"}
            </button>
            <button className="btn-primary h-9" onClick={() => setEditing("new")}><Icon name="plus" size={15} /> Add</button>
          </>
        }
      />
      <ErrorBanner error={error || (up.lastError ? `Upstox: ${up.lastError}` : "")} onClose={() => setError("")} />
      {notice && (
        <div className="mb-3 flex justify-between gap-3 rounded-lg border border-accent/20 bg-accent-soft px-4 py-2.5 text-sm text-accent">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss"><Icon name="x" size={14} /></button>
        </div>
      )}

      {!hs.length && sources}
      {!hs.length && (
        <Section className="mt-3">
          <p className="text-sm text-muted">No investments yet. Add Paytm Gold, smallcase or any holding with “Add”, log in to Upstox, or import a CAS statement.</p>
        </Section>
      )}

      {hs.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Portfolio value" icon="chart" value={rupees(total)} hint={latest ? `Prices up to ${shortDate(latest)}` : undefined} />
            <Kpi label="Invested" icon="wallet" value={rupees(invested)} hint={noCost.length ? `${noCost.length} holdings without cost` : "All holdings"} />
            <Kpi
              label="Gain / loss"
              icon="arrowUp"
              value={<span className={gain >= 0 ? "text-accent" : "text-danger"}>{(gain >= 0 ? "+" : "−") + rupees(Math.abs(gain)).slice(1)}</span>}
              hint={invested > 0 ? `${pct(share(gain, invested))} on holdings with cost` : "Add costs to see gains"}
            />
            <Kpi label="Equity share" icon="list" value={`${equityShare.toFixed(0)}%`} hint={`${hs.length} holdings · ${platforms.length} places`} />
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <Section className="lg:col-span-2" title="Asset allocation" right={<span className="num text-xs text-muted">{rupees(total)}</span>}>
              <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded" role="img" aria-label="Allocation by asset class">
                {byAsset.map((x) => (
                  <div
                    key={x.asset}
                    title={`${x.asset}: ${rupees(x.value)} (${share(x.value, total).toFixed(1)}%)`}
                    className="h-full first:rounded-l last:rounded-r"
                    style={{ width: `${share(x.value, total)}%`, background: ASSET_COLOR[x.asset as Asset] }}
                  />
                ))}
              </div>
              <table className="mt-4 w-full text-sm">
                <thead>
                  <tr className="text-[11px] font-semibold tracking-wider text-faint uppercase">
                    <th className="pb-1.5 text-left">Asset class</th>
                    <th className="pb-1.5 text-right">Value</th>
                    <th className="pb-1.5 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {byAsset.map((x) => (
                    <tr key={x.asset} className="border-t border-line">
                      <td className="py-2">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: ASSET_COLOR[x.asset as Asset] }} />
                          {x.asset}
                        </span>
                      </td>
                      <td className="num py-2 text-right">{rupees(x.value)}</td>
                      <td className="num py-2 text-right font-semibold">{share(x.value, total).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title="Where it's held">
              <div className="space-y-3">
                {platforms.map((p) => (
                  <div key={p.platform}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{p.platform}</span>
                      <span className="num shrink-0 text-muted">
                        {rupees(p.value)} · <span className="font-semibold text-ink">{share(p.value, total).toFixed(1)}%</span>
                      </span>
                    </div>
                    <Progress value={p.value} max={total} className="mt-1" />
                  </div>
                ))}
              </div>
              {oldest && latest && oldest !== latest && (
                <p className="mt-4 text-xs text-faint">Some prices are older (from {shortDate(oldest)}). Stocks update when you log in to Upstox; funds update daily from AMFI.</p>
              )}
            </Section>
          </div>

          {sources}

          <div className="mt-3 space-y-3">
            {platforms.map((p) => (
              <Section key={p.platform} pad={false} title={p.platform} right={<span className="num text-xs text-muted">{p.items.length} · {rupees(p.value)}</span>}>
                <div className="overflow-x-auto border-t border-line">
                  <table className="w-full min-w-[40rem] text-sm">
                    <thead>
                      <tr className="text-[11px] font-semibold tracking-wider text-faint uppercase">
                        <th className="px-4 py-2 text-left sm:px-5">Holding</th>
                        <th className="px-2 py-2 text-right">Units</th>
                        <th className="px-2 py-2 text-right">Price</th>
                        <th className="px-2 py-2 text-right">Invested</th>
                        <th className="px-2 py-2 text-right">Value</th>
                        <th className="px-4 py-2 text-right sm:px-5">Gain</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.items.map((h) => {
                        const g = h.invested ? h.value - h.invested : null;
                        return (
                          <tr key={h.id} onClick={() => setEditing(h)} className="cursor-pointer border-t border-line hover:bg-hover">
                            <td className="px-4 py-2.5 sm:px-5">
                              <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: ASSET_COLOR[h.asset] }} title={h.asset} />
                                <span className="font-medium">{h.name}</span>
                              </div>
                              <div className="mt-0.5 pl-[18px] text-xs text-muted">
                                {KIND_LABEL[h.kind]} · {h.asset} · {h.priceSource === "amfi" ? "NAV" : "price"} {shortDate(h.asOf)}
                              </div>
                            </td>
                            <td className="num px-2 py-2.5 text-right text-muted">{h.units != null ? h.units.toLocaleString("en-IN", { maximumFractionDigits: 3 }) : "–"}</td>
                            <td className="num px-2 py-2.5 text-right text-muted">{h.price != null ? h.price.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "–"}</td>
                            <td className="num px-2 py-2.5 text-right">{h.invested ? rupees(h.invested) : <span className="text-faint">–</span>}</td>
                            <td className="num px-2 py-2.5 text-right font-semibold">{rupees(h.value)}</td>
                            <td className={`num px-4 py-2.5 text-right sm:px-5 ${g == null ? "text-faint" : g >= 0 ? "text-accent" : "text-danger"}`}>
                              {g == null ? "–" : (
                                <>
                                  {(g >= 0 ? "+" : "−") + rupees(Math.abs(g)).slice(1)}
                                  <div className="text-xs">{pct(share(g, h.invested!))}</div>
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Section>
            ))}
          </div>
        </>
      )}

      {editing && (
        <HoldingDialog
          holding={editing === "new" ? null : editing}
          platforms={platforms.map((p) => p.platform)}
          onSave={save}
          onDelete={remove}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
