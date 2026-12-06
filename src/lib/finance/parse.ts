// Turns bank alert emails into transactions. Pure functions (no I/O), so they can be tested.
// Supported formats:
//   Axis:  "Amount Debited/Credited:" summary · "your A/c no. X has been debited/credited with INR ..."
//          "INR X has been debited from / credited to A/c no. ..."
//   ICICI: savings "Your ICICI Bank Account XX has been credited/debited with INR ..."
//          credit card spend (any currency) · credit card payment received

import type { Direction } from "./types";

export type ParsedTxn = {
  account: string;
  accountType: "bank" | "card";
  direction: Direction;
  amount: number; // INR; 0 when the alert was in a foreign currency (see currency)
  currency?: string; // set only for non-INR alerts
  foreignAmount?: number;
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
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const AMT = String.raw`([\d,]+(?:\.\d+)?)`;

/** Mask an account/card number to its last 4 digits: "XX279684" -> "XX9684", "XX156" stays. */
export const lastDigits = (masked: string) => `XX${masked.replace(/\D/g, "").slice(-4)}`;

export function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

/** HTML email body -> plain text. */
export function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|div|tr|td|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  );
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

/** A date with no time: use the email's arrival time if it's the same day, else noon. */
function dateOnly(y: number, m: number, d: number, received: Date) {
  const r = istOf(received);
  const day = `${y}-${pad(m)}-${pad(d)}`;
  return day === r.day ? r : ist(y, m, d, 12);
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

const MODE_ALIASES: Record<string, string> = { PUR: "CARD", POS: "CARD", ECOM: "CARD", ATM: "ATM" };

/** "UPI/P2M/1234/Shop Name" -> { mode: "UPI", merchant: "Shop Name" }; also "UPI-123-Name", "ACH-DR-...". */
export function splitInfo(info: string) {
  const clean = info.trim().replace(/[.\s]+$/, "");
  if (/int\.?\s*pd/i.test(clean)) return { mode: "INTEREST", merchant: "Interest" };
  const dash = clean.match(/^(UPI|IMPS|NEFT|RTGS)-\d+-(.+)$/i);
  if (dash) return { mode: dash[1].toUpperCase(), merchant: dash[2].trim() };
  const ach = clean.match(/^(ACH|NACH)[- ](?:DR|CR)[- ](.+)$/i);
  if (ach) return { mode: "ACH", merchant: ach[2].trim() };
  const parts = clean.split("/").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    const raw = parts[0].toUpperCase().slice(0, 12);
    // Merchant: the last part that isn't just a reference number or a P2M/P2A marker.
    const name = [...parts.slice(1)].reverse().find((p) => !/^(P2[AM]|[A-Z]{0,4}\d{6,})$/i.test(p));
    return { mode: MODE_ALIASES[raw] ?? raw, merchant: name ?? clean };
  }
  return { mode: /card/i.test(clean) ? "CARD" : "OTHER", merchant: clean };
}

/** Cut a free-text "info" capture at the first sentence end or boilerplate phrase. */
function trimInfo(s: string) {
  return s
    .split(/\.\s|\s+(?:For any|If this|If you|Always open|To check|Available|The Available|NEVER SHARE|Call us|Should you)\b/i)[0]
    .trim()
    .slice(0, 100);
}

type Parser = (e: EmailInput, t: string) => ParsedTxn | null;

function bank(dir: string, account: string, amount: string, when: { ts: string; day: string }, info: string, bankName: string): ParsedTxn {
  const direction: Direction = /debit/i.test(dir) ? "debit" : "credit";
  const { mode, merchant } = splitInfo(info);
  return {
    account: `${bankName} A/c ${lastDigits(account)}`,
    accountType: "bank",
    direction,
    amount: amountOf(amount),
    ...when,
    merchant,
    mode,
    info: info.trim(),
    kind: direction === "debit" ? "spend" : "income",
  };
}

// "Amount Debited: INR 112.18 Account Number: XX1234 Date & Time: 05-12-26, 13:31:33 IST Transaction Info: UPI/P2M/..."
const axisSummary: Parser = (e, t) => {
  const m = t.match(
    new RegExp(
      String.raw`Amount (Debited|Credited):\s*INR\s*${AMT}\s*Account Number:\s*(XX\d+)\s*Date & Time:\s*(\d{2})-(\d{2})-(\d{2,4}),?\s*(\d{2}):(\d{2}):(\d{2})\s*IST\s*Transaction Info:\s*(.+?)(?:\s+If this transaction|\s+Call us|\s+Always open|\s+Regards|$)`,
      "i",
    ),
  );
  if (!m) return null;
  const [, dir, amt, acct, dd, mo, yy, hh, mi, ss, info] = m;
  return bank(dir, acct, amt, ist(year(yy), +mo, +dd, +hh, +mi, +ss), info, "Axis");
};

// "your A/c no. XX1234 has been debited with INR 500.00 on 19-11-2026 08:30:57 IST by ACH-DR-..."
const axisSentenceA: Parser = (e, t) => {
  const m = t.match(
    new RegExp(
      String.raw`A\/c no\.?\s*(XX\d+)\s*has been (debited|credited) with\s*INR\s*${AMT}\s*on\s*(\d{2})-(\d{2})-(\d{2,4})\s*(?:at\s*)?(\d{2}):(\d{2}):(\d{2})\s*(?:IST)?\s*(?:by|at|towards)\s*(.+)`,
      "i",
    ),
  );
  if (!m) return null;
  const [, acct, dir, amt, dd, mo, yy, hh, mi, ss, rest] = m;
  return bank(dir, acct, amt, ist(year(yy), +mo, +dd, +hh, +mi, +ss), trimInfo(rest), "Axis");
};

// "INR 1.00 has been credited to A/c no. XX1234 on 17-11-26 at 09:53:49 IST. Reference no. - IMPS/P2A/..."
// "INR 2317.08 has been debited from your A/c no. XX..1234 on 14-11-2026 11:06:26 at PUR/MERCHANT"
const axisSentenceB: Parser = (e, t) => {
  const m = t.match(
    new RegExp(
      String.raw`INR\s*${AMT}\s*has been (debited|credited) (?:from|to) (?:your )?A\/c no\.?\s*(XX\d+)\s*on\s*(\d{2})-(\d{2})-(\d{2,4})\s*(?:at\s*)?(\d{2}):(\d{2}):(\d{2})\s*(?:IST)?\.?\s*(?:Reference no\.?\s*-?\s*|at\s+|by\s+|towards\s+)?(.*)`,
      "i",
    ),
  );
  if (!m) return null;
  const [, amt, dir, acct, dd, mo, yy, hh, mi, ss, rest] = m;
  return bank(dir, acct, amt, ist(year(yy), +mo, +dd, +hh, +mi, +ss), trimInfo(rest) || "Axis transfer", "Axis");
};

// "Your ICICI Bank Account XX156 has been credited with INR 322 on 30-Sep-26. Info: ..."
const iciciAccount: Parser = (e, t) => {
  const m = t.match(
    new RegExp(
      String.raw`ICICI Bank Account\s*(XX\d+)\s*(?:has been|is|was)\s*(debited|credited)\s*(?:with|for)\s*(?:INR|Rs\.?)\s*${AMT}\s*on\s*(\d{1,2})-([A-Za-z]{3})-(\d{2,4})\.?\s*(?:Info:?\s*(.+))?`,
      "i",
    ),
  );
  if (!m) return null;
  const [, acct, dir, amt, dd, mon, yy, rest] = m;
  return bank(dir, acct, amt, dateOnly(year(yy), MON[mon.toLowerCase()], +dd, e.received), trimInfo(rest ?? "") || "ICICI transaction", "ICICI");
};

// "Your ICICI Bank Credit Card XX1234 has been used for a transaction of INR 1,000.00 on Oct 06, 2026 at 10:15:52. Info: ..."
const iciciCardSpend: Parser = (e, t) => {
  const m = t.match(
    new RegExp(
      String.raw`Credit Card\s*(XX\d+)\s*has been used for a transaction of\s*([A-Z]{3})\s*${AMT}\s*on\s*([A-Za-z]{3})\s*(\d{1,2}),\s*(\d{4})\s*at\s*(\d{2}):(\d{2}):(\d{2})\.?\s*Info:\s*(.+)`,
      "i",
    ),
  );
  if (!m) return null;
  const [, card, cur, amt, mon, dd, y, hh, mi, ss, rest] = m;
  const info = trimInfo(rest.replace(/\.\.\s/, ". "));
  const { mode, merchant } = splitInfo(info);
  const inr = cur.toUpperCase() === "INR";
  return {
    account: `ICICI Card ${lastDigits(card)}`,
    accountType: "card",
    direction: "debit",
    amount: inr ? amountOf(amt) : 0,
    ...(inr ? {} : { currency: cur.toUpperCase(), foreignAmount: amountOf(amt) }),
    ...resolve12h(+y, MON[mon.toLowerCase()], +dd, +hh, +mi, +ss, e.received),
    merchant,
    mode: mode === "OTHER" ? "CARD" : mode,
    info,
    kind: "spend",
  };
};

// "We have received payment of INR 2,613.18 on your ICICI Bank Credit Card account 1234 XXXX XXXX 5678 on 03-Nov-2026."
const iciciCardPayment: Parser = (e, t) => {
  const m = t.match(
    new RegExp(String.raw`received payment of\s*INR\s*${AMT}\s*on your ICICI Bank Credit Card account\s*[\dX ]*?(\d{4})\s*on\s*(\d{2})-([A-Za-z]{3})-(\d{4})`, "i"),
  );
  if (!m) return null;
  const [, amt, last4, dd, mon, y] = m;
  return {
    account: `ICICI Card XX${last4}`,
    accountType: "card",
    direction: "credit",
    amount: amountOf(amt),
    ...dateOnly(+y, MON[mon.toLowerCase()], +dd, e.received),
    merchant: "Card bill payment",
    mode: "PAYMENT",
    info: `Payment received on card XX${last4}`,
    kind: "card_payment",
  };
};

const PARSERS = [axisSummary, axisSentenceA, axisSentenceB, iciciAccount, iciciCardSpend, iciciCardPayment];

/** Parse one alert email; null if it isn't a recognised transaction. */
export function parseEmail(e: EmailInput): ParsedTxn | null {
  const text = squash(decodeEntities(`${e.subject} ${e.text}`));
  for (const p of PARSERS) {
    const r = p(e, text);
    if (r && (r.amount > 0 || (r.foreignAmount ?? 0) > 0)) return r;
  }
  return null;
}

/** Does this look like a transaction alert we failed to parse? (for the "Needs review" list) */
export function looksLikeTransaction(e: EmailInput) {
  const t = squash(decodeEntities(`${e.subject} ${e.text}`)).toLowerCase();
  const amount = String.raw`(?:inr|rs\.?|₹|usd|eur|gbp)\s*[\d,]+(?:\.\d+)?`;
  const verb = String.raw`(?:debited|credited|spent|used for a transaction|received payment|withdrawn|refund(?:ed)?|reversed)`;
  // The amount and the verb must be close together, not just both somewhere in a long notice.
  return new RegExp(`${amount}.{0,80}${verb}|${verb}.{0,80}${amount}`).test(t);
}
