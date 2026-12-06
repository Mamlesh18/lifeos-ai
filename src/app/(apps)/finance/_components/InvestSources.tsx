"use client";

import { useRef, useState } from "react";
import Icon from "@/components/Icon";
import Modal from "@/components/Modal";
import { timeAgo } from "@/lib/dates";
import { ASSET_COLOR, type Holding } from "@/lib/finance/invest";

export type UpstoxState = { configured: boolean; connected: boolean; redirectUrl: string; lastSyncAt: string | null; lastError: string | null };

const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const longDate = (k: string) => new Date(`${k}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// ---------------- Upstox ----------------

export function UpstoxCard({ state, onChanged }: { state: UpstoxState; onChanged: () => void }) {
  const [setup, setSetup] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  const save = async () => {
    setErr("");
    const res = await fetch("/api/finance/upstox/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey, apiSecret }) });
    const j = await res.json().catch(() => null);
    if (!res.ok) return setErr(j?.error ?? "Could not save.");
    setSetup(false);
    // Full-page navigation: this API route redirects to the Upstox login page.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/api/finance/upstox/connect";
  };
  const disconnect = async () => {
    await fetch("/api/finance/upstox/settings", { method: "DELETE" });
    onChanged();
  };

  return (
    <div className="card flex flex-col p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Upstox</span>
        <span className={`inline-flex items-center gap-1.5 text-xs ${state.connected ? "text-accent" : "text-muted"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${state.connected ? "bg-accent" : state.configured ? "bg-warn" : "bg-faint"}`} />
          {state.connected ? "Live today" : state.configured ? "Login needed" : "Not set up"}
        </span>
      </div>
      <p className="mt-2 flex-1 text-sm text-muted">
        {state.connected
          ? `Stocks, ETFs and Upstox MFs synced ${timeAgo(state.lastSyncAt)}.`
          : state.configured
            ? `Log in once a day for live prices${state.lastSyncAt ? ` (last sync ${timeAgo(state.lastSyncAt)})` : ""}.`
            : "Connect your Upstox account to pull holdings, MF holdings and live prices."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!state.configured && <button className="btn-primary" onClick={() => setSetup(true)}>Set up</button>}
        {state.configured && !state.connected && <a className="btn-primary" href="/api/finance/upstox/connect">Log in to Upstox</a>}
        {state.configured && (
          <button className="btn-ghost text-muted" onClick={disconnect}>Disconnect</button>
        )}
      </div>

      {setup && (
        <Modal title="Connect Upstox" onClose={() => setSetup(false)}>
          <ol className="space-y-2 text-sm text-muted">
            <li>
              1. Open{" "}
              <a className="font-medium text-accent underline" href="https://account.upstox.com/developer/apps" target="_blank" rel="noreferrer">
                Upstox → Developer apps
              </a>{" "}
              and create a new app.
            </li>
            <li>
              2. Set the <b className="text-ink">Redirect URL</b> to:
              <div className="mt-1 flex items-center gap-2">
                <code className="num min-w-0 flex-1 truncate rounded-md bg-track px-2 py-1.5 text-xs text-ink">{state.redirectUrl}</code>
                <button
                  type="button"
                  className="btn h-8 px-2 text-xs"
                  onClick={() => {
                    void navigator.clipboard.writeText(state.redirectUrl);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </li>
            <li>3. Paste the app&apos;s API key and secret here, then log in.</li>
          </ol>
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API key" className="input" autoComplete="off" />
            <input value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} placeholder="API secret" type="password" className="input" autoComplete="off" />
            {err && <p className="text-sm text-danger">{err}</p>}
            <p className="text-xs text-faint">The secret is stored encrypted. Upstox logins last until 3:30 AM, so log in again on days you want fresh prices.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setSetup(false)}>Cancel</button>
              <button className="btn-primary" disabled={!apiKey.trim() || !apiSecret.trim()}>Save & log in</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ---------------- CAS statement upload ----------------

type Preview = { asOf: string; holdings: Holding[]; statementTotal: number | null; parsedTotal: number; previousAsOf: string | null };

export function StatementCard({ asOf, onImported }: { asOf: string | null; onImported: (msg: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [needPassword, setNeedPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);

  const parse = async (f: File, pw?: string) => {
    setBusy(true);
    setErr("");
    const fd = new FormData();
    fd.append("file", f);
    if (pw) fd.append("password", pw);
    const res = await fetch("/api/finance/investments/statement", { method: "POST", body: fd }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setNeedPassword(false);
      setPassword("");
      return setPreview(j);
    }
    if (j?.code === "password" || j?.code === "badpassword") setNeedPassword(true);
    setErr(j?.error ?? "Upload failed.");
  };

  const confirm = async () => {
    if (!preview) return;
    setBusy(true);
    const res = await fetch("/api/finance/investments/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ asOf: preview.asOf, statementTotal: preview.statementTotal, holdings: preview.holdings }),
    });
    const j = await res.json().catch(() => null);
    setBusy(false);
    setPreview(null);
    setFile(null);
    onImported(res.ok ? `Imported ${j.imported} holdings from the ${longDate(preview.asOf)} statement${j.skipped ? ` (${j.skipped} already live from Upstox)` : ""}.` : "Import failed.");
  };

  const matches = preview && preview.statementTotal != null && Math.abs(preview.statementTotal - preview.parsedTotal) < 1;

  return (
    <div className="card flex flex-col p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Statement (CAS)</span>
        <span className="text-xs text-muted">{asOf ? `As of ${longDate(asOf)}` : "None yet"}</span>
      </div>
      <p className="mt-2 flex-1 text-sm text-muted">Upload the monthly CDSL / NSDL consolidated statement PDF. Mutual fund folios and demat holdings are read from it.</p>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setFile(f);
          void parse(f);
        }}
      />
      {needPassword && file && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void parse(file, password);
          }}
        >
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="PDF password (often your PAN)" className="input min-w-0 flex-1" autoFocus />
          <button className="btn-primary" disabled={!password || busy}>Open</button>
        </form>
      )}
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
      <div className="mt-3">
        <button className="btn-primary" onClick={() => input.current?.click()} disabled={busy}>
          <Icon name="arrowUp" size={15} /> {busy ? "Reading…" : "Upload PDF"}
        </button>
      </div>

      {preview && (
        <Modal title={`Statement as of ${longDate(preview.asOf)}`} onClose={() => setPreview(null)}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span>
              <span className="num text-lg font-semibold">{rupees(preview.parsedTotal)}</span> <span className="text-muted">in {preview.holdings.length} holdings</span>
            </span>
            {preview.statementTotal != null && (
              <span className={`inline-flex items-center gap-1 text-xs font-medium ${matches ? "text-accent" : "text-warn"}`}>
                <Icon name={matches ? "check" : "x"} size={13} />
                {matches ? "Matches the statement total" : `Statement says ${rupees(preview.statementTotal)}`}
              </span>
            )}
          </div>
          {preview.previousAsOf && preview.previousAsOf > preview.asOf && (
            <p className="mt-2 rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">This is older than the statement already imported ({longDate(preview.previousAsOf)}).</p>
          )}
          <div className="mt-3 max-h-[45vh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {preview.holdings.map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: ASSET_COLOR[h.asset] }} />
                    <span className="truncate font-medium">{h.name}</span>
                  </div>
                  <div className="pl-4 text-xs text-muted">{h.platform} · {h.asset}</div>
                </div>
                <span className="num shrink-0">{rupees(h.value)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-faint">Importing replaces the previous statement&apos;s holdings. Costs you corrected by hand are kept. Fund prices then update from AMFI.</p>
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn" onClick={() => setPreview(null)}>Cancel</button>
            <button className="btn-primary" onClick={confirm} disabled={busy}>{busy ? "Importing…" : "Import"}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
