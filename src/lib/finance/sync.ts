// Reads new bank alert emails from every connected Gmail and stores them as transactions.
import { fin, type AccountDoc } from "./db";
import { accessToken, decrypt, getMessage, listMessageIds } from "./google";
import { categoryFor, findTwin } from "./ingest";
import { htmlToText, looksLikeTransaction, parseEmail } from "./parse";

const SENDERS = ["axis.bank.in", "axisbank.com", "icici.bank.in", "icicibank.com"];
const FIRST_SYNC_DAYS = 90;
const OVERLAP_DAYS = 2; // re-check a little overlap in case an email arrived late
const MAX_PER_RUN = 80; // Gmail allows ~100 full message reads per minute per user
const MAX_RETRY = 30; // open review items re-checked per run
const PARALLEL = 4;


export async function syncAccount(acc: AccountDoc) {
  const { accounts, txns, rules, review } = await fin();
  try {
    const token = await accessToken(acc.client, decrypt(acc.refreshToken));
    const since = acc.lastSyncAt
      ? acc.lastSyncAt.getTime() - OVERLAP_DAYS * 86_400_000
      : Date.now() - FIRST_SYNC_DAYS * 86_400_000;
    const q = `from:(${SENDERS.join(" OR ")}) after:${Math.floor(since / 1000)}`;
    const ids = await listMessageIds(token, q, 1000);

    const known = new Set<string>([
      ...(await txns.find({ gmailId: { $in: ids } }, { projection: { gmailId: 1 } }).toArray()).map((t) => t.gmailId!),
      ...(await review.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((r) => r._id),
    ]);
    const fresh = ids.filter((id) => !known.has(id));
    // Re-try emails still waiting in "Needs review": newer parsers may read them now.
    const retry = (await review.find({ email: acc._id, status: "open" }, { projection: { _id: 1 } }).limit(MAX_RETRY).toArray()).map((r) => r._id);
    const batch = fresh.slice(0, MAX_PER_RUN - retry.length);
    const retrySet = new Set(retry);
    const ruleMap = new Map((await rules.find().toArray()).map((r) => [r._id, r.category]));

    let added = 0;
    let flagged = 0;
    let recovered = 0;
    const work = [...retry, ...batch];
    for (let i = 0; i < work.length; i += PARALLEL) {
      const msgs = await Promise.all(work.slice(i, i + PARALLEL).map((id) => getMessage(token, id)));
      for (const m of msgs) {
        const input = { from: m.from, subject: m.subject, text: m.plain || htmlToText(m.html), received: m.received };
        const p = parseEmail(input);
        if (retrySet.has(m.id)) {
          if (p) recovered++;
          else if (!looksLikeTransaction(input)) await review.updateOne({ _id: m.id }, { $set: { status: "ignored" } });
          if (!p) continue;
          await review.updateOne({ _id: m.id }, { $set: { status: "done" } });
        }
        if (p && p.amount > 0 && (await findTwin(txns, p, "gmail"))) {
          // Already recorded from the SMS for this payment: remember the email so it is not re-read.
          await review.updateOne(
            { _id: m.id },
            { $set: { status: "done" }, $setOnInsert: { email: acc._id, from: m.from, subject: m.subject, snippet: m.snippet, received: m.received } },
            { upsert: true },
          );
          continue;
        }
        if (p) {
          const { kind, ...fields } = p;
          void kind; // only used for categorising
          await txns.updateOne(
            { _id: `gm_${m.id}` },
            {
              $setOnInsert: {
                ...fields,
                source: "gmail",
                category: categoryFor(p, ruleMap),
                note: "",
                gmailId: m.id,
                email: acc._id,
              },
            },
            { upsert: true },
          );
          if (!retrySet.has(m.id)) added++;
        } else {
          const open = looksLikeTransaction(input);
          if (open) flagged++;
          await review.updateOne(
            { _id: m.id },
            {
              $setOnInsert: {
                email: acc._id,
                from: m.from,
                subject: m.subject,
                snippet: m.snippet,
                received: m.received,
                status: open ? "open" : "ignored",
              },
            },
            { upsert: true },
          );
        }
      }
    }

    const more = fresh.length - batch.length;
    const result = [
      `${added} new transaction${added === 1 ? "" : "s"}`,
      recovered && `${recovered} recovered from review`,
      flagged && `${flagged} need review`,
      more && `${more} more emails left for the next run`,
    ]
      .filter(Boolean)
      .join(", ");
    // Only move the window forward once everything in it has been read.
    await accounts.updateOne(
      { _id: acc._id },
      { $set: { lastError: null, lastResult: result, ...(more ? {} : { lastSyncAt: new Date() }) } },
    );
    return { email: acc._id, ok: true, added, flagged, more, result };
  } catch (err) {
    const msg = (err as Error).message;
    const friendly = /invalid_grant/i.test(msg)
      ? "Gmail access expired or was removed. Reconnect this account."
      : msg.slice(0, 300);
    await accounts.updateOne({ _id: acc._id }, { $set: { lastError: friendly } });
    return { email: acc._id, ok: false, added: 0, flagged: 0, more: 0, result: friendly };
  }
}

export async function syncAll() {
  const { accounts } = await fin();
  const list = await accounts.find().toArray();
  const results = [];
  for (const a of list) results.push(await syncAccount(a));
  return results;
}
