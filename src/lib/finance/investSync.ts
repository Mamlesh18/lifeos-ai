import { fin, type HoldingDoc } from "./db";
import { decrypt } from "./google";
import type { UpstoxCreds } from "./invest";
import { amfiNavs, ASSETS, KINDS, round2, upstoxHoldings, type Holding } from "./invest";

const NAV_EVERY_MS = 6 * 3600_000;
export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export const toHolding = ({ _id, ...rest }: HoldingDoc): Holding => ({ id: _id, ...rest });

/** Re-price every non-Upstox holding that has an ISIN from AMFI's daily NAV file (at most every 6 h unless forced). */
export async function refreshNavs(force = false) {
  const { holdings, meta } = await fin();
  const m = await meta.findOne({ _id: "investments" });
  if (!force && m?.navAt && Date.now() - m.navAt.getTime() < NAV_EVERY_MS) return { updated: 0, skipped: true };
  const list = await holdings.find({ isin: { $type: "string" }, source: { $ne: "upstox" }, units: { $gt: 0 } }).toArray();
  let updated = 0;
  if (list.length) {
    const navs = await amfiNavs();
    for (const h of list) {
      const nav = navs.get(h.isin!);
      if (!nav || nav.date < h.asOf) continue;
      await holdings.updateOne({ _id: h._id }, { $set: { price: nav.nav, value: round2(nav.nav * (h.units ?? 0)), asOf: nav.date, priceSource: "amfi" } });
      updated++;
    }
  }
  await meta.updateOne({ _id: "investments" }, { $set: { navAt: new Date() } }, { upsert: true });
  return { updated, skipped: false };
}

/** Pull Upstox holdings with the stored token. Returns "login" when a (daily) Upstox login is needed. */
export async function syncUpstox(): Promise<{ status: "ok"; count: number } | { status: "login" | "off"; error?: string }> {
  const { holdings, meta } = await fin();
  const m = await meta.findOne({ _id: "upstox" });
  if (!m?.token) return { status: "off" };
  if (!m.expires || m.expires <= new Date()) return { status: "login" };
  try {
    const fresh = await upstoxHoldings(decrypt(m.token), istToday());
    const ids = fresh.map((h) => h.id);
    const isins = fresh.map((h) => h.isin).filter((x): x is string => Boolean(x));
    await holdings.deleteMany({ source: "upstox", _id: { $nin: ids } });
    // Upstox is the live view of the Upstox demat account, so it replaces statement rows for it,
    // and any statement folio of a fund Upstox also reports.
    await holdings.deleteMany({ source: "cas", $or: [{ platform: "Upstox" }, { isin: { $in: isins } }] });
    for (const { id, ...rest } of fresh) await holdings.updateOne({ _id: id }, { $set: rest }, { upsert: true });
    await meta.updateOne({ _id: "upstox" }, { $set: { lastSyncAt: new Date(), lastError: null } });
    return { status: "ok", count: fresh.length };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "UPSTOX_EXPIRED") {
      await meta.updateOne({ _id: "upstox" }, { $set: { token: null, expires: null } });
      return { status: "login" };
    }
    await meta.updateOne({ _id: "upstox" }, { $set: { lastError: msg } });
    return { status: "login", error: msg };
  }
}

/** Upstox app credentials: env vars win, else the ones saved on the Investments page. */
export async function upstoxCreds(): Promise<UpstoxCreds | null> {
  if (process.env.UPSTOX_API_KEY && process.env.UPSTOX_API_SECRET) return { apiKey: process.env.UPSTOX_API_KEY, apiSecret: process.env.UPSTOX_API_SECRET };
  const m = await (await fin()).meta.findOne({ _id: "upstox" });
  if (!m?.apiKey || !m.apiSecret) return null;
  return { apiKey: m.apiKey, apiSecret: decrypt(m.apiSecret) };
}

/**
 * Replace all statement holdings with a new statement's. Costs you corrected by hand are kept,
 * plus any new money the statement shows since (statement cost now minus statement cost then).
 */
export async function importStatement(list: Holding[], asOf: string, statementTotal: number | null) {
  const { holdings, meta } = await fin();
  const live = await holdings.find({ source: "upstox" }, { projection: { isin: 1 } }).toArray();
  const liveIsins = new Set(live.map((h) => h.isin));
  const upstoxOn = live.length > 0;
  const keep = list.filter((h) => !(h.isin && liveIsins.has(h.isin)) && !(upstoxOn && h.platform === "Upstox"));
  const old = await holdings.find({ source: "cas" }).toArray();
  const edited = new Map(old.filter((h) => h.costEdited).map((h) => [`${h.platform}|${h.isin}`, h]));
  await holdings.deleteMany({ source: "cas" });
  for (const h of keep) {
    const prev = edited.get(`${h.platform}|${h.isin}`);
    const { id, ...rest } = h;
    rest.statementCost = h.invested ?? null;
    if (prev) {
      rest.invested = round2((prev.invested ?? 0) + Math.max(0, (h.invested ?? 0) - (prev.statementCost ?? 0)));
      rest.costEdited = true;
    }
    await holdings.updateOne({ _id: id }, { $set: rest }, { upsert: true });
  }
  await meta.updateOne({ _id: "investments" }, { $set: { statementAsOf: asOf, statementTotal } }, { upsert: true });
  const nav = await refreshNavs(true).catch((e) => ({ error: (e as Error).message }));
  return { imported: keep.length, skipped: list.length - keep.length, nav };
}

/** Validate a holding sent by the client or an import. */
export function cleanHolding(x: unknown): Holding | null {
  if (!x || typeof x !== "object") return null;
  const h = x as Record<string, unknown>;
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : NaN);
  const str = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const id = str(h.id, 40);
  const kind = KINDS.includes(h.kind as never) ? (h.kind as Holding["kind"]) : null;
  const asset = ASSETS.includes(h.asset as never) ? (h.asset as Holding["asset"]) : null;
  const source = h.source === "cas" || h.source === "manual" || h.source === "upstox" ? h.source : null;
  const value = num(h.value);
  const units = num(h.units);
  const price = num(h.price);
  const invested = num(h.invested);
  const asOf = str(h.asOf, 10);
  const isin = str(h.isin, 12) || null;
  if (!/^[a-z0-9]{1,40}$/.test(id) || !kind || !asset || !source || !str(h.name) || !str(h.platform, 40)) return null;
  if (value === null || Number.isNaN(value) || [units, price, invested].some((v) => Number.isNaN(v))) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || (isin && !/^IN[A-Z0-9]{10}$/.test(isin))) return null;
  return { id, source, platform: str(h.platform, 40), kind, asset, name: str(h.name), isin, units, price, invested, value: round2(value!), asOf, priceSource: ["cas", "amfi", "upstox", "manual"].includes(h.priceSource as string) ? (h.priceSource as Holding["priceSource"]) : source === "manual" ? "manual" : source };
}
