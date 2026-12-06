import { connectDB } from "@/lib/db";
import type { Txn } from "./types";

export type AccountDoc = {
  _id: string; // Gmail address
  client: number; // which GOOGLE_CLIENT_ID it was connected with
  refreshToken: string; // encrypted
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

export async function fin() {
  const db = (await connectDB()).connection.db!;
  return {
    accounts: db.collection<AccountDoc>("finance_accounts"),
    txns: db.collection<TxnDoc>("finance_txns"),
    rules: db.collection<RuleDoc>("finance_rules"),
    review: db.collection<ReviewDoc>("finance_review"),
  };
}

export const toTxn = ({ _id, ...rest }: TxnDoc): Txn => ({ id: _id, ...rest });
