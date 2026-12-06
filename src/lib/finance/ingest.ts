// Shared by the Gmail sync and the SMS endpoint: categorise a parsed transaction and
// spot the same payment arriving twice (once by email, once by SMS).
import type { Collection } from "mongodb";
import type { TxnDoc } from "./db";
import type { ParsedTxn } from "./parse";
import { guessCategory, merchantKey, type Source } from "./types";

const TWIN_WINDOW_MS = 60 * 60_000; // email and SMS for one payment arrive well within an hour

export function categoryFor(p: ParsedTxn, rules: Map<string, string>) {
  const ruled = rules.get(merchantKey(p.merchant));
  if (ruled) return ruled;
  if (p.kind === "card_payment") return "Card bill";
  const guess = guessCategory(p.merchant, p.info);
  if (guess) return guess;
  return p.kind === "income" ? "Income" : "Uncategorized";
}

/**
 * The same payment already stored from the *other* source (SMS vs email)?
 * Same account, direction, amount and day, within an hour. Two identical payments
 * from the same source (e.g. two ₹6,000 ACH debits in one minute) are kept apart.
 */
export async function findTwin(txns: Collection<TxnDoc>, p: ParsedTxn, source: Source) {
  const candidates = await txns
    .find({ account: p.account, direction: p.direction, amount: p.amount, day: p.day, source: { $ne: source } })
    .toArray();
  const at = Date.parse(p.ts);
  return candidates.find((t) => Math.abs(Date.parse(t.ts) - at) <= TWIN_WINDOW_MS) ?? null;
}
