// Parser for the CDSL Consolidated Account Statement (CAS) PDF: demat holdings ("HOLDING STATEMENT")
// per demat account, and mutual fund folios ("MUTUAL FUND UNITS HELD AS ON"). Works on positioned
// text: every holding row is anchored on its ISIN; numbers sit on the same line, and the security /
// scheme name wraps on the lines around it.
import { extractTextItems, getDocumentProxy } from "unpdf";
import { classify, round2, type Holding, type Kind } from "./invest";

type Item = { str: string; x: number; y: number };
type Line = { y: number; items: Item[]; text: string };

const ISIN = /^IN[A-Z0-9]{10}$/;
const NUM = /^-?[\d,]*\.?\d+$/;
const num = (s: string) => Number(s.replace(/,/g, ""));
const isNum = (s: string) => NUM.test(s.trim());

export type CasResult = {
  asOf: string; // "YYYY-MM-DD"
  holdings: Holding[];
  statementTotal: number | null; // "Total Portfolio Value" printed in the statement
  parsedTotal: number;
};

export class CasError extends Error {
  constructor(public code: "password" | "badpassword" | "unreadable" | "format", message: string) {
    super(message);
  }
}

function lines(page: Item[]): Line[] {
  const rows: Line[] = [];
  for (const it of [...page].sort((a, b) => b.y - a.y)) {
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 1.5);
    if (row) row.items.push(it);
    else rows.push({ y: it.y, items: [it], text: "" });
  }
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    r.text = r.items.map((i) => i.str).join(" ");
  }
  return rows;
}

const PLATFORMS: [RegExp, string][] = [
  [/UPSTOX|RKSV/i, "Upstox"],
  [/ZERODHA/i, "Zerodha"],
  [/GROWW/i, "Groww"],
  [/ANGEL/i, "Angel One"],
  [/INDSTOCKS|INDMONEY/i, "INDmoney"],
  [/ICICI/i, "ICICI Direct"],
  [/HDFC/i, "HDFC Securities"],
  [/KOTAK/i, "Kotak Securities"],
  [/DHAN|MOneyLICIOUS/i, "Dhan"],
  [/PAYTM/i, "Paytm Money"],
];
function platformOf(dpName: string) {
  for (const [re, p] of PLATFORMS) if (re.test(dpName)) return p;
  const w = dpName.trim().split(/\s+/)[0] ?? "Demat";
  return w.charAt(0) + w.slice(1).toLowerCase();
}

/**
 * Readable names from statement text:
 *   stock  "TATA MOTORS LIMITED # EQUITY SHARES"                 -> "Tata Motors"
 *   demat  "HDFC AMC LTD#HDFC MF-HDFC NIFTY 50 INDEX FUND-DIRECT-GROWTH" -> "HDFC Nifty 50 Index Fund - Direct - Growth"
 *   folio  "02 - HDFC Flexi Cap Fund - Regular Plan - Growth"    -> "HDFC Flexi Cap Fund - Regular Plan - Growth"
 */
function tidyName(raw: string, stock: boolean) {
  let s = raw.replace(/\s+/g, " ").trim();
  if (s.includes("#")) s = stock ? s.slice(0, s.indexOf("#")) : s.slice(s.lastIndexOf("#") + 1);
  s = s.trim().replace(/^[A-Z&\s]+ MF-\s*/, "").replace(/^[A-Z0-9]{1,6} - /, "");
  if (stock) s = s.replace(/\s*-?\s*(NEW )?EQUITY SHARES.*$/i, "").replace(/[\s-]+(LIMITED|LTD\.?)(\s.*)?$/i, "");
  s = s.replace(/\s*-\s*/g, " - ").replace(/\s+/g, " ").trim();
  const acronyms = /^(ETF|HDFC|ICICI|SBI|UTI|IDFC|DSP|PPFAS|AMC|PSU|LIC|ABSL|BSE|NSE|IREDA|IRFC|NHPC|ONGC|ITC|BHEL|IDBI|HUL|PNB|BEL|HAL|IRCTC|LT|ELSS|PSU|NIFTY50)$/;
  s = s
    .split(" ")
    .map((w, i) => {
      if (acronyms.test(w)) return w;
      const lw = w.toLowerCase();
      if (i > 0 && (lw === "of" || lw === "and")) return lw;
      return lw.replace(/(^|[-(/&])([a-z])/g, (_, a, b) => a + b.toUpperCase());
    })
    .join(" ")
    .replace(/\bG - Sec\b/g, "G-Sec")
    .replace(/(\d) - (\d)/g, "$1-$2")
    .replace(/\bBees\b/g, "BeES");
  return (s || raw).slice(0, 80);
}

function dateKey(ddmmyyyy: string) {
  const [d, m, y] = ddmmyyyy.split("-");
  return `${y}-${m}-${d}`;
}

export async function parseCasPdf(data: Uint8Array, password?: string): Promise<CasResult> {
  let pdf;
  try {
    pdf = await getDocumentProxy(data, password ? { password } : {});
  } catch (e) {
    const name = (e as { name?: string }).name ?? "";
    const msg = (e as Error).message ?? "";
    if (name === "PasswordException" || /password/i.test(msg)) {
      throw new CasError(password ? "badpassword" : "password", password ? "That password didn't open the PDF." : "This PDF is password-protected.");
    }
    throw new CasError("unreadable", "Could not read this PDF.");
  }
  const { items } = await extractTextItems(pdf);
  await pdf.loadingTask.destroy();

  const pages = items.map((p) => lines(p.filter((i) => i.str.trim()).map((i) => ({ str: i.str.trim(), x: i.x, y: i.y }))));
  const fullText = pages.flat().map((l) => l.text).join("\n");
  if (!/CONSOLIDATED ACCOUNT STATEMENT/i.test(fullText)) throw new CasError("format", "This doesn't look like a CDSL/NSDL consolidated account statement (CAS).");

  const dates = [...fullText.matchAll(/as on\s+(\d{2}-\d{2}-\d{4})/gi)].map((m) => dateKey(m[1])).sort();
  const asOf = dates.at(-1);
  if (!asOf) throw new CasError("format", "Couldn't find the statement date.");
  const totalMatch = fullText.match(/Total Portfolio Value[^\n]*?([\d,]+\.\d{2})/i);
  const statementTotal = totalMatch ? num(totalMatch[1]) : null;

  const out: Holding[] = [];
  let mode: "none" | "demat" | "mf" | "txn" = "none";
  let platform = "Demat";
  let colX = 0; // left edge of the first number column in the current table

  for (const page of pages) {
    // Row anchors on this page, with the mode active at that point.
    const anchors: { line: Line; isin: Item; mode: "demat" | "mf"; platform: string; colX: number }[] = [];
    for (const line of page) {
      const t = line.text;
      if (/DP Name\s*:/i.test(t)) {
        const name = line.items.find((i) => /[A-Z]{3,}.*(LIMITED|LTD|PRIVATE|BANK|SECURITIES)/.test(i.str))?.str;
        if (name) platform = platformOf(name);
        mode = "none";
      } else if (/STATEMENT OF TRANSACTIONS/i.test(t)) mode = "txn";
      else if (/HOLDING STATEMENT/i.test(t)) mode = "none";
      else if (/Free Bal/i.test(t) && /ISIN/.test(t)) {
        mode = "demat";
        const cur = page.find((l) => Math.abs(l.y - line.y) < 12 && l.items.some((i) => /^Current$/i.test(i.str)))?.items.find((i) => /^Current$/i.test(i.str));
        colX = (cur?.x ?? 240) - 15;
      } else if (/Scheme Name/i.test(t) && /ISIN/.test(t) && /Valuation/i.test(t)) {
        mode = "mf";
        const closing = page.find((l) => Math.abs(l.y - line.y) < 12 && l.items.some((i) => /^Closing$/i.test(i.str)))?.items.find((i) => /^Closing$/i.test(i.str));
        colX = (closing?.x ?? 215) - 15;
      } else if (/^(Portfolio Value|Grand Total)/i.test(t.trim())) mode = "none";
      else if ((mode === "demat" || mode === "mf") && line.items.some((i) => ISIN.test(i.str))) {
        anchors.push({ line, isin: line.items.find((i) => ISIN.test(i.str))!, mode, platform, colX });
      }
    }

    anchors.forEach((a, k) => {
      const upper = k > 0 ? (anchors[k - 1].line.y + a.line.y) / 2 : a.line.y + 30;
      const lower = k < anchors.length - 1 ? (anchors[k + 1].line.y + a.line.y) / 2 : a.line.y - 30;
      const band = page.filter((l) => l.y < upper && l.y > lower && !/^(Grand Total|Portfolio Value)/i.test(l.text.trim()));
      const nums = page
        .filter((l) => Math.abs(l.y - a.line.y) <= 6)
        .flatMap((l) => l.items)
        .filter((i) => i.x >= a.colX && isNum(i.str))
        .sort((p, q) => p.x - q.x)
        .map((i) => num(i.str));
      const isin = a.isin.str;

      if (a.mode === "demat") {
        const nameRaw = band.flatMap((l) => l.items.filter((i) => i.x > a.isin.x + 40 && i.x < a.colX && !ISIN.test(i.str))).map((i) => i.str).join(" ");
        if (nums.length < 3) return;
        const units = nums[0];
        const [price, value] = nums.slice(-2);
        const kind: Kind = isin.startsWith("INF") ? (/ETF|BEES/i.test(nameRaw) ? "etf" : "mf") : "stock";
        const name = tidyName(nameRaw, kind === "stock");
        out.push({ id: `c${a.platform.replace(/[^a-z0-9]/gi, "").slice(0, 12)}${isin}`.toLowerCase(), source: "cas", platform: a.platform, kind, asset: classify(nameRaw, kind), name, isin, units, price, invested: null, value: round2(value), asOf, priceSource: "cas" });
      } else {
        const nameRaw = band.flatMap((l) => l.items.filter((i) => i.x < a.isin.x - 3)).map((i) => i.str).join(" ");
        if (nums.length < 4) return;
        const [units, nav, invested, value] = nums;
        const name = tidyName(nameRaw, false);
        out.push({ id: `c${isin}`.toLowerCase(), source: "cas", platform: "MF folios (CAMS/KFin)", kind: "mf", asset: classify(nameRaw, "mf"), name, isin, units, price: nav, invested: invested || null, value: round2(value), asOf, priceSource: "cas" });
      }
    });
  }

  // The same fund can appear in two folios: merge by id.
  const merged = new Map<string, Holding>();
  for (const h of out) {
    const m = merged.get(h.id);
    if (!m) merged.set(h.id, h);
    else merged.set(h.id, { ...m, units: (m.units ?? 0) + (h.units ?? 0), value: round2(m.value + h.value), invested: m.invested != null || h.invested != null ? (m.invested ?? 0) + (h.invested ?? 0) : null });
  }
  const holdings = [...merged.values()];
  if (!holdings.length) throw new CasError("format", "No holdings found in this statement.");
  return { asOf, holdings, statementTotal, parsedTotal: round2(holdings.reduce((a, h) => a + h.value, 0)) };
}
