// Turns bank alert emails into transactions. Pure functions (no I/O), so they can be tested.
// Supported formats: Axis A/c debit, Axis A/c credit, ICICI credit card spend, ICICI card payment.

import type { Direction } from "./types";

export type ParsedTxn = {
  account: string;
  accountType: "bank" | "card";
  direction: Direction;
  amount: number;
  ts: string; // ISO with +05:30
  day: string;
  merchant: string;
  mode: string;
  info: string;
  kind: "spend" | "income" | "card_payment";
};

export type EmailInput = { from: string; subject: string; text: string; received: Date };

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");
const amountOf = (s: string) => Number(s.replace(/,/g, ""));

/** HTML (or text) email body -> single-spaced plain text. */
export function htmlToText(html: string) {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|td|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export const squash = (s: string) => s.replace(/[\s ]+/g, " ").trim();

/** IST wall-clock time -> { ts, day }. */
function ist(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0) {
  const day = `${y}-${pad(m)}-${pad(d)}`;
  return { ts: `${day}T${pad(hh)}:${pad(mm)}:${pad(ss)}+05:30`, day };
}

/** IST date/time of a JS Date. */
export function istOf(date: Date) {
  const t = new Date(date.getTime() + 5.5 * 3600_000);
  return ist(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds());
}

/**
 * ICICI card alerts give a 12-hour time without AM/PM ("at 10:15:52" for 22:15).
 * Pick whichever of h / h+12 is closest to (and not after) the email's arrival.
 */
function resolve12h(y: number, m: number, d: number, hh: number, mm: number, ss: number, received: Date) {
  const h = hh % 12;
  const options = [h, h + 12].map((H) => ist(y, m, d, H, mm, ss));
  const recv = received.getTime() + 5 * 60_000;
  const valid = options.filter((o) => new Date(o.ts).getTime() <= recv);
  const pool = valid.length ? valid : options;
  return pool.reduce((best, o) => (Math.abs(recv - new Date(o.ts).getTime()) < Math.abs(recv - new Date(best.ts).getTime()) ? o : best));
}

/** "UPI/P2M/1234/Shop Name" -> { mode: "UPI", merchant: "Shop Name" }; also NEFT/IMPS/"UPI-123-Name". */
export function splitInfo(info: string) {
  const clean = info.trim().replace(/\.$/, "");
  const dash = clean.match(/^(UPI|IMPS|NEFT|RTGS)-\d+-(.+)$/i);
  if (dash) return { mode: dash[1].toUpperCase(), merchant: dash[2].trim() };
  const parts = clean.split("/").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    const mode = parts[0].toUpperCase();
    // Merchant: the last part that isn't just a reference number or a P2M/P2A marker.
    const name = [...parts.slice(1)].reverse().find((p) => !/^(P2[AM]|[A-Z]{0,4}\d{6,})$/i.test(p));
    return { mode: mode.slice(0, 12), merchant: name ?? clean };
  }
  return { mode: /card/i.test(clean) ? "CARD" : "OTHER", merchant: clean };
}

type Parser = (e: EmailInput, text: string) => ParsedTxn | null;

const axisDebit: Parser = (e, t) => {
  const m = t.match(
    /Amount Debited:\s*INR\s*([\d,]+(?:\.\d+)?)\s*Account Number:\s*(XX\d+)\s*Date & Time:\s*(\d{2})-(\d{2})-(\d{2,4}),?\s*(\d{2}):(\d{2}):(\d{2})\s*IST\s*Transaction Info:\s*(.+?)(?:\s+If this transaction|\s+Call us|$)/i,
  );
  if (!m) return null;
  const [, amt, acct, dd, mo, yy, hh, mi, ss, info] = m;
  const y = yy.length === 2 ? 2000 + Number(yy) : Number(yy);
  const { mode, merchant } = splitInfo(info);
  return {
    account: `Axis A/c ${acct}`,
    accountType: "bank",
    direction: "debit",
    amount: amountOf(amt),
    ...ist(y, Number(mo), Number(dd), Number(hh), Number(mi), Number(ss)),
    merchant,
    mode,
    info: info.trim(),
    kind: "spend",
  };
};

const axisCredit: Parser = (e, t) => {
  const m = t.match(
    /A\/c no\.?\s*(XX\d+)\s*has been credited with\s*INR\s*([\d,]+(?:\.\d+)?)\s*on\s*(\d{2})-(\d{2})-(\d{4})\s*at\s*(\d{2}):(\d{2}):(\d{2})\s*IST\s*by\s*(.+?)\.(?:\s|$)/i,
  );
  if (!m) return null;
  const [, acct, amt, dd, mo, y, hh, mi, ss, info] = m;
  const { mode, merchant } = splitInfo(info);
  return {
    account: `Axis A/c ${acct}`,
    accountType: "bank",
    direction: "credit",
    amount: amountOf(amt),
    ...ist(Number(y), Number(mo), Number(dd), Number(hh), Number(mi), Number(ss)),
    merchant,
    mode,
    info: info.trim(),
    kind: "income",
  };
};

const iciciCardSpend: Parser = (e, t) => {
  const m = t.match(
    /Credit Card\s*(XX\d+)\s*has been used for a transaction of\s*INR\s*([\d,]+(?:\.\d+)?)\s*on\s*([A-Za-z]{3})\s*(\d{1,2}),\s*(\d{4})\s*at\s*(\d{2}):(\d{2}):(\d{2})\.?\s*Info:\s*(.+?)(?:\.\s+The Available|\.\s*$|\s+The Available)/i,
  );
  if (!m) return null;
  const [, card, amt, mon, dd, y, hh, mi, ss, info] = m;
  const { mode, merchant } = splitInfo(info);
  return {
    account: `ICICI Card ${card}`,
    accountType: "card",
    direction: "debit",
    amount: amountOf(amt),
    ...resolve12h(Number(y), MON[mon.toLowerCase()], Number(dd), Number(hh), Number(mi), Number(ss), e.received),
    merchant,
    mode: mode === "OTHER" ? "CARD" : mode,
    info: info.trim(),
    kind: "spend",
  };
};

const iciciCardPayment: Parser = (e, t) => {
  const m = t.match(
    /received payment of\s*INR\s*([\d,]+(?:\.\d+)?)\s*on your ICICI Bank Credit Card account\s*[\dX ]*?(\d{4})\s*on\s*(\d{2})-([A-Za-z]{3})-(\d{4})/i,
  );
  if (!m) return null;
  const [, amt, last4, dd, mon, y] = m;
  const r = istOf(e.received);
  const day = `${y}-${pad(MON[mon.toLowerCase()])}-${dd}`;
  return {
    account: `ICICI Card XX${last4}`,
    accountType: "card",
    direction: "credit",
    amount: amountOf(amt),
    ts: day === r.day ? r.ts : `${day}T12:00:00+05:30`,
    day,
    merchant: "Card bill payment",
    mode: "PAYMENT",
    info: `Payment received on card XX${last4}`,
    kind: "card_payment",
  };
};

const PARSERS = [axisDebit, axisCredit, iciciCardSpend, iciciCardPayment];

/** Parse one alert email; null if it isn't a recognised transaction. */
export function parseEmail(e: EmailInput): ParsedTxn | null {
  const text = squash(`${e.subject} ${e.text}`);
  for (const p of PARSERS) {
    const r = p(e, text);
    if (r && r.amount > 0) return r;
  }
  return null;
}

/** Does this look like a transaction alert we failed to parse? (for the "Needs review" list) */
export function looksLikeTransaction(e: EmailInput) {
  const t = `${e.subject} ${e.text}`.toLowerCase();
  return /(inr|rs\.?|₹)\s*[\d,]+/.test(t) && /(debited|credited|spent|used for a transaction|payment of|received payment|withdrawn|refund|reversed)/.test(t);
}
