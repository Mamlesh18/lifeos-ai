// Nightly reminder: an email to yourself (from your connected Gmail, to the same address) listing
// what you've logged today and what's still missing.
import { fin } from "@/lib/finance/db";
import { accessToken, decrypt, sendMail } from "@/lib/finance/google";
import { appOrigin } from "@/lib/origin";
import { dailyStatus, istToday } from "./lifeData";

export async function reminderSettings() {
  const { accounts, meta } = await fin();
  const [m, list] = await Promise.all([meta.findOne({ _id: "reminder" }), accounts.find({}, { projection: { refreshToken: 0 } }).toArray()]);
  const senders = list.filter((a) => a.canSend).map((a) => a._id);
  return {
    enabled: m?.enabled ?? false,
    from: m?.from && senders.includes(m.from) ? m.from : (senders[0] ?? null),
    accounts: list.map((a) => ({ email: a._id, canSend: Boolean(a.canSend), client: a.client })),
    lastSentDay: m?.lastSentDay ?? null,
    lastError: m?.lastError ?? null,
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export async function buildReminder(day = istToday()) {
  const s = await dailyStatus(day);
  const site = appOrigin();
  const row = (label: string, value: string, href: string, good: boolean) =>
    `<tr><td style="padding:10px 0;border-top:1px solid #eee;color:#666;width:90px">${label}</td><td style="padding:10px 0;border-top:1px solid #eee"><a href="${site}${href}" style="color:${good ? "#1b1b1b" : "#c0392b"};text-decoration:none">${value}</a></td></tr>`;

  const diet = s.diet.entries
    ? `${s.diet.kcal.toLocaleString("en-IN")} / ${(s.diet.kcalGoal ?? 0).toLocaleString("en-IN")} kcal · ${Math.round(s.diet.protein)} / ${s.diet.proteinGoal} g protein`
    : "Nothing logged yet";
  const gym = [s.gym.muscles.length ? s.gym.muscles.join(", ") : "No workout logged", s.gym.steps ? `${s.gym.steps.toLocaleString("en-IN")} steps` : "steps not entered"].join(" · ");
  const notes = `${s.notes.done} of ${s.notes.total} items done this week${s.notes.open.length ? ` · ${s.notes.open.length} open task${s.notes.open.length === 1 ? "" : "s"}` : ""}`;
  const money = s.money.transactions ? `${inr(s.money.spent)} spent today${s.money.byCategory[0] ? ` (most on ${s.money.byCategory[0].name})` : ""}` : "No transactions today";

  const todo = s.missing.length
    ? `<p style="margin:0 0 6px;font-weight:600">Still to update</p><ul style="margin:0 0 18px;padding-left:18px">${s.missing.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>`
    : `<p style="margin:0 0 18px;color:#1e7d43;font-weight:600">Everything's logged for today. Nice.</p>`;
  const open = s.notes.open.length
    ? `<p style="margin:18px 0 6px;font-weight:600">Open tasks</p><ul style="margin:0;padding-left:18px;color:#444">${s.notes.open.slice(0, 8).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`
    : "";

  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#1b1b1b;max-width:520px">
<p style="margin:0 0 14px">Time to close out the day.</p>
${todo}
<table style="width:100%;border-collapse:collapse;font-size:14px">
${row("Diet", diet, "/diet", s.diet.entries > 0)}
${row("Gym", gym, "/gym", s.gym.muscles.length > 0 || Boolean(s.gym.steps))}
${row("Notes", notes, "/notes", true)}
${row("Money", money, "/finance", true)}
</table>
${open}
<p style="margin:22px 0 0"><a href="${site}" style="background:#1b1b1b;color:#fff;padding:9px 16px;border-radius:8px;text-decoration:none;display:inline-block">Open LifeOS</a></p>
</div>`;

  const subject = s.missing.length ? `LifeOS: ${s.missing.length} thing${s.missing.length === 1 ? "" : "s"} to update today` : "LifeOS: all logged today";
  return { subject, html, status: s };
}

/** Sends today's reminder. `force` sends even if disabled or already sent today (for "Send test"). */
export async function sendReminder({ force = false } = {}) {
  const { accounts, meta } = await fin();
  const settings = await reminderSettings();
  const today = istToday();
  if (!force && (!settings.enabled || settings.lastSentDay === today)) return { sent: false, reason: settings.enabled ? "already sent today" : "disabled" };
  if (!settings.from) return { sent: false, reason: "No Gmail with send permission. Allow sending on the Accounts page." };

  const acc = await accounts.findOne({ _id: settings.from });
  try {
    if (!acc) throw new Error("Sending Gmail is no longer connected.");
    const token = await accessToken(acc.client, decrypt(acc.refreshToken));
    const { subject, html } = await buildReminder(today);
    await sendMail(token, acc._id, subject, html); // to yourself only
    await meta.updateOne({ _id: "reminder" }, { $set: { lastSentDay: today, lastError: null } }, { upsert: true });
    return { sent: true, to: acc._id };
  } catch (err) {
    const msg = (err as Error).message;
    const friendly = /invalid_grant/i.test(msg) ? "Gmail access expired. Reconnect with sending allowed." : msg.slice(0, 300);
    await meta.updateOne({ _id: "reminder" }, { $set: { lastError: friendly } }, { upsert: true });
    return { sent: false, reason: friendly };
  }
}
