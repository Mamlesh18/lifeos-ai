// Finance types and categories (safe to import on client and server).

export type Direction = "debit" | "credit";
export type Source = "gmail" | "manual" | "sms" | "statement";

export type Txn = {
  id: string;
  source: Source;
  account: string; // e.g. "Axis A/c XX1234", "ICICI Card XX5678"
  accountType: "bank" | "card";
  direction: Direction;
  amount: number; // INR, always positive (0 until set, for foreign-currency alerts)
  currency?: string; // only for foreign-currency card spends, e.g. "USD"
  foreignAmount?: number;
  ts: string; // ISO time with +05:30
  day: string; // "YYYY-MM-DD" (IST)
  merchant: string;
  mode: string; // UPI, NEFT, IMPS, CARD, ...
  info: string; // raw transaction info line
  category: string;
  note: string;
  hidden?: boolean; // hidden from views (synced items are hidden instead of deleted)
  gmailId?: string;
  email?: string; // which Gmail it came from
};

export const CATEGORIES = [
  "Food & dining",
  "Groceries",
  "Transport",
  "Fuel",
  "Shopping",
  "Bills & utilities",
  "Rent",
  "Entertainment",
  "Health",
  "Fitness",
  "Education",
  "Travel",
  "Personal care",
  "Gifts & donations",
  "Investments",
  "Transfers",
  "Income",
  "Card bill",
  "Self transfer",
  "Other",
  "Uncategorized",
] as const;

/** Categories that are money moving between your own accounts: not spending, not income. */
export const NOT_SPEND = new Set(["Card bill", "Self transfer", "Investments"]);

export function isSpend(t: Txn) {
  return t.direction === "debit" && !t.hidden && !NOT_SPEND.has(t.category);
}

export function isIncome(t: Txn) {
  return t.direction === "credit" && !t.hidden && !NOT_SPEND.has(t.category);
}

/** Merchant name normalised for rule matching: "Shop No. 5, Main St" -> "shop no 5 main st". */
export function merchantKey(merchant: string) {
  return merchant
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b\d{6,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const KEYWORDS: [RegExp, string][] = [
  [/credit card|cc payment|card payment|cred club|\bcred\b/, "Card bill"],
  [/swiggy|zomato|eatsure|domino|pizza|\bkfc\b|mcdonald|burger|\bcafe\b|coffee|starbucks|restaurant|\bhotel\b|bakery|biryani|\btea\b|\bfoods?\b/, "Food & dining"],
  [/blinkit|zepto|instamart|bigbasket|dmart|grocer|supermarket|kirana|\bfresh\b|\bmilk\b/, "Groceries"],
  [/\buber\b|\bola\b|rapido|\bmetro\b|irctc|redbus|\bauto\b|\bcab\b|parking|fastag/, "Transport"],
  [/petrol|\bfuel\b|\bhpcl\b|\bbpcl\b|indian oil|\biocl\b/, "Fuel"],
  [/amazon|flipkart|myntra|\bajio\b|meesho|nykaa|decathlon|croma|reliance digital/, "Shopping"],
  [/airtel|\bjio\b|vodafone|\bvi\b|bescom|electricity|broadband|recharge|\bgas\b|water bill|fibernet/, "Bills & utilities"],
  [/netflix|spotify|hotstar|prime video|bookmyshow|\bpvr\b|\binox\b|youtube/, "Entertainment"],
  [/pharma|apollo|medplus|hospital|clinic|\b1mg\b|netmeds|doctor|\blabs?\b/, "Health"],
  [/\bgym\b|cult\.?fit|fitness/, "Fitness"],
  [/makemytrip|goibibo|indigo|air india|akasa|vistara|\boyo\b|airbnb/, "Travel"],
  [/zerodha|groww|upstox|mutual fund|\bsip\b|kuvera/, "Investments"],
];

/** Best guess from built-in keywords; null if nothing matches. */
export function guessCategory(merchant: string, info: string) {
  const text = `${merchant} ${info}`.toLowerCase();
  for (const [re, cat] of KEYWORDS) if (re.test(text)) return cat;
  return null;
}

export const fmtINR = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
