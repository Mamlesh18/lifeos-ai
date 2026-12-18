"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { timeAgo as ago } from "@/lib/dates";
import { ClaudeCard, CopyField, ReminderCard } from "../_components/ConnectCards";

type Account = {
  email: string;
  client: number;
  connectedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
  lastResult: string | null;
  canSend?: boolean;
};
type Review = { id: string; email: string; from: string; subject: string; snippet: string; received: string };

const ERRORS: Record<string, string> = {
  access_denied: "You cancelled the Google sign-in.",
  no_refresh_token:
    "Google didn't give long-term access. Open myaccount.google.com/connections, remove LifeOS, and connect again.",
  invalid_request: "The sign-in link expired. Try again.",
  connect_failed: "Couldn't finish connecting. Check that the redirect URI below is listed in Google Cloud.",
  redirect_uri_mismatch: "Google rejected the redirect URI. Add the URI shown below to the OAuth client in Google Cloud.",
};

export default function AccountsPage() {
  return (
    <Suspense>
      <AccountsView />
    </Suspense>
  );
}

function AccountsView() {
  const params = useSearchParams();
  const [data, setData] = useState<{ clients: number[]; redirectUri: string; mcpUrl: string | null; accounts: Account[]; review: Review[] } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/finance/accounts", { cache: "no-store" });
    if (r.ok) setData(await r.json());
    else setLoadError("Couldn't load accounts.");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  const sync = async () => {
    setSyncing(true);
    setSyncMsg([]);
    const r = await fetch("/api/finance/sync", { method: "POST" });
    const j = r.ok ? await r.json() : { results: [] };
    setSyncMsg(
      r.ok
        ? (j.results as { email: string; result: string }[]).map((x) => `${x.email}: ${x.result}`)
        : ["Sync failed. Try again."],
    );
    setSyncing(false);
    load();
  };

  const closeReview = async (id: string, status: "done" | "ignored") => {
    await fetch("/api/finance/review", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
    load();
  };

  const connected = params.get("connected");
  const err = params.get("error");

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/finance" className="text-sm text-accent hover:underline">‹ Back to finance</Link>
      <h1 className="mt-2 text-2xl font-semibold">Accounts & sync</h1>
      <p className="mt-1 text-sm text-muted">
        LifeOS reads <b>only</b> bank alert emails from Axis and ICICI, with read-only access. It checks every hour, or
        when you press Sync now.
      </p>

      {connected && <div className="mt-3 rounded-xl bg-[#eef5f0] px-4 py-2 text-sm">Connected {connected}. Press <b>Sync now</b> to import the last 90 days.</div>}
      {err && <div className="mt-3 rounded-xl bg-[#fbeae6] px-4 py-2 text-sm text-danger">{ERRORS[err] ?? `Google returned: ${err}`}</div>}
      {loadError && <p className="mt-3 text-danger">{loadError}</p>}

      {data && (
        <>
          <section className="card mt-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Gmail accounts</h2>
              <button className="btn-primary" onClick={sync} disabled={syncing || !data.accounts.length}>
                {syncing ? "Syncing…" : "Sync now"}
              </button>
            </div>
            {syncMsg.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-sm text-muted">{syncMsg.map((m) => <li key={m}>{m}</li>)}</ul>
            )}
            <div className="mt-3 divide-y divide-line">
              {!data.accounts.length && <p className="py-2 text-sm text-faint">No Gmail connected yet.</p>}
              {data.accounts.map((a) => (
                <div key={a.email} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 text-sm">
                    <div className="truncate font-medium">{a.email}</div>
                    <div className="text-muted">
                      Google project {a.client} · last sync {ago(a.lastSyncAt)}
                      {a.lastResult && ` · ${a.lastResult}`}
                    </div>
                    {a.lastError && (
                      <div className="text-danger">
                        {a.lastError}{" "}
                        <a className="font-medium underline" href={`/api/finance/gmail/connect?client=${a.client}${a.canSend ? "&send=1" : ""}`}>Reconnect</a>
                      </div>
                    )}
                  </div>
                  <button className="btn shrink-0" onClick={() => setRemoving(a.email)}>Disconnect</button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              {data.clients.length === 0 && (
                <p className="text-sm text-danger">No Google client configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the environment.</p>
              )}
              {data.clients.map((c) => (
                <a key={c} href={`/api/finance/gmail/connect?client=${c}`} className="btn">
                  + Connect Gmail (Google project {c})
                </a>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              Use the project whose test users include that Gmail. Google will warn the app is unverified: choose
              Advanced → Go to LifeOS.
            </p>
            <details className="mt-3 rounded-lg border border-line px-3 py-2 text-sm">
              <summary className="cursor-pointer font-medium">Sign-in errors or asked to reconnect every week?</summary>
              <div className="mt-2 space-y-2 text-muted">
                <p>
                  <b className="text-ink">redirect_uri_mismatch:</b> in Google Cloud → APIs &amp; Services → Credentials → your OAuth
                  client (each project you use), add exactly this under Authorized redirect URIs:
                </p>
                <CopyField value={data.redirectUri} />
                <p>
                  <b className="text-ink">Reconnect every 7 days:</b> Google expires sign-ins after 7 days while the app is in
                  “Testing”. In Google Cloud → Google Auth Platform → Audience, press <b className="text-ink">Publish app</b> (do it in
                  each project), then reconnect once. You don&apos;t need Google verification for your own account.
                </p>
              </div>
            </details>
          </section>

          <ReminderCard />
          <ClaudeCard url={data.mcpUrl} />

          <section className="card mt-4 p-4">
            <h2 className="font-semibold">Needs review · {data.review.length}</h2>
            <p className="text-sm text-muted">Bank emails that look like transactions but couldn&apos;t be read automatically.</p>
            <div className="mt-2 divide-y divide-line">
              {!data.review.length && <p className="py-2 text-sm text-faint">Nothing to review.</p>}
              {data.review.map((r) => (
                <div key={r.id} className="py-3 text-sm">
                  <div className="font-medium">{r.subject || "(no subject)"}</div>
                  <div className="text-xs text-muted">
                    {r.from} · {new Date(r.received).toLocaleString("en-IN")}
                  </div>
                  <p className="mt-1 text-muted">{r.snippet}</p>
                  <div className="mt-2 flex gap-2">
                    <Link href="/finance?add=1" className="btn">Add manually</Link>
                    <button className="btn" onClick={() => closeReview(r.id, "done")}>Mark done</button>
                    <button className="btn" onClick={() => closeReview(r.id, "ignored")}>Ignore</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {removing && (
        <Modal title="Disconnect Gmail" onClose={() => setRemoving(null)}>
          <p>
            Stop reading {removing}? Google access is revoked. Transactions already imported stay.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setRemoving(null)}>Cancel</button>
            <button
              className="rounded-lg bg-danger px-4 py-2 font-medium text-white hover:opacity-90"
              onClick={async () => {
                await fetch(`/api/finance/accounts?email=${encodeURIComponent(removing)}`, { method: "DELETE" });
                setRemoving(null);
                load();
              }}
            >
              Disconnect
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
