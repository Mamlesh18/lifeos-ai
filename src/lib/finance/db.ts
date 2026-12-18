import { connectDB } from "@/lib/db";
import type { Holding } from "./invest";
import type { Txn } from "./types";

export type AccountDoc = {
  _id: string; // Gmail address
  client: number; // which GOOGLE_CLIENT_ID it was connected with
  refreshToken: string; // encrypted
  canSend?: boolean; // granted gmail.send (used for the daily reminder)
  connectedAt: Date;
  lastSyncAt: Date | null;
  lastError: string | null;
  lastResult: string | null;
};

export type TxnDoc = Omit<Txn, "id"> & { _id: string };
export type RuleDoc = { _id: string; category: string }; // _id = merchantKey
export type ReviewDoc = {
  _id: string; // Gmail message id
  email: string;
  from: string;
  subject: string;
  snippet: string;
  received: Date;
  status: "open" | "ignored" | "done";
};

/** Balance you entered for an account at a moment; later transactions move it. */
export type BalanceDoc = {
  _id: string; // account name, e.g. "Axis A/c XX1234"
  type: "bank" | "card";
  balance: number; // bank: money in the account; card: amount owed
  limit?: number; // card credit limit
  asOf: string; // IST time the balance was entered, "YYYY-MM-DDTHH:MM:SS+05:30" like Txn.ts
};

export type HoldingDoc = Omit<Holding, "id"> & { _id: string };
/** Single settings documents: "upstox" (encrypted access token + expiry), "investments" (last NAV refresh). */
export type MetaDoc = {
  _id: string;
  // "upstox": app credentials (secret encrypted) + the day's access token (encrypted)
  apiKey?: string | null;
  apiSecret?: string | null;
  token?: string | null;
  expires?: Date | null;
  lastSyncAt?: Date | null;
  lastError?: string | null;
  // "investments"
  navAt?: Date | null;
  statementAsOf?: string | null;
  statementTotal?: number | null;
  // "reminder": daily 10 PM email, sent from a connected Gmail to itself
  enabled?: boolean;
  from?: string | null;
  lastSentDay?: string | null;
};

export async function fin() {
  const db = (await connectDB()).connection.db!;
  return {
    accounts: db.collection<AccountDoc>("finance_accounts"),
    txns: db.collection<TxnDoc>("finance_txns"),
    rules: db.collection<RuleDoc>("finance_rules"),
    review: db.collection<ReviewDoc>("finance_review"),
    balances: db.collection<BalanceDoc>("finance_balances"),
    holdings: db.collection<HoldingDoc>("finance_holdings"),
    meta: db.collection<MetaDoc>("finance_meta"),
  };
}

export const toTxn = ({ _id, ...rest }: TxnDoc): Txn => ({ id: _id, ...rest });
