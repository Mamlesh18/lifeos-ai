// Investments: holdings from three places, valued in ₹.
//   cas     - imported from a CDSL/CAMS consolidated account statement (mutual fund folios, demat ETFs/stocks)
//   upstox  - pulled from the Upstox API (demat holdings + MFs bought on Upstox)
//   manual  - typed in (Paytm Gold, smallcase, Mudrex, ...)
// Mutual funds and ETFs with an ISIN are re-priced daily from AMFI's public NAV file.

export const ASSETS = ["Equity", "Debt", "Arbitrage", "Gold", "Hybrid", "Multi-asset", "Silver", "Crypto", "Other"] as const;
export type Asset = (typeof ASSETS)[number];

/** Fixed colour per asset class (categorical palette, fixed order; never cycled). */
export const ASSET_COLOR: Record<Asset, string> = {
  Equity: "#257de0",
  Debt: "#f47230",
  Arbitrage: "#00b894",
  Gold: "#f2a600",
  Hybrid: "#ee7fac",
  "Multi-asset": "#008a17",
  Silver: "#6a4ce2",
  Crypto: "#ec4647",
  Other: "#94a3b8",
};

export const KINDS = ["stock", "etf", "mf", "gold", "crypto", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { stock: "Stock", etf: "ETF", mf: "Mutual fund", gold: "Digital gold", crypto: "Crypto", other: "Other" };

export type Holding = {
  id: string;
  source: "cas" | "upstox" | "manual";
  platform: string; // where it is held: "Upstox", "MF folios", "Paytm Gold", ...
  kind: Kind;
  asset: Asset;
  name: string;
  isin?: string | null;
  units?: number | null;
  price?: number | null; // latest price / NAV per unit
  invested?: number | null; // cost; null when unknown
  value: number;
  asOf: string; // date of the price, "YYYY-MM-DD"
  priceSource?: "cas" | "amfi" | "upstox" | "manual";
  statementCost?: number | null; // cost as printed in the last statement
  costEdited?: boolean; // you corrected the cost by hand; later statements only add new money
};

/** Best guess of asset class from the security / scheme name. */
export function classify(name: string, kind: Kind): Asset {
  const n = name.toLowerCase();
  if (kind === "gold" || /\bgold\b/.test(n)) return "Gold";
  if (/\bsilver\b/.test(n)) return "Silver";
  if (kind === "crypto" || /bitcoin|crypto|mudrex/.test(n)) return "Crypto";
  if (/arbitrage/.test(n)) return "Arbitrage";
  if (/multi asset|multi-asset/.test(n)) return "Multi-asset";
  if (/hybrid|balanced advantage|equity savings|dynamic asset/.test(n)) return "Hybrid";
  if (/g-?sec|gilt|bond|debt|liquid|money market|overnight|corporate|banking & psu|treasury|income|duration|credit/.test(n)) return "Debt";
  return "Equity";
}

export const round2 = (x: number) => Math.round(x * 100) / 100;

// ---------- AMFI NAV ----------

/** ISIN -> { nav, date "YYYY-MM-DD" } from https://portal.amfiindia.com/spages/NAVAll.txt */
export async function amfiNavs(): Promise<Map<string, { nav: number; date: string }>> {
  const res = await fetch("https://portal.amfiindia.com/spages/NAVAll.txt", { cache: "no-store" });
  if (!res.ok) throw new Error(`AMFI NAV ${res.status}`);
  const text = await res.text();
  const months: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
  const out = new Map<string, { nav: number; date: string }>();
  for (const line of text.split("\n")) {
    const p = line.split(";");
    if (p.length < 6) continue;
    const nav = Number(p[p.length - 2]);
    const d = p[p.length - 1].trim().match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
    if (!Number.isFinite(nav) || nav <= 0 || !d || !months[d[2]]) continue;
    const date = `${d[3]}-${months[d[2]]}-${d[1]}`;
    for (const isin of [p[1], p[2]]) if (/^IN[A-Z0-9]{10}$/.test(isin?.trim() ?? "")) out.set(isin.trim(), { nav, date });
  }
  return out;
}

// ---------- Upstox ----------

export const UPSTOX_REDIRECT_PATH = "/api/finance/upstox/callback";

export type UpstoxCreds = { apiKey: string; apiSecret: string };

export function upstoxAuthUrl(creds: UpstoxCreds, origin: string, state: string) {
  const p = new URLSearchParams({
    response_type: "code",
    client_id: creds.apiKey,
    redirect_uri: origin + UPSTOX_REDIRECT_PATH,
    state,
  });
  return `https://api.upstox.com/v2/login/authorization/dialog?${p}`;
}

export async function upstoxExchange(creds: UpstoxCreds, code: string, origin: string): Promise<string> {
  const res = await fetch("https://api.upstox.com/v2/login/authorization/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      code,
      client_id: creds.apiKey,
      client_secret: creds.apiSecret,
      redirect_uri: origin + UPSTOX_REDIRECT_PATH,
      grant_type: "authorization_code",
    }),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.access_token) throw new Error(`Upstox token ${res.status}: ${j?.errors?.[0]?.message ?? "no token"}`);
  return j.access_token as string;
}

/** Upstox access tokens expire at 3:30 AM IST the next day. */
export function upstoxExpiry(now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  const exp = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 3, 30) - 5.5 * 3600_000);
  if (exp <= now) exp.setUTCDate(exp.getUTCDate() + 1);
  return exp;
}

type UpstoxStock = { isin: string; company_name?: string; trading_symbol?: string; tradingsymbol?: string; quantity: number; t1_quantity?: number; average_price: number; last_price: number };
type UpstoxMf = { instrument_key?: string; fund: string; quantity: number; average_price: number; last_price: number; last_price_date?: string };

async function upstoxGet<T>(path: string, token: string): Promise<T[]> {
  const res = await fetch(`https://api.upstox.com/v2${path}`, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, cache: "no-store" });
  const j = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("UPSTOX_EXPIRED");
  if (!res.ok || j?.status !== "success") throw new Error(`Upstox ${path} ${res.status}: ${j?.errors?.[0]?.message ?? "failed"}`);
  return (j.data ?? []) as T[];
}

/** Current Upstox holdings as Holding records (ids "u" + ISIN). MF holdings are optional. */
export async function upstoxHoldings(token: string, today: string): Promise<Holding[]> {
  const stocks = await upstoxGet<UpstoxStock>("/portfolio/long-term-holdings", token);
  const mfs = await upstoxGet<UpstoxMf>("/mf/holdings", token).catch((e) => {
    if ((e as Error).message === "UPSTOX_EXPIRED") throw e;
    return [] as UpstoxMf[]; // MF routes may not be enabled for the app
  });
  const out: Holding[] = [];
  for (const s of stocks) {
    const units = (s.quantity ?? 0) + (s.t1_quantity ?? 0);
    if (!units || !s.isin) continue;
    const name = s.company_name || s.trading_symbol || s.tradingsymbol || s.isin;
    const kind: Kind = /^INF/.test(s.isin) ? "etf" : "stock";
    out.push({
      id: `u${s.isin}`.toLowerCase(),
      source: "upstox",
      platform: "Upstox",
      kind,
      asset: classify(name, kind),
      name,
      isin: s.isin,
      units,
      price: s.last_price,
      invested: s.average_price ? round2(s.average_price * units) : null,
      value: round2(s.last_price * units),
      asOf: today,
      priceSource: "upstox",
    });
  }
  for (const m of mfs) {
    if (!m.quantity) continue;
    const isin = m.instrument_key && /^IN[A-Z0-9]{10}$/.test(m.instrument_key) ? m.instrument_key : null;
    out.push({
      id: `u${isin ?? m.fund.replace(/[^a-z0-9]/gi, "").slice(0, 20)}`.toLowerCase(),
      source: "upstox",
      platform: "Upstox",
      kind: "mf",
      asset: classify(m.fund, "mf"),
      name: m.fund,
      isin,
      units: m.quantity,
      price: m.last_price,
      invested: m.average_price ? round2(m.average_price * m.quantity) : null,
      value: round2(m.last_price * m.quantity),
      asOf: m.last_price_date?.slice(0, 10) || today,
      priceSource: "upstox",
    });
  }
  return out;
}
