"use client";

import { useCallback, useEffect, useState } from "react";

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code className="num min-w-0 flex-1 truncate rounded-md bg-track px-2 py-1.5 text-xs text-ink">{value}</code>
      <button
        type="button"
        className="btn h-8 shrink-0 px-2 text-xs"
        onClick={() => {
          void navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

type Settings = { enabled: boolean; from: string | null; accounts: { email: string; canSend: boolean; client: number }[]; lastSentDay: string | null; lastError: string | null };

/** Nightly 10 PM email to yourself with what's still missing today. */
export function ReminderCard() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/reminder/settings", { cache: "no-store" });
    if (r.ok) setS(await r.json());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  const save = async (patch: Partial<Pick<Settings, "enabled" | "from">>) => {
    const r = await fetch("/api/reminder/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
    const j = await r.json().catch(() => null);
    if (r.ok) setS(j);
    else setMsg(j?.error ?? "Couldn't save.");
  };
  const test = async () => {
    setBusy(true);
    setMsg("");
    const r = await fetch("/api/reminder/settings", { method: "POST" });
    const j = await r.json().catch(() => null);
    setBusy(false);
    setMsg(r.ok ? `Sent to ${j.to}. Check your inbox.` : (j?.reason ?? "Couldn't send."));
    load();
  };

  if (!s) return null;
  const senders = s.accounts.filter((a) => a.canSend);

  return (
    <section className="card mt-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Daily reminder · 10 PM</h2>
          <p className="text-sm text-muted">An email to yourself with today&apos;s diet, gym, tasks and spending, and what&apos;s still missing.</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={s.enabled} disabled={!senders.length} onChange={(e) => save({ enabled: e.target.checked })} />
          {s.enabled ? "On" : "Off"}
        </label>
      </div>

      {!senders.length ? (
        <div className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          To send email, LifeOS needs permission to send from your Gmail (it only ever sends to that same address).
          <div className="mt-2 flex flex-wrap gap-2">
            {s.accounts.map((a) => (
              <a key={a.email} className="btn h-8 text-xs" href={`/api/finance/gmail/connect?client=${a.client}&send=1`}>
                Allow sending from {a.email}
              </a>
            ))}
            {!s.accounts.length && <span>Connect a Gmail above first.</span>}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Send to</span>
          <select className="input h-9 w-auto" value={s.from ?? ""} onChange={(e) => save({ from: e.target.value })}>
            {senders.map((a) => (
              <option key={a.email} value={a.email}>{a.email}</option>
            ))}
          </select>
          <button className="btn h-9" onClick={test} disabled={busy}>{busy ? "Sending…" : "Send test now"}</button>
        </div>
      )}
      <p className="mt-2 text-xs text-faint">
        {s.lastSentDay ? `Last sent ${s.lastSentDay}.` : "Not sent yet."}
        {senders.length > 0 && s.accounts.some((a) => !a.canSend) && " Other Gmails can be added with “Allow sending” on their row."}
      </p>
      {(msg || s.lastError) && <p className={`mt-1 text-sm ${msg.startsWith("Sent") ? "text-accent" : "text-danger"}`}>{msg || s.lastError}</p>}
    </section>
  );
}

/** How to add LifeOS as a custom connector in Claude. */
export function ClaudeCard({ url }: { url: string | null }) {
  return (
    <section className="card mt-4 p-4">
      <h2 className="font-semibold">Claude connector (MCP)</h2>
      <p className="text-sm text-muted">
        Lets Claude read and update your diet, gym and notes, and read your finance, for check-ins and follow-ups.
      </p>
      {url ? (
        <div className="mt-3 space-y-2 text-sm">
          <CopyField value={url} />
          <ol className="list-decimal space-y-1 pl-5 text-muted">
            <li>In Claude, open Settings → Connectors → Add custom connector.</li>
            <li>Name it LifeOS and paste this URL. Leave the OAuth fields empty.</li>
            <li>In a chat, turn LifeOS on from the tools menu and ask, e.g. “what haven&apos;t I logged today?”</li>
          </ol>
          <p className="text-xs text-faint">Treat this URL like a password: anyone who has it can read and change your data. To revoke it, change MCP_SECRET in Vercel.</p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-warn">Set MCP_SECRET (a long random string, 16+ characters) in Vercel&apos;s environment variables and redeploy to turn this on.</p>
      )}
    </section>
  );
}
