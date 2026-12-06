// Bank SMS -> transaction. Bank SMS wording varies a lot, so this is a tolerant parser:
// it needs an amount, a debit/credit verb and a masked account/card number, then picks
// out the date and counterparty where it can. Anything else goes to "Needs review".
import { decodeEntities, istOf, lastDigits, splitInfo, squash, type ParsedTxn } from "./parse";

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");

function bankOf(text: string, sender: string) {
  // The message text names the bank more reliably than the sender ID, so check it first.
  for (const s of [text, sender]) {
    if (/icici/i.test(s)) return "ICICI";
    if (/axis/i.test(s)) return "Axis";
    if (/hdfc/i.test(s)) return "HDFC";
    if (/\bsbi\b|state bank/i.test(s)) return "SBI";
  }
  return null;
}

/** dd-Mon-yy, dd-mm-yy(yy) or dd/mm/yy, with an optional HH:MM(:SS) right after. */
function dateOf(t: string, received: Date) {
  const r = istOf(received);
  const m =
    t.match(/\b(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ,]*(\d{2,4})(?:,?\s*(?:at\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?)?/) ??
    t.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:,?\s*(?:at\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return r;
  const [, d, mo, y, hh, mi, ss] = m;
  const month = isNaN(Number(mo)) ? MON[mo.toLowerCase()] : Number(mo);
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  if (!month || month > 12 || Number(d) > 31) return r;
  const day = `${year}-${pad(month)}-${pad(Number(d))}`;
  if (hh) return { ts: `${day}T${pad(Number(hh))}:${mi}:${ss ?? "00"}+05:30`, day };
  return day === r.day ? r : { ts: `${day}T12:00:00+05:30`, day }; // SMS usually arrives right away
}

function counterparty(t: string, direction: "debit" | "credit") {
  // Axis-style path, e.g. "UPI/P2M/634012345678/Swiggy Not you? ..."
  const path = t.match(/\b((?:UPI|IMPS|NEFT|RTGS|PUR|POS|ACH)\/[^.;]+?)(?=\s+(?:Not you|Avl|Avbl|Call|SMS|If not)\b|\s+-\s|[.;](?:\s|$)|$)/i);
  if (path) return splitInfo(path[1]);
  const cut = (s: string) =>
    s
      .split(/\.\s|;|\s+(?:UPI|Ref|Avl|Avbl|Available|Not you|Call|SMS BLOCK|If not|Info)\b/i)[0]
      .replace(/^(?:VPA|A\/c|a\/c)\s+/i, "")
      .trim()
      .slice(0, 60);
  const tries: RegExp[] =
    direction === "debit"
      ? [/;\s*([^;]+?)\s+credited\b/i, /\b(?:at|to|towards)\s+([A-Za-z0-9][^.;]{1,60})/i, /\bon\s+\d{1,2}[-/ ]\w{2,3}[-/ ]\d{2,4}\s+(?:at|on)\s+([^.;]{2,60})/i, /\b(?:Info|IST)[:\s]+([^.;]{2,80})/i]
      : [/\bfrom\s+([A-Za-z0-9][^.;]{1,60})/i, /\bby\s+([A-Za-z0-9][^.;]{1,60})/i, /\bInfo[:\s]+([^.;]{2,80})/i];
  for (const re of tries) {
    const m = t.match(re);
    if (m) {
      const raw = cut(m[1]);
      if (raw && !/^\d+$/.test(raw)) return splitInfo(raw);
    }
  }
  return { mode: /upi/i.test(t) ? "UPI" : "OTHER", merchant: direction === "debit" ? "Payment" : "Money received" };
}

export function parseSms(rawText: string, sender: string, received: Date): ParsedTxn | null {
  const t = squash(decodeEntities(rawText));
  if (/\bOTP\b|one time password|will be debited|due (?:on|by)|requested|request (?:of|for)/i.test(t)) return null;

  // "Payment of INR 5,000.00 has been received on your ICICI Bank Credit Card Account 4xxx xxxx xxxx 1234 on 06-Dec-26."
  const pay = t.match(/payment of (?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d+)?).{0,40}received.{0,40}credit card[^\d]{0,20}[\dXx* ]*?(\d{4})\b/i);
  const payBank = bankOf(t, sender);
  if (pay && payBank) {
    return {
      account: `${payBank} Card XX${pay[2]}`,
      accountType: "card",
      direction: "credit",
      amount: Number(pay[1].replace(/,/g, "")),
      ...dateOf(t, received),
      merchant: "Card bill payment",
      mode: "PAYMENT",
      info: t.slice(0, 200),
      kind: "card_payment",
    };
  }

  const amt = t.match(/(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d+)?)/i);
  const acct = t.match(/(?:Acct|A\/c|Account|Card)(?:\s*(?:no\.?|number|ending(?: with)?))?\s*[:\-]?\s*((?:XX|X+|\*+|x+)\s?\d{2,6})/i);
  const isDebit = /\b(debited|spent|withdrawn|paid|sent)\b/i.test(t);
  const isCredit = /\bcredited\b/i.test(t);
  const bank = bankOf(t, sender);
  if (!amt || !acct || !bank || (!isDebit && !isCredit)) return null;

  const direction = isDebit ? "debit" : "credit";
  const isCard = /\bcard\b/i.test(acct[0]) || (/\bcard\b/i.test(t) && /spent|used/i.test(t));
  const { mode, merchant } = counterparty(t, direction);
  const when = dateOf(t, received);
  const cardPayment = isCard && direction === "credit" && /payment/i.test(t);

  return {
    account: `${bank} ${isCard ? "Card" : "A/c"} ${lastDigits(acct[1])}`,
    accountType: isCard ? "card" : "bank",
    direction,
    amount: Number(amt[1].replace(/,/g, "")),
    ...when,
    merchant: cardPayment ? "Card bill payment" : merchant,
    mode: cardPayment ? "PAYMENT" : mode !== "OTHER" ? mode : isCard ? "CARD" : /\bUPI\b/i.test(t) ? "UPI" : "OTHER",
    info: t.slice(0, 200),
    kind: cardPayment ? "card_payment" : direction === "debit" ? "spend" : "income",
  };
}
